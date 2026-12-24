import "server-only";

const CODX_API_BASE = "https://app.codx.ly/api/clientarea";

type CodxEnvelope = {
  data?: unknown;
  message?: unknown;
  errors?: unknown;
  error?: unknown;
};

export type CodxCityOption = {
  key: string;
  cityId: number;
  subCityId: number | null;
  label: string;
  price: number | null;
};

export type CodxParcelInput = {
  description: string;
  customerName: string;
  quantity: number;
  recipientNumber: string;
  productPrice: number;
  address: string;
  deliveryOn: "customer" | "market" | "shipping_prepaid";
  cityId: number;
  subCityId: number | null;
  notes: string;
  transferOn: "customer" | "market" | "prepaid";
};

export class CodxApiError extends Error {
  constructor(message: string, readonly outcomeUncertain = false) {
    super(message);
    this.name = "CodxApiError";
  }
}

let cachedToken: string | null = null;
let loginInFlight: Promise<string> | null = null;
let cityCache: { expiresAt: number; cities: CodxCityOption[] } | null = null;

function errorText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(errorText).filter(Boolean).join(" · ");
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, message]) => {
        const text = errorText(message);
        return text ? `${key}: ${text}` : "";
      })
      .filter(Boolean)
      .join(" · ");
  }
  return "";
}

function bodyMessage(body: CodxEnvelope, fallback: string) {
  return (errorText(body.errors) || errorText(body.error) || errorText(body.message) || fallback).slice(0, 500);
}

async function readBody(response: Response): Promise<CodxEnvelope> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as CodxEnvelope;
  } catch {
    return { message: text.slice(0, 300) };
  }
}

async function login(): Promise<string> {
  const email = process.env.CODX_API_EMAIL?.trim();
  const password = process.env.CODX_API_PASSWORD;
  if (!email || !password) {
    throw new CodxApiError("بيانات اتصال Codx غير مكتملة في أسرار المشروع.");
  }

  const form = new FormData();
  form.set("email", email);
  form.set("password", password);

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
    throw new CodxApiError("تعذر الاتصال بخدمة Codx لتسجيل الدخول.");
  }
  const body = await readBody(response);
  if (!response.ok) {
    throw new CodxApiError(bodyMessage(body, `رفض Codx تسجيل الدخول (HTTP ${response.status}).`));
  }
  const data = body.data && typeof body.data === "object" ? body.data as Record<string, unknown> : null;
  const token = data?.token;
  if (typeof token !== "string" || !token) {
    throw new CodxApiError("لم يُرجع Codx رمز وصول صالحاً.");
  }
  return token;
}

async function getToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedToken) return cachedToken;
  if (!loginInFlight) {
    loginInFlight = login();
  }
  try {
    cachedToken = await loginInFlight;
    return cachedToken;
  } finally {
    loginInFlight = null;
  }
}

async function request(path: string, init: RequestInit = {}, retryAuthentication = true) {
  const token = await getToken();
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
    throw new CodxApiError(
      "تعذر الاتصال بخدمة Codx.",
      init.method?.toUpperCase() === "POST",
    );
  }
  const body = await readBody(response);
  if (response.status === 401 && retryAuthentication) {
    cachedToken = null;
    await getToken(true);
    return request(path, init, false);
  }
  if (!response.ok) {
    throw new CodxApiError(bodyMessage(body, `رفض Codx الطلب (HTTP ${response.status}).`), response.status >= 500);
  }
  return body;
}

function idValue(value: unknown) {
  const id = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function priceValue(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export async function getCodxCityOptions(): Promise<CodxCityOption[]> {
  if (cityCache && cityCache.expiresAt > Date.now()) return cityCache.cities;
  const body = await request("/prices");
  if (!Array.isArray(body.data)) throw new CodxApiError("لم يعرض Codx قائمة المدن.");

  const cities: CodxCityOption[] = [];
  for (const rawCity of body.data) {
    if (!rawCity || typeof rawCity !== "object") continue;
    const city = rawCity as Record<string, unknown>;
    const cityId = idValue(city.id);
    if (!cityId || typeof city.name !== "string") continue;
    const subCities = Array.isArray(city.sub_cities) ? city.sub_cities : [];
    if (subCities.length) {
      cities.push({
        key: `${cityId}:`,
        cityId,
        subCityId: null,
        label: `${city.name} (المدينة فقط)`,
        price: priceValue(city.price),
      });
      for (const rawSubCity of subCities) {
        if (!rawSubCity || typeof rawSubCity !== "object") continue;
        const subCity = rawSubCity as Record<string, unknown>;
        const subCityId = idValue(subCity.id);
        if (!subCityId || typeof subCity.name !== "string") continue;
        cities.push({
          key: `${cityId}:${subCityId}`,
          cityId,
          subCityId,
          label: `${city.name} — ${subCity.name}`,
          price: priceValue(subCity.price) ?? priceValue(city.price),
        });
      }
    } else {
      cities.push({
        key: `${cityId}:`,
        cityId,
        subCityId: null,
        label: city.name,
        price: priceValue(city.price),
      });
    }
  }
  if (!cities.length) throw new CodxApiError("قائمة المدن لدى Codx فارغة.");
  cityCache = { cities, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
  return cities;
}

export async function createCodxParcel(input: CodxParcelInput): Promise<string> {
  const form = new FormData();
  form.set("desc", input.description);
  form.set("customer_name", input.customerName);
  form.set("qty", String(input.quantity));
  form.set("recipient_number", input.recipientNumber);
  form.set("product_price", String(input.productPrice));
  form.set("address", input.address);
  form.set("delivery_on", input.deliveryOn);
  form.set("to_city_id", String(input.cityId));
  if (input.subCityId !== null) form.set("sub_city_id", String(input.subCityId));
  if (input.notes) form.set("notes", input.notes);
  form.set("transfer_on", input.transferOn);

  const body = await request("/parcels/store", { method: "POST", body: form });
  const data = body.data && typeof body.data === "object" ? body.data as Record<string, unknown> : null;
  const parcelId = data?.parcel_id ?? data?.id;
  if (typeof parcelId !== "string" && typeof parcelId !== "number") {
    throw new CodxApiError("أعاد Codx استجابة دون رقم شحنة واضح؛ تحقق من لوحة Codx قبل إعادة المحاولة.", true);
  }
  return String(parcelId);
}
