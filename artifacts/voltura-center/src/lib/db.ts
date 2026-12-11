import "server-only";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Parse PostgreSQL int8 (bigint) and numeric as JS numbers to match existing app types
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1700, (val: string) => Number(val));

const globalForPg = globalThis as unknown as { __volturaPool?: Pool };

function getPool(): Pool {
  if (!globalForPg.__volturaPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set");
    }
    globalForPg.__volturaPool = new Pool({
      connectionString,
      max: 10,
    });
  }
  return globalForPg.__volturaPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  const res = await getPool().query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export type UserRole = "customer" | "admin";
export type OrderStatus = "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
export type PaymentMethod = "cash" | "bank_transfer" | "onepay" | "lypay";
export type CouponType = "percent" | "fixed";

export type Category = {
  id: number;
  parent_id: number | null;
  name: string;
  slug: string;
  icon: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type Brand = {
  id: number;
  name: string;
  slug: string;
  logo_path: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type Banner = {
  id: number;
  title: string;
  subtitle: string | null;
  image_path: string;
  link_url: string | null;
  button_label: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type City = {
  id: number;
  name: string;
  delivery_fee: number;
  delivery_days: string | null;
  vanex_city_id: number | null;
  sort_order: number;
  is_active: boolean;
};

export type Coupon = {
  id: number;
  code: string;
  type: CouponType;
  value: number;
  min_subtotal: number;
  max_discount: number | null;
  usage_limit: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
};
