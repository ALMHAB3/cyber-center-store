export type SupplierPaymentType = "goods" | "shipping" | "unclassified";

export type SupplierPaymentSummary = {
  goodsPaid: number;
  shippingPaid: number;
  unclassifiedPaid: number;
  goodsDue: number;
  shippingDue: number;
  totalDue: number;
};

type ReceiptPaymentAmounts = {
  goods_cost_lyd: number | string | null;
  shipping_cost_lyd: number | string | null;
  customs_cost_lyd: number | string | null;
  total_cost_lyd: number | string | null;
  paid_before_system_lyd: number | string | null;
  paid_before_system_type?: string | null;
};

type SupplierPaymentAmount = {
  amount_lyd: number | string | null;
  payment_type?: string | null;
};

const amount = (value: number | string | null | undefined) => Number(value ?? 0);

const normalizeType = (type: string | null | undefined): SupplierPaymentType =>
  type === "goods" || type === "shipping" ? type : "unclassified";

export function summarizeSupplierPayments(
  receipt: ReceiptPaymentAmounts,
  payments: SupplierPaymentAmount[],
): SupplierPaymentSummary {
  const paidByType: Record<SupplierPaymentType, number> = {
    goods: 0,
    shipping: 0,
    unclassified: 0,
  };

  for (const payment of payments) {
    paidByType[normalizeType(payment.payment_type)] += amount(payment.amount_lyd);
  }

  const paidBefore = amount(receipt.paid_before_system_lyd);
  paidByType[normalizeType(receipt.paid_before_system_type)] += paidBefore;

  const goodsCost = amount(receipt.goods_cost_lyd);
  const shippingCost = amount(receipt.shipping_cost_lyd) + amount(receipt.customs_cost_lyd);
  const totalPaid = paidBefore + payments.reduce((sum, payment) => sum + amount(payment.amount_lyd), 0);

  return {
    goodsPaid: paidByType.goods,
    shippingPaid: paidByType.shipping,
    unclassifiedPaid: paidByType.unclassified,
    goodsDue: Math.max(0, goodsCost - paidByType.goods),
    shippingDue: Math.max(0, shippingCost - paidByType.shipping),
    totalDue: Math.max(0, amount(receipt.total_cost_lyd) - totalPaid),
  };
}
