"use client";

import {
  ADMIN_PERMISSION_MODULES,
  DEFAULT_ADMIN_PERMISSIONS,
  normalizeAdminPermissions,
  type AdminPermissions,
} from "@/lib/admin-permissions";

const actionLabels = {
  view: "مشاهدة",
  create: "إضافة",
  edit: "تعديل",
  delete: "حذف",
  export: "تنزيل",
} as const;

export function AdminPermissionsEditor({
  value,
  idPrefix,
}: {
  value?: unknown;
  idPrefix: string;
}) {
  const permissions: AdminPermissions = normalizeAdminPermissions(value ?? DEFAULT_ADMIN_PERMISSIONS);

  return (
    <details className="rounded-xl border border-border bg-surface-2 p-3">
      <summary className="cursor-pointer text-sm font-bold">صلاحيات الأقسام والإجراءات</summary>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {ADMIN_PERMISSION_MODULES.map((module) => (
          <fieldset key={module.key} className="rounded-xl border border-border bg-surface p-3">
            <legend className="px-1 text-sm font-semibold">{module.label}</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
              {module.actions.map((action) => {
                const id = `${idPrefix}-${module.key}-${action}`;
                return (
                  <label key={action} htmlFor={id} className="flex items-center gap-2 text-xs text-muted">
                    <input
                      id={id}
                      type="checkbox"
                      name="permission"
                      value={`${module.key}.${action}`}
                      defaultChecked={permissions[module.key]?.[action] === true}
                      className="size-4 accent-primary"
                    />
                    {actionLabels[action]}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">
        منح الإضافة أو التعديل أو الحذف يتيح المشاهدة تلقائياً. إدارة المديرين تبقى للمالك فقط.
      </p>
    </details>
  );
}
