import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { Json } from "@/lib/supabase/database.types";

const exportLabels: Record<string, string> = {
  orders: "الطلبات",
  products: "المنتجات",
  daily_sales: "المبيعات اليومية",
  purchases: "فواتير الشراء",
  reports: "التقارير",
  treasury: "الخزينة",
  profitability: "تقرير الأرباح",
};

export async function recordAdminAuditEvent(input: {
  action: "CSV_DOWNLOAD" | "ADMIN_ACTION";
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Json;
}) {
  const current = await getCurrentUser();
  if (!current?.isAdmin) throw new Error("يلزم تسجيل دخول المدير لتسجيل هذا الإجراء.");

  const service = createServiceRoleClient(current.user.id);
  const { error } = await service.from("accounting_audit_log").insert({
    action: input.action,
    actor_id: current.user.id,
    actor_name: current.profile?.full_name || current.profile?.username || "مدير",
    entity_type: input.entityType,
    entity_id: input.entityId ?? "unknown",
    summary: input.summary,
    metadata: input.metadata ?? {},
  });
  if (error) throw new Error("تعذّر تسجيل الإجراء في سجل التدقيق.");
}

export async function recordCsvDownload(
  dataset: keyof typeof exportLabels,
  filters: Record<string, string | null>,
  filename?: string,
) {
  await recordAdminAuditEvent({
    action: "CSV_DOWNLOAD",
    entityType: "csv_export",
    entityId: dataset,
    summary: `تنزيل ملف CSV: ${exportLabels[dataset]}`,
    metadata: {
      dataset,
      filename: filename ?? null,
      filters,
    },
  });
}
