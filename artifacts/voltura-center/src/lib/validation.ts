import { z } from "zod";
import { normalizeLibyanPhone } from "@/lib/phone";

/** Libyan mobile: 091–096 + 7 digits. Accepts local and +218 / 00218 formats. */
export const libyanPhone = z
  .string()
  .trim()
  .transform(normalizeLibyanPhone)
  .refine((v) => /^09[1-6]\d{7}$/.test(v), "أدخل رقماً ليبياً صحيحاً، مثال: ‎+218 91 234 5678");

export const checkoutSchema = z.object({
  customerName: z.string().trim().min(3, "اكتب الاسم الكامل").max(80),
  phone: libyanPhone,
  cityId: z.string().trim()
    .refine((value) => value === "" || /^[1-9]\d*$/.test(value), "اختر مدينة مسجلة أو اكتب اسم المدينة"),
  cityName: z.string().trim().min(2, "اكتب اسم المدينة").max(80, "اسم المدينة طويل جداً"),
  address: z.string().trim().min(5, "اكتب العنوان بالتفصيل (المنطقة، الشارع، أقرب معلم)").max(300),
  notes: z.string().trim().max(500).optional(),
  paymentCurrency: z.enum(["LYD", "USD"], { message: "اختر عملة الدفع" }),
  paymentMethod: z.enum(["cash", "onepay", "lypay"], { message: "اختر طريقة الدفع" }),
  couponCode: z.string().trim().max(40).optional(),
}).superRefine((value, context) => {
  if (value.paymentCurrency === "USD" && value.paymentMethod !== "cash") {
    context.addIssue({
      code: "custom",
      path: ["paymentMethod"],
      message: "الدفع بالدولار متاح نقداً فقط",
    });
  }
});

export type CheckoutInput = z.input<typeof checkoutSchema>;

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "أدخل البريد الإلكتروني أو اسم المستخدم")
    .max(200, "بيانات الدخول طويلة جداً")
    .refine(
      (value) =>
        value.includes("@")
          ? z.string().email().safeParse(value).success
          : /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,31}$/.test(value),
      "أدخل بريداً إلكترونياً أو اسم مستخدم صحيحاً",
    ),
  password: z.string().min(1, "أدخل كلمة المرور"),
});

export const emailSchema = z.object({ email: z.string().trim().email("أدخل بريداً إلكترونياً صحيحاً") });

export const newPasswordSchema = z
  .object({ password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل"), confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "كلمتا المرور غير متطابقتين" });

export const trackSchema = z.object({
  orderNumber: z.string().trim().min(4, "أدخل رقم الطلب"),
  phone: libyanPhone,
});
