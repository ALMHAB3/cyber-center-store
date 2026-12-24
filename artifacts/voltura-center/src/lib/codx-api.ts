import "server-only";

const CODX_API_BASE = "https://app.codx.ly/api/clientarea";

type CodxEnvelope = {
  data?: unknown;
  message?: string;
  error?: string;
};

export type CodxLocationOption = {
  key: string;
  cityId: number;
  subCityId: number | null;
  label: string;
  price: number | null;
};

export class CodxApiError extends Error {
  constructor(message: string, readonly outcomeUncertain = false) {
    super(message);
    this.name = "CodxApiError";
  }
}

function credentials() {
  const email = process.env.CODX_API_EMAIL?.trim();
  const password = process.env.CODX_API_PASSWORD;
  if (!email || !password) {
    throw new CodxApiError("أضف بيانات حساب Codx في أسرار المشروع أولاً.");
  }
  return { email, password };
}

async function responseJson(response: Response): Promise<CodxEnvelope> {
  try {
    return await response.json() as CodxEnvelope;
  } catch {
    throw new CodxApiError("أعاد Codx استجابة غير مفهومة.");
  }
}

function apiMessage(body: CodxEnvelope, fallback: string) {
  const message = typeof body.message === "string"
    ? body.message
    : typeof body.error === "string"
      ? body.error
      : "";
  return message.slice(0, 300) || fallback;
}

async function login() {
  const { email, password } = credentials();
  const form = new FormData();
  form.append("email", email);
  form.append("password", password);

  let response: Response;
  try {
    response = await fetch(`${CODX_API_BASE}/login`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new CodxApiError("تعذر الاتصال بخدمة Codx.");
  }

  const body = await responseJson(response);
  const payload = body.data && typeof body.data === "object"
    ? body.data as Record<string, unknown>
    : null;
  const token = payload?.token;
  if (!response.ok || typeof token !== "string" || !token) {
    throw new CodxApiError(apiMessage(body, "تعذر تسجيل الدخول إلى حساب Codx."));
  }
  return token;
}

async function codxRequest(path: string, token: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(`${CODX_API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    const isParcelCreation = init.method === "POST" && path === "/parcels/store";
    throw new CodxApiError(
      isParcelCreation
        ? "انقطع الاتصال أثناء إنشاء الشحنة؛ تحقق من لوحة Codx قبل إعادة المحاولة."
        : "تعذر الاتصال بخدمة Codx.",
      isParcelCreation,
    );
  }
  const isParcelCreation = init.method === "POST" && path === "/parcels/store";
  let body: CodxEnvelope;
  try {
    body = await responseJson(response);
  } catch (error) {
    if (isParcelCreation) {
      throw new CodxApiError("لم تصل استجابة واضحة من Codx؛ تحقق من لوحة Codx قبل إعادة المحاولة.", true);
    }
    throw error;
  }
  if (!response.ok) {
    throw new CodxApiError(
      apiMessage(body, "رفضت خدمة Codx الطلب."),
      isParcelCreation && response.status >= 500,
    );
  }
  return body;
}

function toPositiveId(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function validPrice(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? price : null;
}

export async function getCodxPriceOptions(): Promise<CodxLocationOption[]> {
  const token = await login();
  const body = await codxRequest("/prices", token);
  if (!Array.isArray(body.data)) {
    throw new CodxApiError("لم يعرض Codx قائمة المدن والأسعار.");
  }

  const options: CodxLocationOption[] = [];
  for (const rawCity of body.data) {
    if (!rawCity || typeof rawCity !== "object") continue;
    const city = rawCity as Record<string, unknown>;
    const cityId = toPositiveId(city.id);
    if (!cityId || typeof city.name !== "string") continue;
    const cityPrice = validPrice(city.price);
    const subCities = Array.isArray(city.sub_cities) ? city.sub_cities : [];

    if (subCities.length) {
      options.push({
        key: `${cityId}:`,
        cityId,
        subCityId: null,
        label: `${city.name} (المدينة فقط)`,
        price: cityPrice,
      });
      for (const rawSubCity of subCities) {
        if (!rawSubCity || typeof rawSubCity !== "object") continue;
        const subCity = rawSubCity as Record<string, unknown>;
        const subCityId = toPositiveId(subCity.id);
        if (!subCityId || typeof subCity.name !== "string") continue;
        options.push({
          key: `${cityId}:${subCityId}`,
          cityId,
          subCityId,
          label: `${city.name} — ${subCity.name}`,
          price: validPrice(subCity.price),
        });
      }
    } else {
      options.push({
        key: `${cityId}:`,
        cityId,
        subCityId: null,
        label: city.name,
        price: cityPrice,
      });
    }
  }

  if (!options.length) throw new CodxApiError("قائمة المدن والأسعار في Codx فارغة.");
  return options;
}

export async function createCodxParcel(input: {
  description: string;
  customerName: string;
  quantity: number;
  recipientNumber: string;
  productPrice: number;
  address: string;
  deliveryOn: "customer" | "market" | "shipping_prepaid";
  cityId: number;
  subCityId: number | null;
  notes: string | null;
  transferOn: "customer" | "market" | "prepaid";
}): Promise<string> {
  const token = await login();
  const form = new FormData();
  form.append("desc", input.description);
  form.append("customer_name", input.customerName);
  form.append("qty", String(input.quantity));
  form.append("recipient_number", input.recipientNumber);
  form.append("product_price", String(input.productPrice));
  form.append("address", input.address);
  form.append("delivery_on", input.deliveryOn);
  form.append("to_city_id", String(input.cityId));
  if (input.subCityId !== null) form.append("sub_city_id", String(input.subCityId));
  if (input.notes) form.append("notes", input.notes);
  form.append("transfer_on", input.transferOn);

  const body = await codxRequest("/parcels/store", token, { method: "POST", body: form });
  const payload = body.data && typeof body.data === "object"
    ? body.data as Record<string, unknown>
    : null;
  const parcelId = payload?.parcel_id ?? payload?.id;
  if (typeof parcelId !== "string" && typeof parcelId !== "number") {
    throw new CodxApiError("لم يصل رقم واضح للشحنة؛ تحقق من لوحة Codx قبل إعادة المحاولة.", true);
  }
  return String(parcelId);
}
