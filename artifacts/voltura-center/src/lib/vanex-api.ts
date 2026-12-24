import "server-only";

const VANEX_API_BASE = "https://app.vanex.ly/api/v1";

type VanexEnvelope = {
  data?: unknown;
  message?: unknown;
  errors?: unknown;
  error?: unknown;
  package_code?: unknown;
  "package-code"?: unknown;
};

export type VanexLocationOption = {
  key: string;
  cityId: number;
  areaId: number | null;
  label: string;
  price: number | null;
};

type VanexPayload = {
  receiverName: string;
  phone: string;
  cityId: number;
  areaId: number | null;
  address: string;
  orderNumber: string;
  quantity: number;
  goodsPrice: number;
  currencyTypeId: 2 | null;
  foreignTotalAmount: number | null;
  paidBy: "customer" | "market" | "half";
  commissionBy: "customer" | "market";
  extraSizeBy: "customer" | "market";
  length: number;
  width: number;
  height: number;
  mapUrl: string | null;
  notes: string | null;
  stickerNotes: string | null;
};

export class VanexApiError extends Error {
  constructor(message: string, readonly outcomeUncertain = false) {
    super(message);
    this.name = "VanexApiError";
  }
}

let cityCache: { expiresAt: number; options: VanexLocationOption[] } | null = null;

function accessToken() {
  const token = process.env.VANEX_ACCESS_TOKEN?.trim();
  if (!token) throw new VanexApiError("أضف توكن Vanex طويل الأمد في أسرار المشروع أولاً.");
  return token;
}

async function parseBody(response: Response): Promise<VanexEnvelope> {
  try {
    return await response.json() as VanexEnvelope;
  } catch {
    throw new VanexApiError("أعاد Vanex استجابة غير مفهومة.");
  }
}

function errorText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(errorText).filter(Boolean).join(" · ");
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, message]) => {
        const text = errorText(message);
        return text ? `${key}: ${text}` : "";
      })
      .filter(Boolean);
    return entries.join(" · ");
  }
  return "";
}

function messageFromBody(body: VanexEnvelope, fallback: string) {
  return (errorText(body.errors) || errorText(body.error) || errorText(body.message) || fallback).slice(0, 500);
}

async function request(path: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(`${VANEX_API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken()}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new VanexApiError("تعذر الاتصال بخدمة Vanex.");
  }
  const body = await parseBody(response);
  if (!response.ok) {
    throw new VanexApiError(messageFromBody(body, `رفض Vanex الطلب (HTTP ${response.status}).`));
  }
  return { response, body };
}

function positiveId(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function priceValue(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export async function getVanexLocationOptions(): Promise<VanexLocationOption[]> {
  if (cityCache && cityCache.expiresAt > Date.now()) return cityCache.options;
  const { body } = await request("/city/all");
  if (!Array.isArray(body.data)) throw new VanexApiError("لم يعرض Vanex قائمة المدن.");

  const options: VanexLocationOption[] = [];
  for (const rawCity of body.data) {
    if (!rawCity || typeof rawCity !== "object") continue;
    const city = rawCity as Record<string, unknown>;
    const cityId = positiveId(city.id);
    if (!cityId || typeof city.name !== "string") continue;
    const locations = Array.isArray(city.locations) ? city.locations : [];
    const cityPrice = priceValue(city.price);
    options.push({
      key: `${cityId}:`,
      cityId,
      areaId: null,
      label: `${city.name} (المدينة فقط)`,
      price: cityPrice,
    });

    for (const rawArea of locations) {
      if (!rawArea || typeof rawArea !== "object") continue;
      const area = rawArea as Record<string, unknown>;
      const areaId = positiveId(area.id);
      if (!areaId || typeof area.name !== "string") continue;
      options.push({
        key: `${cityId}:${areaId}`,
        cityId,
        areaId,
        label: `${city.name} — ${area.name}`,
        price: priceValue(area.price) ?? cityPrice,
      });
    }
  }

  if (!options.length) throw new VanexApiError("قائمة المدن والمناطق لدى Vanex فارغة.");
  cityCache = { options, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
  return options;
}

function getPackageCode(body: VanexEnvelope) {
  const data = body.data && typeof body.data === "object"
    ? body.data as Record<string, unknown>
    : null;
  const value = body.package_code ?? body["package-code"] ?? data?.package_code ?? data?.["package-code"];
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function isDuplicateResponse(body: VanexEnvelope) {
  const text = `${errorText(body.errors)} ${errorText(body.error)} ${errorText(body.message)}`;
  return /مكررة|duplicate/i.test(text);
}

async function findExistingPackage(payload: VanexPayload) {
  const query = new URLSearchParams({ phone: payload.phone, "per-page": "100" });
  const { body } = await request(`/customer/package/sentv2?${query}`);
  const data = body.data;
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).data)
      ? (data as Record<string, unknown>).data as unknown[]
      : [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const parcel = row as Record<string, unknown>;
    if (typeof parcel.description === "string" && parcel.description.includes(payload.orderNumber)) {
      const code = parcel.package_code ?? parcel["package-code"] ?? parcel.code;
      if (typeof code === "string" || typeof code === "number") return String(code);
    }
  }
  return null;
}

function toVanexBody(payload: VanexPayload) {
  return {
    reciever: payload.receiverName,
    phone: payload.phone,
    city: payload.cityId,
    ...(payload.areaId !== null ? { address_child: payload.areaId } : {}),
    address: payload.address,
    store_reference_id: payload.orderNumber,
    description: `طلب ${payload.orderNumber} - أصناف إلكترونية`,
    qty: payload.quantity,
    price: payload.goodsPrice,
    ...(payload.currencyTypeId !== null && payload.foreignTotalAmount !== null
      ? { currency_type_id: payload.currencyTypeId, total_amount: payload.foreignTotalAmount }
      : {}),
    paid_by: payload.paidBy,
    commission_by: payload.commissionBy,
    extra_size_by: payload.extraSizeBy,
    leangh: payload.length,
    width: payload.width,
    height: payload.height,
    ...(payload.mapUrl ? { map: payload.mapUrl } : {}),
    ...(payload.notes ? { notes: payload.notes } : {}),
    ...(payload.stickerNotes ? { sticker_notes: payload.stickerNotes } : {}),
  };
}

export async function createVanexPackage(payload: VanexPayload): Promise<string> {
  const bodyToSend = toVanexBody(payload);
  let response: Response;
  let body: VanexEnvelope;

  try {
    response = await fetch(`${VANEX_API_BASE}/customer/package`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(bodyToSend),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    body = await parseBody(response);
  } catch {
    return retryVanexPackage(payload, bodyToSend);
  }

  if (response.status >= 500) return retryVanexPackage(payload, bodyToSend);
  if (!response.ok) {
    if (response.status === 422 && isDuplicateResponse(body)) {
      const existing = await findExistingPackage(payload).catch(() => null);
      if (existing) return existing;
      throw new VanexApiError("أبلغ Vanex عن شحنة مكررة ولم أتمكن من استعادة رقمها. لا تعِد الإرسال؛ تحقق من قائمة شحنات Vanex.", true);
    }
    throw new VanexApiError(messageFromBody(body, `رفض Vanex إنشاء الشحنة (HTTP ${response.status}).`));
  }

  const code = getPackageCode(body);
  if (!code) throw new VanexApiError("أنشأ Vanex استجابة دون رقم شحنة واضح. تحقق من لوحة Vanex قبل إعادة المحاولة.", true);
  return code;
}

async function retryVanexPackage(payload: VanexPayload, bodyToSend: ReturnType<typeof toVanexBody>) {
  let response: Response;
  let body: VanexEnvelope;
  try {
    response = await fetch(`${VANEX_API_BASE}/customer/package`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(bodyToSend),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    body = await parseBody(response);
  } catch {
    throw new VanexApiError("لم يصل تأكيد إنشاء الشحنة بعد إعادة المحاولة؛ افحص قائمة Vanex ولا ترسل الطلب مرة أخرى.", true);
  }

  if (response.status === 422 && isDuplicateResponse(body)) {
    const existing = await findExistingPackage(payload).catch(() => null);
    if (existing) return existing;
    throw new VanexApiError("يبدو أن الشحنة أُنشئت في المحاولة الأولى، لكن تعذر استعادة رقمها. افحص قائمة Vanex ولا تعِد الإرسال.", true);
  }
  if (response.status >= 500) {
    throw new VanexApiError("لم يؤكد Vanex إنشاء الشحنة بعد إعادة المحاولة. افحص قائمة Vanex قبل أي إعادة إرسال.", true);
  }
  if (!response.ok) {
    throw new VanexApiError(messageFromBody(body, `رفض Vanex إنشاء الشحنة (HTTP ${response.status}).`));
  }

  const code = getPackageCode(body);
  if (!code) throw new VanexApiError("أنشأ Vanex استجابة دون رقم شحنة واضح. تحقق من لوحة Vanex قبل إعادة المحاولة.", true);
  return code;
}
