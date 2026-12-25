import "server-only";
import { buildVanexPackageBody, parseVanexCities, type VanexCity, type VanexShipmentInput } from "@/lib/vanex-shipping-core";

const VANEX_API_BASE = "https://app.vanex.ly/api/v1";

type VanexEnvelope = {
  data?: unknown;
  message?: unknown;
  errors?: unknown;
  error?: unknown;
  package_code?: unknown;
};

export class VanexApiError extends Error {
  constructor(message: string, readonly outcomeUncertain = false) {
    super(message);
    this.name = "VanexApiError";
  }
}

let cityCache: { expiresAt: number; cities: VanexCity[] } | null = null;

function getAccessToken() {
  const token = process.env.VANEX_ACCESS_TOKEN?.trim();
  if (!token) throw new VanexApiError("توكن فانكس غير موجود في أسرار المشروع.");
  return token;
}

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

function bodyMessage(body: VanexEnvelope, fallback: string) {
  return (errorText(body.errors) || errorText(body.error) || errorText(body.message) || fallback).slice(0, 500);
}

async function readBody(response: Response): Promise<VanexEnvelope> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as VanexEnvelope;
  } catch {
    return { message: text.slice(0, 300) };
  }
}

async function request(path: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(`${VANEX_API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${getAccessToken()}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    if (error instanceof VanexApiError) throw error;
    throw new VanexApiError(
      "تعذر الاتصال بفانكس.",
      init.method?.toUpperCase() === "POST",
    );
  }

  const body = await readBody(response);
  if (!response.ok) {
    const message = bodyMessage(body, `رفضت فانكس الطلب (HTTP ${response.status}).`);
    const duplicate = /مكرر|duplicate/i.test(message);
    throw new VanexApiError(
      response.status === 401
        ? "رفضت فانكس التوكن. تحقق من صلاحية توكن الربط."
        : message,
      response.status >= 500 || duplicate,
    );
  }
  return body;
}

export async function getVanexCities(): Promise<VanexCity[]> {
  getAccessToken();
  if (cityCache && cityCache.expiresAt > Date.now()) return cityCache.cities;

  const body = await request("/city/all");
  const cities = parseVanexCities(body.data);
  if (!cities.length) throw new VanexApiError("لم تعرض فانكس قائمة مدن صالحة لحساب المتجر.");
  cityCache = { cities, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
  return cities;
}

export async function createVanexShipment(input: VanexShipmentInput): Promise<string> {
  const response = await request("/customer/package", {
    method: "POST",
    body: JSON.stringify(buildVanexPackageBody(input)),
  });
  const data = response.data && typeof response.data === "object"
    ? response.data as Record<string, unknown>
    : null;
  const packageCode = response.package_code ?? data?.["package-code"] ?? data?.package_code;
  if (typeof packageCode !== "string" || !packageCode.trim()) {
    throw new VanexApiError("أعادت فانكس رداً بلا رمز شحنة واضح؛ تحقق من لوحة فانكس قبل أي إعادة إرسال.", true);
  }
  return packageCode.trim();
}
