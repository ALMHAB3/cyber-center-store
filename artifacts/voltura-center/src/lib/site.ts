/** Store identity and contact details. Edit here; every page reads from this file. */
export const site = {
  /** Keep customer-facing commerce closed until verified catalog and delivery data are entered. */
  storefrontPaused: true,
  name: "Voltura Center",
  nameAr: "فولتورا سنتر",
  tagline: "متجر إلكترونيات فولتورا سنتر في مصراتة",
  description:
    "فولتورا سنتر: متجر إلكترونيات في مصراتة. لابتوبات وهواتف وشاشات وقطع كمبيوتر وإكسسوارات، والدفع نقداً عند الاستلام حالياً.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  phoneDisplay: "093 169 4345",
  phoneIntl: "+218931694345",
  whatsapp: "218931694345",
  email: "info@volturacenter.ly",
  address: "ليبيا، مصراتة",
  social: {
    instagram: "https://www.instagram.com/voltura_center",
    facebook: "https://www.facebook.com/share/1A88CMeP3q/",
  },
} as const;

export const paymentMethods = {
  cash: {
    label: "الدفع نقداً عند الاستلام",
    short: "كاش عند الاستلام",
    instructions: "ادفع للمندوب عند استلام طلبك.",
    enabled: true,
  },
  bank_transfer: {
    label: "حوالة مصرفية",
    short: "حوالة مصرفية",
    instructions: "هذه الطريقة غير متاحة حالياً. تواصل معنا عبر واتساب لتأكيد تفاصيل الدفع.",
    enabled: false,
  },
  onepay: {
    label: "ون باي (OnePay)",
    short: "ون باي",
    instructions: "هذه الطريقة غير متاحة حالياً. تواصل معنا عبر واتساب لتأكيد تفاصيل الدفع.",
    enabled: false,
  },
  lypay: {
    label: "LyPay",
    short: "LyPay",
    instructions: "هذه الطريقة غير متاحة حالياً. تواصل معنا عبر واتساب لتأكيد تفاصيل الدفع.",
    enabled: false,
  },
} as const;

export type PaymentMethod = keyof typeof paymentMethods;
export const availablePaymentMethods = (Object.keys(paymentMethods) as PaymentMethod[]).filter(
  (method) => paymentMethods[method].enabled,
);

export const orderStatuses = {
  pending: { label: "بانتظار التأكيد", tone: "warning" },
  confirmed: { label: "تم التأكيد", tone: "info" },
  processing: { label: "قيد التجهيز", tone: "info" },
  shipped: { label: "خرج للتوصيل", tone: "info" },
  delivered: { label: "تم التسليم", tone: "success" },
  cancelled: { label: "ملغي", tone: "danger" },
} as const;

export type OrderStatus = keyof typeof orderStatuses;
