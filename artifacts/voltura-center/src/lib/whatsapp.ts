import { deliveryNote, site, paymentMethods, type OrderStatus, type PaymentMethod } from "./site";
import { formatPrice } from "./format";
import { formatUsd, type Currency } from "./currency";

const ltr = (value: string | number) => `\u2066${value}\u2069`;

/** Without a store number, WhatsApp opens and asks the customer to pick a contact. */
export function whatsappLink(text?: string) {
  const base = `https://wa.me/${site.whatsapp}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

function accountLines(method: PaymentMethod, numberLabel: string) {
  const account = paymentMethods[method].account;
  if (!account) return ["سنرسل لك بيانات الحساب في هذه المحادثة."];
  return [`${numberLabel}: ${ltr(account.number)}`, `المصرف: ${account.bank}`, `اسم صاحب الحساب: ${account.holder}`];
}

export function customerWhatsAppLink(phone: string, text: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `218${digits.slice(1)}`;
  else if (!digits.startsWith("218")) digits = `218${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function confirmedOrderStatusMessage(order: {
  order_number: string;
  payment_method: PaymentMethod;
  payment_currency: Currency;
  payment_total: number;
}) {
  const approved = `تم تأكيد طلبك رقم ${ltr(order.order_number)}، ويجري تجهيزه الآن.`;
  const paymentInstructions: Record<PaymentMethod, string> = {
    cash: order.payment_currency === "USD"
      ? "طريقة الدفع: نقداً بالدولار عند الاستلام."
      : "طريقة الدفع: نقداً بالدينار الليبي عند الاستلام.",
    bank_transfer: [
      "طريقة الدفع: حوالة مصرفية.",
      "يتم تنسيق بيانات الحوالة عبر واتساب.",
      "يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
    ].join("\n"),
    onepay: [
      "طريقة الدفع: ون باي.",
      ...accountLines("onepay", "رقم الحساب"),
      "يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
    ].join("\n"),
    lypay: [
      "طريقة الدفع: LyPay.",
      ...accountLines("lypay", "رقم الآيبان (IBAN)"),
      "يمكنك التحويل في الوقت الذي يناسبك قبل استلام الطلب، أو عند تواصل مندوب التوصيل معك.",
    ].join("\n"),
  };
  const amount = order.payment_currency === "USD" ? formatUsd(order.payment_total) : formatPrice(order.payment_total);
  return `${approved}\n\nالمبلغ المطلوب: ${amount}\n${paymentInstructions[order.payment_method]}`;
}

export function orderStatusMessage(order: {
  order_number: string;
  payment_method: PaymentMethod;
  payment_currency: Currency;
  payment_total: number;
  status: OrderStatus;
  tracking_number: string | null;
  rejection_reason?: string | null;
}) {
  const messages: Record<OrderStatus, string> = {
    pending: `تم استلام طلبك رقم ${ltr(order.order_number)}، وهو بانتظار التأكيد.`,
    confirmed: confirmedOrderStatusMessage(order),
    rejected: [
      `نعتذر، لم نتمكن من قبول طلبك رقم ${ltr(order.order_number)}.`,
      `السبب: ${order.rejection_reason || "المنتج غير متوفر حالياً"}.`,
      "إذا رغبت بمنتج بديل، أرسل لنا اسمه.",
    ].join("\n"),
    processing: `تم تجهيز طلبك رقم ${ltr(order.order_number)}، وسيُسلّم للتوصيل قريباً.`,
    shipped: order.tracking_number
      ? `طلبك رقم ${ltr(order.order_number)} قيد التوصيل الآن.\nرقم التتبع: ${ltr(order.tracking_number)}.`
      : `طلبك رقم ${ltr(order.order_number)} قيد التوصيل الآن.`,
    delivered: `تم تسليم طلبك رقم ${ltr(order.order_number)} بنجاح.\nشكراً لثقتك بسايبر سنتر.`,
    not_delivered: [
      `تعذّر تسليم طلبك رقم ${ltr(order.order_number)}.`,
      "نعتذر عن ذلك. يرجى مراسلتنا لترتيب الخطوة التالية.",
    ].join("\n"),
  };
  return `السلام عليكم،\n\n${messages[order.status]}`;
}

type OrderForMessage = {
  order_number: string;
  customer_name: string;
  city_name: string;
  address: string;
  payment_method: PaymentMethod;
  payment_currency: Currency;
  payment_total: number;
  delivery_fee: number;
  bundle_discount_lyd?: number;
  bundle_discount_usd?: number;
  coupon_discount: number;
  total: number;
  items: {
    name: string;
    quantity: number;
    line_total: number;
    line_total_usd: number | null;
  }[];
};

/** The message the customer sends to confirm a new order. */
export function orderConfirmationMessage(order: OrderForMessage) {
  const usdItemsTotal = order.items.reduce((sum, item) => sum + (item.line_total_usd ?? 0), 0);
  const bundleDiscountLyd = order.bundle_discount_lyd ?? 0;
  const bundleDiscountUsd = order.bundle_discount_usd ?? 0;
  const usdCouponDiscount = Math.max(0, usdItemsTotal - bundleDiscountUsd - order.payment_total);
  const formatAmount = (value: number) => order.payment_currency === "USD" ? formatUsd(value) : formatPrice(value);
  const lines = [
    `السلام عليكم، أرجو تأكيد طلبي لدى ${site.nameAr}.`,
    `رقم الطلب: ${ltr(order.order_number)}`,
    "",
    "تفاصيل المنتجات:",
    ...order.items.map((i) => `• ${i.name} × ${i.quantity} = ${order.payment_currency === "USD" ? formatUsd(i.line_total_usd) : formatPrice(i.line_total)}`),
    "",
    `سعر التوصيل: ${order.delivery_fee > 0 ? formatPrice(order.delivery_fee) : deliveryNote}`,
    ...(order.payment_currency === "USD"
      ? [
          ...(bundleDiscountUsd > 0 ? [`خصم الكومبو: - ${formatUsd(bundleDiscountUsd)}`] : []),
          ...(usdCouponDiscount > 0 ? [`خصم الكوبون: - ${formatUsd(usdCouponDiscount)}`] : []),
        ]
      : [
          ...(bundleDiscountLyd > 0 ? [`خصم الكومبو: - ${formatPrice(bundleDiscountLyd)}`] : []),
          ...(order.coupon_discount > 0 ? [`خصم الكوبون: - ${formatPrice(order.coupon_discount)}`] : []),
        ]),
    `المبلغ المطلوب بالدفع (${order.payment_currency}): ${formatAmount(order.payment_total)}`,
    `طريقة الدفع: ${order.payment_method === "cash" && order.payment_currency === "USD" ? "نقداً بالدولار عند الاستلام" : paymentMethods[order.payment_method].short}`,
    "",
    `الاسم: ${order.customer_name}`,
    `العنوان: ${order.city_name}، ${order.address}`,
  ];
  return lines.join("\n");
}

export function customerOrderStatusContent(
  order: OrderForMessage & { status: OrderStatus; rejection_reason?: string | null },
) {
  const content: Record<OrderStatus, {
    title: string;
    description: string;
    buttonLabel: string;
    message: (currentOrder: typeof order) => string;
  }> = {
    pending: {
      title: "شكراً لك، تم استلام طلبك",
      description: "أرسل تفاصيل الطلب لنا على واتساب حتى نؤكده ونجهزه للتوصيل.",
      buttonLabel: "أرسل الطلب على واتساب للتأكيد",
      message: () => orderConfirmationMessage(order),
    },
    confirmed: {
      title: "تم تأكيد طلبك",
      description: order.payment_method === "cash"
        ? "تم تأكيد الطلب وجارٍ تجهيزه. يكون الدفع نقداً عند الاستلام."
        : "تم تأكيد الطلب وجارٍ تجهيزه. يمكنك التحويل في الوقت الذي يناسبك قبل الاستلام، أو عند تواصل مندوب التوصيل معك.",
      buttonLabel: "راسلنا بخصوص طلبك",
      message: (currentOrder) => order.payment_method === "cash"
        ? `تم تأكيد طلبي رقم ${ltr(currentOrder.order_number)} وجارٍ تجهيزه.\nسأسدد نقداً ${order.payment_currency === "USD" ? "بالدولار" : "بالدينار الليبي"} عند الاستلام.`
        : `تم تأكيد طلبي رقم ${ltr(currentOrder.order_number)} وجارٍ تجهيزه.\nسأحوّل في الوقت الذي يناسبني قبل الاستلام، أو عند تواصل المندوب معي.`,
    },
    rejected: {
      title: "المنتج غير متوفر",
      description: "نعتذر، لم يتوفر المنتج المطلوب. راسلنا إذا رغبت باختيار بديل.",
      buttonLabel: "راسلنا لاختيار بديل",
      message: (currentOrder) => `تم إبلاغي بعدم توفر المنتج في طلبي رقم ${ltr(currentOrder.order_number)}.\nأرجو مساعدتي في اختيار بديل.`,
    },
    processing: {
      title: "طلبك قيد التجهيز",
      description: "تم تجهيز الطلب وسيبدأ إرساله للتوصيل.",
      buttonLabel: "استفسر عن التجهيز",
      message: (currentOrder) => `أتابع تجهيز طلبي رقم ${ltr(currentOrder.order_number)}.\nيرجى إبلاغي عند بدء التوصيل.`,
    },
    shipped: {
      title: "طلبك في طريقه إليك",
      description: "طلبك الآن في مرحلة التوصيل.",
      buttonLabel: "استفسر عن التوصيل",
      message: (currentOrder) => `أتابع توصيل طلبي رقم ${ltr(currentOrder.order_number)}.\nأرجو تزويدي بموعد الوصول.`,
    },
    delivered: {
      title: "تم تسليم طلبك",
      description: "تم تسليم الطلب. شكراً لثقتك بسايبر سنتر.",
      buttonLabel: "تواصل معنا",
      message: (currentOrder) => `تم استلام طلبي رقم ${ltr(currentOrder.order_number)}.\nشكراً لكم.`,
    },
    not_delivered: {
      title: "لم يتم تسليم الطلب",
      description: "تعذر تسليم الطلب وأُعيدت الكمية إلى المخزون. تواصل معنا لترتيب طلب جديد.",
      buttonLabel: "تواصل لترتيب طلب جديد",
      message: (currentOrder) => `لم يتم تسليم طلبي رقم ${ltr(currentOrder.order_number)}.\nأرجو التواصل معي لترتيب الخطوة التالية.`,
    },
  };
  const selected = content[order.status];
  return {
    title: selected.title,
    description: selected.description,
    buttonLabel: selected.buttonLabel,
    message: order.status === "pending"
      ? selected.message(order)
      : `السلام عليكم،\n\n${selected.message(order)}`,
  };
}
