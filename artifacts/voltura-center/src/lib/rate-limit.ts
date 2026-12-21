import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { Database } from "@/lib/supabase/database.types";

export type RateLimitBucket = Database["public"]["Tables"]["security_rate_limits"]["Row"]["bucket"];
export type RateLimitKey = { key: string; limit: number };

const WINDOW_MS = 15 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

function hashKey(bucket: RateLimitBucket, key: string) {
  return createHash("sha256").update(`${bucket}:${key.trim().toLowerCase()}`).digest("hex");
}

function logRateLimitError(operation: string, error: unknown) {
  const code = error && typeof error === "object" && "code" in error
    ? String(error.code)
    : "unknown";
  console.error(`[rate-limit] ${operation} failed`, { code });
}

export async function clientAddress(): Promise<string | null> {
  const requestHeaders = await headers();
  const realIp = requestHeaders.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwardedFor = requestHeaders.get("x-forwarded-for");
  const lastHop = forwardedFor?.split(",").at(-1)?.trim();
  return lastHop || null;
}

export async function isRateLimited(bucket: RateLimitBucket, keys: RateLimitKey[]) {
  if (keys.length === 0) return false;
  const cutoff = new Date(Date.now() - WINDOW_MS).toISOString();

  try {
    const service = createServiceRoleClient();
    const results = await Promise.all(
      keys.map(({ key }) =>
        service
          .from("security_rate_limits")
          .select("id", { count: "exact", head: true })
          .eq("bucket", bucket)
          .eq("key_hash", hashKey(bucket, key))
          .gte("created_at", cutoff),
      ),
    );
    const failed = results.filter((result) => result.error);
    if (failed.length) {
      for (const result of failed) logRateLimitError("check", result.error);
      return false;
    }
    return results.some((result, index) => (result.count ?? 0) >= keys[index].limit);
  } catch (error) {
    logRateLimitError("check", error);
    return false;
  }
}

export async function recordFailure(bucket: RateLimitBucket, keys: string[]) {
  const keyHashes = [...new Set(keys.map((key) => hashKey(bucket, key)))];
  if (keyHashes.length === 0) return;

  try {
    const service = createServiceRoleClient();
    const retentionCutoff = new Date(Date.now() - RETENTION_MS).toISOString();
    const { error: cleanupError } = await service
      .from("security_rate_limits")
      .delete()
      .eq("bucket", bucket)
      .lt("created_at", retentionCutoff);
    if (cleanupError) logRateLimitError("cleanup", cleanupError);

    const { error: insertError } = await service.from("security_rate_limits").insert(
      keyHashes.map((key_hash) => ({ bucket, key_hash })),
    );
    if (insertError) logRateLimitError("record", insertError);
  } catch (error) {
    logRateLimitError("record", error);
  }
}

export async function clearFailures(bucket: RateLimitBucket, keys: string[]) {
  const keyHashes = [...new Set(keys.map((key) => hashKey(bucket, key)))];
  if (keyHashes.length === 0) return;

  try {
    const { error } = await createServiceRoleClient()
      .from("security_rate_limits")
      .delete()
      .eq("bucket", bucket)
      .in("key_hash", keyHashes);
    if (error) logRateLimitError("clear", error);
  } catch (error) {
    logRateLimitError("clear", error);
  }
}
