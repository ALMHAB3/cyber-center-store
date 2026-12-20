/** Store identity and contact details. Edit here; every page reads from this file. */
export const site = {
  name: "Voltura Center",
  nameAr: "فولتورا سنتر",
  tagline: "لابتوبات، هواتف، إكسسوارات وقطع كمبيوتر بضمان حقيقي وتوصيل لكل ليبيا",
  description:
    "فولتورا سنتر: متجر إلكترونيات في مصراتة. لابتوبات وهواتف وشاشات وقطع كمبيوتر وإكسسوارات، الدفع عند الاستلام أو بالحوالة، والتوصيل لكل المدن الليبية.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  phoneDisplay: "093 169 4345",
  phoneIntl: "+218931694345",
  whatsapp: "218931694345",
  email: "info@volturacenter.ly",
  address: "ليبيا، مصراتة",
  social: {
    instagram: "https://www.instagram.com/voltura_center",
    facebook: "https://www.facebook.com/share/1A88CMeP3q/",
    tiktok: "https://www.tiktok.com/@voltura.center",
  },
} as const;

export const paymentMethods = {
  cash: {
    label: "الدفع نقداً عند الاستلام",
    short: "كاش عند الاستلام",
    instructions: "ادفع للمندوب عند استلام طلبك.",
  },
  bank_transfer: {
    label: "حوالة مصرفية",
    short: "حوالة مصرفية",
    instructions: "يتم تنسيق بيانات الحوالة عبر واتساب. يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
  },
  onepay: {
    label: "ون باي (OnePay)",
    short: "ون باي",
    instructions: "يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
    account: {
      label: "رقم حساب ون باي",
      number: "009011729636013",
      holder: "المعتصم مصطفى عبدالعالي هب الريح",
      bank: "مصرف شمال أفريقيا",
    },
  },
  lypay: {
    label: "LyPay",
    short: "LyPay",
    instructions: "يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
    account: {
      label: "رقم حساب LyPay (IBAN)",
      number: "LY18007009009011729636013",
      holder: "المعتصم مصطفى عبدالعالي هب الريح",
      bank: "مصرف شمال أفريقيا",
    },
  },
} as const;

export type PaymentMethod = keyof typeof paymentMethods;

export const orderStatuses = {
  pending: { label: "بانتظار التأكيد", tone: "warning" },
  confirmed: { label: "تم التأكيد", tone: "info" },
  rejected: { label: "مرفوض لعدم توفر المنتج", tone: "danger" },
  processing: { label: "تم التجهيز", tone: "info" },
  shipped: { label: "جاري التوصيل", tone: "info" },
  delivered: { label: "تم التسليم", tone: "success" },
  not_delivered: { label: "لم يتم التسليم", tone: "danger" },
} as const;

export type OrderStatus = keyof typeof orderStatuses;

/** Delivery prices are estimates and are confirmed with the customer before fulfillment. */
export const deliveryNote =
  "تبدأ رسوم استلام الطلب من المكتب في طرابلس أو بنغازي من 10 د.ل، وتبدأ رسوم التوصيل للمنزل من 20 إلى 45 د.ل حسب المدينة. تُؤكَّد الرسوم النهائية عند التواصل.";

/** Delivery time by region. Each city's region is set in the admin cities page. */
export const deliveryRegions = {
  west: { label: "المنطقة الغربية", days: "من يوم إلى يومين" },
  east: { label: "المنطقة الشرقية", days: "من يومين إلى 4 أيام" },
  south: { label: "المنطقة الجنوبية", days: "من 3 إلى 5 أيام" },
} as const;

export type DeliveryRegion = keyof typeof deliveryRegions;
