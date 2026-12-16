import { deliveryNote, site, paymentMethods, type PaymentMethod } from "./site";
import { formatPrice } from "./format";

export function whatsappLink(text?: string) {
  const base = `https://wa.me/${site.whatsapp}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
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
}) {
  const approved = `تمت الموافقة على طلبك ${order.order_number}، وجارٍ تجهيزه الآن.`;
  const paymentInstructions: Record<PaymentMethod, string> = {
    cash: "طريقة الدفع: نقداً عند الاستلام.",
    bank_transfer: "طريقة الدفع: حوالة مصرفية. سننسق معك تفاصيل الدفع عند التواصل معك.",
    onepay: [
      "طريقة الدفع: ون باي.",
      `رقم الحساب: ${paymentMethods.onepay.account.number}`,
      `المصرف: ${paymentMethods.onepay.account.bank}`,
      `المستفيد: ${paymentMethods.onepay.account.holder}`,
      "يرجى الانتظار وعدم التحويل الآن؛ يكون الدفع بعد أن يتواصل معك مندوب التوصيل.",
    ].join("\n"),
    lypay: [
      "طريقة الدفع: LyPay.",
      `IBAN: ${paymentMethods.lypay.account.number}`,
      `المصرف: ${paymentMethods.lypay.account.bank}`,
      `المستفيد: ${paymentMethods.lypay.account.holder}`,
      "يرجى الانتظار وعدم التحويل الآن؛ يكون الدفع بعد أن يتواصل معك مندوب التوصيل.",
    ].join("\n"),
  };
  return `${approved}\n${paymentInstructions[order.payment_method]}`;
}

type OrderForMessage = {
  order_number: string;
  customer_name: string;
  city_name: string;
  address: string;
  payment_method: PaymentMethod;
  delivery_fee: number;
  coupon_discount: number;
  total: number;
  items: { name: string; quantity: number; line_total: number }[];
};

/** The message the customer sends to confirm a new order. */
export function orderConfirmationMessage(order: OrderForMessage) {
  const lines = [
    `مرحباً ${site.nameAr}، أريد تأكيد طلبي رقم ${order.order_number}`,
    "",
    ...order.items.map((i) => `• ${i.name} × ${i.quantity} = ${formatPrice(i.line_total)}`),
    "",
    `سعر التوصيل: ${order.delivery_fee > 0 ? formatPrice(order.delivery_fee) : deliveryNote}`,
    ...(order.coupon_discount > 0 ? [`خصم الكوبون: ${formatPrice(order.coupon_discount)}`] : []),
    `الإجمالي: ${formatPrice(order.total)}`,
    `طريقة الدفع: ${paymentMethods[order.payment_method].short}`,
    "",
    `الاسم: ${order.customer_name}`,
    `العنوان: ${order.city_name}، ${order.address}`,
  ];
  return lines.join("\n");
}
