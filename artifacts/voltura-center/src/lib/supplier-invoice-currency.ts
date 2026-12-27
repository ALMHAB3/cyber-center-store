export type SupplierInvoiceCurrency = "USD" | "CNY";

/** The invoice rate is entered as CNY per one USD. */
export function invoiceUnitToUsd(
  amount: number,
  currency: SupplierInvoiceCurrency,
  cnyPerUsd: number,
): number {
  if (currency === "CNY") {
    return cnyPerUsd > 0 ? Math.round((amount / cnyPerUsd) * 100) / 100 : 0;
  }
  return Math.round(amount * 100) / 100;
}

export function formatSupplierInvoiceAmount(
  amount: number,
  currency: SupplierInvoiceCurrency,
): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
