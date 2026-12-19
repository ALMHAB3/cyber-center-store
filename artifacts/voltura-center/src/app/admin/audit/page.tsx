import { requireAdmin } from "@/lib/auth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { formatDateTime } from "@/lib/format";
import { AdminPageHeader, Panel, Table } from "@/components/admin/ui";
import { Pagination } from "@/components/listing/pagination";

export const metadata = { title: "سجل التعديلات" };

const PAGE_SIZE = 40;
const actions = [
  ["INSERT", "إضافة"],
  ["UPDATE", "تعديل"],
  ["DELETE", "حذف"],
  ["CSV_DOWNLOAD", "تنزيل ملف CSV"],
  ["ADMIN_ACTION", "إجراء إداري"],
] as const;

const entities: Record<string, string> = {
  profiles: "حساب مدير",
  products: "منتج",
  product_costs: "تكلفة منتج",
  product_images: "صورة منتج",
  product_variants: "متغير منتج",
  categories: "قسم",
  brands: "علامة تجارية",
  banners: "بانر",
  coupons: "كوبون",
  bundle_offer: "عرض كومبو",
  bundle_offers: "عرض كومبو",
  bundle_offer_items: "مكوّن عرض كومبو",
  cities: "مدينة",
  store_settings: "إعدادات المتجر",
  annual_goals: "هدف سنوي",
  orders: "طلب",
  order_items: "صنف طلب",
  order_costs: "تكلفة طلب",
  order_item_costs: "تكلفة صنف",
  warranty_serials: "رقم تسلسلي",
  warranty_invoices: "فاتورة ضمان",
  warranty_invoice_items: "صنف فاتورة ضمان",
  inventory_movements: "حركة مخزون",
  accounting_suppliers: "مورد",
  inventory_receipts: "فاتورة شراء",
  inventory_receipt_items: "صنف فاتورة شراء",
  inventory_receipt_attachments: "مرفق فاتورة",
  supplier_payments: "دفعة مورد",
  accounting_expenses: "مصروف",
  accounting_expense_templates: "قالب مصروف",
  accounting_expense_payments: "دفعة مصروف",
  accounting_opening_balances: "رصيد افتتاحي",
  zakat_assessments: "تقدير زكاة",
  accounting_external_income: "إيراد خارجي",
  treasury_accounts: "حساب خزينة",
  treasury_transactions: "حركة خزينة",
  manual_sales: "بيع خارجي",
  manual_sale_items: "صنف بيع خارجي",
  csv_export: "تنزيل CSV",
  admin_account: "حساب مدير",
  supplier_invoice_upload: "ملف فاتورة مورد",
};

const fieldLabels: Record<string, string> = {
  name: "الاسم",
  username: "اسم المستخدم",
  role: "الدور",
  is_owner: "المالك",
  admin_permissions: "الصلاحيات",
  title: "العنوان",
  description: "الوصف",
  slug: "الرابط",
  sku: "SKU",
  price: "السعر",
  price_usd: "السعر بالدولار",
  cost_usd: "التكلفة بالدولار",
  discount_percent: "نسبة الخصم",
  stock: "المخزون",
  reorder_threshold: "حد إعادة الطلب",
  is_active: "مفعّل",
  sort_order: "ترتيب العرض",
  amount_lyd: "المبلغ بالدينار",
  amount_original: "المبلغ الأصلي",
  direction: "اتجاه الحركة",
  account_id: "الحساب",
  category: "التصنيف",
  source_type: "المصدر",
  status: "الحالة",
  subtotal: "المجموع قبل الخصم",
  product_discount: "خصم المنتجات",
  bundle_discount_lyd: "خصم الكومبو بالدينار",
  bundle_discount_usd: "خصم الكومبو بالدولار",
  coupon_discount: "خصم الكوبون",
  delivery_fee: "رسوم التوصيل",
  total: "الإجمالي",
  quantity: "الكمية",
  quantity_delta: "تغير الكمية",
  effective_on: "تاريخ الحركة",
  received_on: "تاريخ الاستلام",
  paid_on: "تاريخ الدفع",
  sale_date: "تاريخ البيع",
  invoice_ref: "رقم الفاتورة",
  percentage: "النسبة",
  limit: "الحد",
  starts_on: "تاريخ البداية",
  ends_on: "تاريخ النهاية",
  is_featured: "منتج مميز",
};

const hiddenFields = /phone|customer|recipient|address|city_name|email|notes|serial|password|token|secret|api.?key|idempotency/i;

function scalar(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function validDate(value: string | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function startOfTripoliDay(day: string) {
  return new Date(`${day}T00:00:00+02:00`).toISOString();
}

function endOfTripoliDay(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + 1));
  const nextDay = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  return startOfTripoliDay(nextDay);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function valueText(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 180 ? `${text.slice(0, 177)}…` : text;
}

function changedFields(beforeValue: unknown, afterValue: unknown) {
  const before = asRecord(beforeValue);
  const after = asRecord(afterValue);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => !hiddenFields.test(key))
    .filter((key) => !["id", "created_at", "updated_at", "created_by", "updated_by", "actor_id", "user_id"].includes(key))
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  return keys.map((key) => ({
    key,
    label: fieldLabels[key] ?? key.replaceAll("_", " "),
    before: Object.hasOwn(before, key) ? valueText(before[key]) : "—",
    after: Object.hasOwn(after, key) ? valueText(after[key]) : "—",
  }));
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requireAdmin();
  const params = await searchParams;
  const selectedAction = scalar(params.action);
  const selectedEntity = scalar(params.entity);
  const from = validDate(scalar(params.from));
  const to = validDate(scalar(params.to));
  const page = Math.max(1, Number(scalar(params.page)) || 1);
  const supabase = createServiceRoleClient(current.user.id);

  let query = supabase
    .from("accounting_audit_log")
    .select("id,actor_id,actor_name,action,entity_type,entity_id,summary,old_data,new_data,metadata,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (actions.some(([value]) => value === selectedAction)) query = query.eq("action", selectedAction!);
  if (selectedEntity && Object.hasOwn(entities, selectedEntity)) query = query.eq("entity_type", selectedEntity);
  if (from) query = query.gte("created_at", startOfTripoliDay(from));
  if (to) query = query.lt("created_at", endOfTripoliDay(to));

  const { data: events, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("تعذّر تحميل سجل التعديلات.");
  const actorIds = [...new Set((events ?? []).map((event) => event.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actorProfiles, error: actorProfilesError } = actorIds.length
    ? await supabase.from("profiles").select("id,full_name,username").in("id", actorIds)
    : { data: [], error: null };
  if (actorProfilesError) throw new Error("تعذّر تحميل أسماء المسؤولين.");
  const actorNameById = new Map((actorProfiles ?? []).map((profile) => [
    profile.id,
    profile.full_name || profile.username || "مدير",
  ]));

  return (
    <div>
      <AdminPageHeader
        title="سجل التعديلات"
        description="سجل خاص بالمالك يوضح من غيّر بيانات المتجر والخزينة، ومتى، وما الذي تغيّر."
      />
      <Panel className="mb-4">
        <form action="/admin/audit" className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1 text-sm">
            نوع الإجراء
            <select name="action" defaultValue={actions.some(([value]) => value === selectedAction) ? selectedAction : ""} className="h-10 rounded-xl border border-border bg-surface px-3">
              <option value="">كل الإجراءات</option>
              {actions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            القسم
            <select name="entity" defaultValue={selectedEntity && Object.hasOwn(entities, selectedEntity) ? selectedEntity : ""} className="h-10 rounded-xl border border-border bg-surface px-3">
              <option value="">كل الأقسام</option>
              {Object.entries(entities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            من تاريخ
            <input name="from" type="date" defaultValue={from ?? ""} className="h-10 rounded-xl border border-border bg-surface px-3" />
          </label>
          <label className="grid gap-1 text-sm">
            إلى تاريخ
            <input name="to" type="date" defaultValue={to ?? ""} className="h-10 rounded-xl border border-border bg-surface px-3" />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">تطبيق</button>
            <a href="/admin/audit" className="flex h-10 items-center rounded-xl border border-border px-4 text-sm">مسح</a>
          </div>
        </form>
      </Panel>

      <Panel title={`السجل (${count ?? 0})`}>
        <Table>
          <thead>
            <tr>
              <th>الوقت</th>
              <th>المسؤول</th>
              <th>الإجراء</th>
              <th>العنصر</th>
              <th>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {(events ?? []).map((event) => {
              const actionLabel = actions.find(([value]) => value === event.action)?.[1] ?? event.action;
              const entityLabel = entities[event.entity_type] ?? event.entity_type;
              const diff = changedFields(event.old_data, event.new_data);
              const metadata = asRecord(event.metadata);
              const filterText = asRecord(metadata.filters);
              return (
                <tr key={event.id}>
                  <td className="whitespace-nowrap text-xs">
                    <span className="block">{formatDateTime(event.created_at)}</span>
                    <span className="num text-muted">#{event.id}</span>
                  </td>
                  <td>{event.actor_name || actorNameById.get(event.actor_id ?? "") || "مدير سابق"}</td>
                  <td>
                    <span className="font-semibold">{actionLabel}</span>
                    {event.summary && <span className="block max-w-56 text-xs text-muted">{event.summary}</span>}
                  </td>
                  <td>
                    <span>{entityLabel}</span>
                    {event.entity_id && event.entity_id !== "unknown" && (
                      <span className="num block max-w-40 truncate text-xs text-muted" dir="ltr" title={event.entity_id}>{event.entity_id}</span>
                    )}
                  </td>
                  <td className="min-w-56">
                    {event.action === "CSV_DOWNLOAD" ? (
                      <span className="text-xs text-muted">
                        {typeof metadata.filename === "string" ? metadata.filename : "تم إنشاء ملف CSV"}
                        {Object.keys(filterText).length > 0 && (
                          <span className="block">{Object.entries(filterText).map(([key, value]) => `${key}: ${value ?? "—"}`).join(" · ")}</span>
                        )}
                      </span>
                    ) : diff.length ? (
                      <details>
                        <summary className="cursor-pointer text-xs font-semibold text-primary-strong">{diff.length} تغيير</summary>
                        <div className="mt-2 grid gap-1.5">
                          {diff.slice(0, 12).map((field) => (
                            <div key={field.key} className="rounded-lg bg-surface-2 px-2 py-1.5 text-xs">
                              <p className="font-semibold">{field.label}</p>
                              {event.action !== "INSERT" && <p className="text-muted">قبل: {field.before}</p>}
                              {event.action !== "DELETE" && <p>بعد: {field.after}</p>}
                            </div>
                          ))}
                          {diff.length > 12 && <p className="text-xs text-muted">عُرضت أول 12 خانة فقط.</p>}
                        </div>
                      </details>
                    ) : (
                      <span className="text-xs text-muted">تم تسجيل الإجراء؛ أُخفيت البيانات الشخصية من التفاصيل.</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!events?.length && (
              <tr>
                <td colSpan={5} className="text-center text-muted">لا توجد تعديلات مطابقة للفلاتر.</td>
              </tr>
            )}
          </tbody>
        </Table>
      </Panel>
      <p className="mt-3 text-xs text-muted">لا يسجل السجل كلمات المرور أو بيانات الاتصال والعناوين أو الأرقام التسلسلية. تنزيل CSV يسجل طلب إنشاء الملف؛ لا يمكن معرفة ما إذا حُفظ على جهازك.</p>
      <Pagination page={page} pages={Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE))} basePath="/admin/audit" searchParams={params} />
    </div>
  );
}
