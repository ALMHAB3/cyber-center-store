/**
 * Store identity and contact details. Edit here; every page reads from this file.
 * Fields left empty are hidden from the store, so fill them in before opening.
 */
type Site = {
  name: string;
  nameAr: string;
  tagline: string;
  description: string;
  url: string;
  phoneDisplay: string;
  phoneIntl: string;
  whatsapp: string;
  email: string;
  address: string;
  social: { instagram: string; facebook: string; tiktok: string };
};

export const site: Site = {
  name: "Cyber Center",
  nameAr: "سايبر سنتر",
  tagline: "لابتوبات، هواتف، إكسسوارات وقطع كمبيوتر بضمان حقيقي وتوصيل لكل ليبيا",
  description:
    "سايبر سنتر: متجر إلكترونيات في ليبيا. لابتوبات وهواتف وشاشات وقطع كمبيوتر وإكسسوارات، الدفع عند الاستلام أو بالحوالة، والتوصيل لكل المدن الليبية.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  phoneDisplay: "", // 09X XXX XXXX
  phoneIntl: "", // +2189XXXXXXXX
  whatsapp: "", // 2189XXXXXXXX (digits only)
  email: "",
  address: "ليبيا",
  social: { instagram: "", facebook: "", tiktok: "" },
};

/** Shown to customers for transfers. Without an account, the store says the details are sent on WhatsApp. */
type PaymentAccount = { label: string; number: string; holder: string; bank: string };
type PaymentDetails = { label: string; short: string; instructions: string; account?: PaymentAccount };

export const paymentMethods: Record<"cash" | "bank_transfer" | "onepay" | "lypay", PaymentDetails> = {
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
    instructions: "نرسل لك بيانات الحساب عبر واتساب. يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
  },
  lypay: {
    label: "LyPay",
    short: "LyPay",
    instructions: "نرسل لك بيانات الحساب عبر واتساب. يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
  },
};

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
