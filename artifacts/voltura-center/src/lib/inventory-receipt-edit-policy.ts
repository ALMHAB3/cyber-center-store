const RECEIPT_EDIT_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;

export type ReceiptEditLockReason = "paid" | "expired";

export function receiptEditLockReason(
  createdAt: string,
  hasAnyPayment: boolean,
  now = Date.now(),
): ReceiptEditLockReason | null {
  if (hasAnyPayment) return "paid";
  const createdAtMs = Date.parse(createdAt);
  if (!Number.isFinite(createdAtMs) || now >= createdAtMs + RECEIPT_EDIT_WINDOW_MS) return "expired";
  return null;
}

export function receiptEditLockMessage(reason: ReceiptEditLockReason): string {
  return reason === "paid"
    ? "لا يمكن تعديل الفاتورة بعد تسجيل أول دفعة للمورد."
    : "انتهت مهلة التعديل؛ لا يمكن تعديل الفاتورة بعد مرور خمسة أيام من إضافتها.";
}
