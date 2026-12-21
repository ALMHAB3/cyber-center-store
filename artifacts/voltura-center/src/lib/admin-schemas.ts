import { z } from "zod";

const slug = z
  .string()
  .trim()
  .min(2, "الرابط قصير جداً")
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "الرابط بأحرف إنجليزية صغيرة وأرقام وشرطات فقط، مثل asus-vivobook-15");

const usd = z.coerce
  .number({ message: "أدخل السعر بالدولار" })
  .positive("السعر أكبر من صفر")
  .max(1_000_000)
  .refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة");

const optionalUsd = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number().min(0).max(1_000_000).nullable(),
);

const optionalInt = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number().int().min(0).nullable(),
);

const optionalOfferQuantity = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z.number().int().min(2, "أقل كمية للعرض قطعتان").max(99).nullable(),
);

const productVariantSchema = z.object({
  variantId: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v === null ? null : Number(v)),
    z.number().int().positive().nullable(),
  ),
  colorName: z.string().trim().min(1, "اكتب اسم اللون").max(60),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "اختر لوناً صحيحاً"),
  sku: z.string().trim().max(60).optional().or(z.literal("")),
  imagePath: z.string().min(1, "ارفع صورة لهذا اللون").max(500),
  stock: z.coerce.number().int().min(0).max(1_000_000, "المخزون أكبر من الحد المسموح"),
});

const productBaseSchema = z.object({
  name: z.string().trim().min(3, "اكتب اسم المنتج").max(200),
  slug,
  sku: z.string().trim().max(60).optional().or(z.literal("")),
  categoryId: z.coerce.number().int().positive("اختر القسم"),
  brandId: optionalInt,
  description: z.string().trim().max(5000).optional().or(z.literal("")),
  priceUsd: usd,
  discountPercent: z.coerce.number().int().min(0).max(90, "أقصى خصم 90%"),
  quantityOfferQuantity: optionalOfferQuantity,
  quantityOfferPriceUsd: optionalUsd,
  costUsd: optionalUsd,
  stock: z.coerce.number().int().min(0, "المخزون لا يقل عن صفر"),
  reorderThreshold: z.coerce.number().int().min(0).max(1_000_000),
  variants: z.array(productVariantSchema).max(24, "الحد الأقصى 24 لوناً"),
  warrantyMonths: z.coerce.number().int().min(0).max(120),
  offerEndsAt: z.string().optional().or(z.literal("")),
  isFeatured: z.boolean(),
  isActive: z.boolean(),
  showStockQuantity: z.boolean().default(false),
  showInComingSoon: z.boolean().default(false),
  specs: z.array(z.object({ key: z.string().trim().max(60), value: z.string().trim().max(200) })).max(40),
  images: z.array(z.object({ path: z.string().min(1) })).max(12),
});

export const productSchema = productBaseSchema.superRefine((values, context) => {
  const quantitySet = values.quantityOfferQuantity !== null;
  const priceSet = values.quantityOfferPriceUsd !== null;
  if (quantitySet !== priceSet) {
    context.addIssue({
      code: "custom",
      path: [quantitySet ? "quantityOfferPriceUsd" : "quantityOfferQuantity"],
      message: "أدخل كمية العرض وسعرها معاً، أو اتركهما فارغين",
    });
    return;
  }
  if (values.quantityOfferQuantity === null || values.quantityOfferPriceUsd === null) return;
  if (values.quantityOfferPriceUsd <= 0) {
    context.addIssue({
      code: "custom",
      path: ["quantityOfferPriceUsd"],
      message: "سعر المجموعة أكبر من صفر",
    });
    return;
  }

  const regularUnitUsd = values.discountPercent > 0
    ? Math.ceil((Math.round(values.priceUsd * 100) * (100 - values.discountPercent)) / 10_000)
    : values.priceUsd;
  if (values.quantityOfferPriceUsd >= regularUnitUsd * values.quantityOfferQuantity) {
    context.addIssue({
      code: "custom",
      path: ["quantityOfferPriceUsd"],
      message: "يجب أن يكون سعر الكمية أقل من سعر القطع العادي",
    });
  }
});
export type ProductFormValues = z.input<typeof productSchema>;

const shipmentProductVariantSchema = productVariantSchema
  .omit({ variantId: true, stock: true })
  .extend({
    shipmentQuantity: z.coerce.number().int().min(0).max(1_000_000),
  });

export const shipmentNewProductSchema = productBaseSchema
  .omit({
    costUsd: true,
    stock: true,
    reorderThreshold: true,
    variants: true,
    quantityOfferQuantity: true,
    quantityOfferPriceUsd: true,
  })
  .extend({
    variants: z.array(shipmentProductVariantSchema).max(24, "الحد الأقصى 24 لوناً"),
  });

export const settingsSchema = z.object({
  usdToLyd: z.coerce.number({ message: "أدخل سعر الصرف" }).positive("سعر الصرف أكبر من صفر").max(1000),
});

export const annualGoalsSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2200),
  revenueTarget: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  profitTarget: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  ordersTarget: z.coerce.number().int().min(0).max(1_000_000_000),
});

const accountingAmount = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const accountingDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "أدخل تاريخاً صحيحاً");
const treasuryAccountId = z.enum([
  "north_africa_bank",
  "national_commercial_bank",
  "cash_lyd",
  "cash_usd",
  "foreign_currency_usd",
]);
export const accountingSupplierSchema = z.object({
  name: z.string().trim().min(2, "اكتب اسم المورد").max(160),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  email: z.string().trim().max(200).email("البريد الإلكتروني غير صحيح").optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const supplierInvoiceAttachmentSchema = z.object({
  path: z.string().trim().min(1).max(500),
  fileName: z.string().trim().min(1).max(240),
  contentType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
  fileSize: z.number().int().positive().max(15 * 1024 * 1024),
});

export const inventoryReceiptSchema = z.object({
  supplierId: z.coerce.number().int().positive("اختر المورد"),
  idempotencyKey: z.string().uuid("معرّف طلب الشحنة غير صحيح"),
  invoiceCurrency: z.enum(["USD", "CNY"]),
  invoiceExchangeRate: z.coerce.number().positive("أدخل سعر صرف اليوان مقابل الدولار").max(1_000_000),
  invoiceRef: z.string().trim().max(120).optional().or(z.literal("")),
  invoiceAttachments: z.array(supplierInvoiceAttachmentSchema).max(10, "الحد الأقصى 10 ملفات للفاتورة"),
  expectedArrivalOn: accountingDate.optional().or(z.literal("")),
  shippingCostUsd: z.coerce.number().min(0).max(1_000_000_000_000).refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة"),
  customsCostUsd: z.coerce.number().min(0).max(1_000_000_000_000).refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة"),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  items: z.array(z.object({
    productId: z.number().int().positive().nullable(),
    variantId: z.number().int().positive().nullable().default(null),
    newProduct: shipmentNewProductSchema.nullable(),
    quantity: z.number().int().positive().max(1_000_000),
    unitCostInvoice: z.number().min(0).max(1_000_000)
      .refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة"),
  }).refine((item) => (item.productId !== null) !== (item.newProduct !== null), {
    message: "اختر منتجاً موجوداً أو أدخل بيانات منتج جديد",
  }).refine((item) => item.productId !== null || item.variantId === null, {
    message: "اختر لوناً لمنتج موجود فقط",
  }).refine((item) => item.newProduct === null || item.newProduct.variants.reduce((sum, variant) => sum + variant.shipmentQuantity, 0) <= item.quantity, {
    message: "مجموع القطع الموزعة على الألوان أكبر من كمية هذا الصنف",
  })).min(1, "أضف صنفاً واحداً على الأقل").max(100),
}).refine((d) => {
  const keys = d.items
    .filter((item) => item.productId !== null)
    .map((item) => `${item.productId}:${item.variantId ?? "unassigned"}`);
  return new Set(keys).size === keys.length;
}, {
  message: "لا تكرر اللون نفسه أو المخزون العام للمنتج في الشحنة",
  path: ["items"],
}).refine((d) => {
  const unitUsd = (amount: number) => d.invoiceCurrency === "CNY"
    ? Math.round((amount / d.invoiceExchangeRate) * 100) / 100
    : amount;
  const totalUsd = d.shippingCostUsd + d.customsCostUsd
    + d.items.reduce((sum, item) => sum + item.quantity * unitUsd(item.unitCostInvoice), 0);
  return Number.isFinite(totalUsd) && totalUsd <= 1_000_000_000_000;
}, {
  message: "إجمالي الشحنة أكبر من الحد المسموح",
  path: ["items"],
}).refine((d) => {
  const invoiceTotalOriginal = d.items.reduce((sum, item) => sum + item.quantity * item.unitCostInvoice, 0);
  return Number.isFinite(invoiceTotalOriginal) && invoiceTotalOriginal <= 1_000_000_000_000;
}, {
  message: "إجمالي فاتورة المورد أكبر من الحد المسموح",
  path: ["items"],
});

export const inventoryShipmentArrivalSchema = z.object({
  receiptId: z.string().uuid("رقم فاتورة الشحنة غير صحيح"),
  receivedOn: accountingDate,
});

export const inventoryReceiptEditSchema = z.object({
  receiptId: z.string().uuid("رقم الفاتورة غير صحيح"),
  supplierId: z.coerce.number().int().positive("اختر المورد"),
  invoiceCurrency: z.enum(["USD", "CNY"]),
  invoiceExchangeRate: z.coerce.number().positive("أدخل سعر صرف اليوان مقابل الدولار").max(1_000_000),
  invoiceRef: z.string().trim().max(120).optional().or(z.literal("")),
  invoiceAttachments: z.array(supplierInvoiceAttachmentSchema).max(10, "الحد الأقصى 10 ملفات للفاتورة"),
  receivedOn: accountingDate,
  shippingCostUsd: z.coerce.number().min(0).max(1_000_000_000_000)
    .refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة"),
  customsCostUsd: z.coerce.number().min(0).max(1_000_000_000_000)
    .refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة"),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    variantId: z.preprocess(
      (value) => value === "" || value === undefined || value === null ? null : Number(value),
      z.number().int().positive().nullable(),
    ),
    quantity: z.coerce.number().int().positive().max(1_000_000),
    unitCostInvoice: z.coerce.number().min(0).max(1_000_000)
      .refine((v) => Math.round(v * 100) === v * 100, "سنتان كحد أقصى بعد الفاصلة"),
  })).min(1, "أضف صنفاً واحداً على الأقل").max(100),
}).refine((value) => {
  const keys = value.items.map((item) => `${item.productId}:${item.variantId ?? "unassigned"}`);
  return new Set(keys).size === keys.length;
}, {
  message: "لا تكرر المنتج أو اللون نفسه في الفاتورة",
  path: ["items"],
}).refine((value) => {
  const invoiceTotalOriginal = value.items.reduce((sum, item) => sum + item.quantity * item.unitCostInvoice, 0);
  return Number.isFinite(invoiceTotalOriginal) && invoiceTotalOriginal <= 1_000_000_000_000;
}, {
  message: "إجمالي فاتورة المورد أكبر من الحد المسموح",
  path: ["items"],
});

export const inventoryReceiptFinancialCorrectionSchema = z.object({
  receiptId: z.string().uuid("رقم الفاتورة غير صحيح"),
  invoiceCurrency: z.enum(["USD", "CNY"]),
  invoiceExchangeRate: z.coerce.number().positive("أدخل سعر صرف اليوان مقابل الدولار").max(1_000_000),
  shippingCostUsd: z.coerce.number().min(0).max(1_000_000_000_000)
    .refine((value) => Math.round(value * 100) === value * 100, "سنتان كحد أقصى بعد الفاصلة"),
  customsCostUsd: z.coerce.number().min(0).max(1_000_000_000_000)
    .refine((value) => Math.round(value * 100) === value * 100, "سنتان كحد أقصى بعد الفاصلة"),
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    variantId: z.preprocess(
      (value) => value === "" || value === undefined || value === null ? null : Number(value),
      z.number().int().positive().nullable(),
    ),
    quantity: z.coerce.number().int().positive().max(1_000_000),
    unitCostInvoice: z.coerce.number().min(0).max(1_000_000)
      .refine((value) => Math.round(value * 100) === value * 100, "سنتان كحد أقصى بعد الفاصلة"),
  })).min(1, "يجب أن تحتوي الشحنة على صنف واحد على الأقل").max(100),
}).superRefine((value, context) => {
  if (value.invoiceCurrency === "USD" && value.invoiceExchangeRate !== 1) {
    context.addIssue({
      code: "custom",
      path: ["invoiceExchangeRate"],
      message: "سعر صرف فاتورة الدولار يساوي 1",
    });
  }
  const invoiceTotal = value.items.reduce((sum, item) => sum + item.quantity * item.unitCostInvoice, 0);
  const totalUsd = value.shippingCostUsd + value.customsCostUsd + value.items.reduce((sum, item) => (
    sum + item.quantity * (value.invoiceCurrency === "CNY"
      ? Math.round((item.unitCostInvoice / value.invoiceExchangeRate) * 100) / 100
      : item.unitCostInvoice)
  ), 0);
  if (!Number.isFinite(invoiceTotal) || invoiceTotal > 1_000_000_000_000) {
    context.addIssue({
      code: "custom",
      path: ["items"],
      message: "إجمالي فاتورة المورد أكبر من الحد المسموح",
    });
  }
  if (!Number.isFinite(totalUsd) || totalUsd > 1_000_000_000_000) {
    context.addIssue({
      code: "custom",
      path: ["items"],
      message: "إجمالي الشحنة أكبر من الحد المسموح",
    });
  }
  const keys = value.items.map((item) => `${item.productId}:${item.variantId ?? "unassigned"}`);
  if (new Set(keys).size !== keys.length) {
    context.addIssue({
      code: "custom",
      path: ["items"],
      message: "لا تكرر المنتج أو اللون نفسه في الفاتورة",
    });
  }
});

export const supplierPaymentSchema = z.object({
  receiptId: z.string().uuid(),
  amount: z.coerce.number().positive("أدخل مبلغاً أكبر من صفر").max(1_000_000_000_000),
  currency: z.enum(["USD", "LYD"]),
  paidOn: accountingDate,
  accountId: treasuryAccountId,
  paymentType: z.enum(["goods", "shipping"]),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
}).superRefine((value, context) => {
  if (value.currency === "USD" && Math.round(value.amount * 100) !== value.amount * 100) {
    context.addIssue({ code: "custom", path: ["amount"], message: "أدخل الدولار بدقة سنتين كحد أقصى بعد الفاصلة" });
  }
  if (value.currency === "LYD" && !Number.isInteger(value.amount)) {
    context.addIssue({ code: "custom", path: ["amount"], message: "أدخل الدينار كعدد صحيح" });
  }
  if ((value.currency === "LYD" && ["cash_usd", "foreign_currency_usd"].includes(value.accountId))
      || (value.currency === "USD" && !["cash_usd", "foreign_currency_usd"].includes(value.accountId))) {
    context.addIssue({ code: "custom", path: ["accountId"], message: "اختر حساباً بعملة الدفعة" });
  }
});

export const accountingExpenseSchema = z.object({
  expenseType: z.literal("operating"),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(240),
  amount: z.coerce.number().positive().max(1_000_000_000_000),
  currency: z.enum(["LYD", "USD"]),
  incurredOn: accountingDate,
});

export const treasuryExternalIncomeSchema = z.object({
  category: z.string().trim().min(2, "أدخل تصنيف المدخول").max(80),
  description: z.string().trim().min(2, "أدخل بيان المدخول").max(240),
  amount: z.coerce.number().positive("المبلغ أكبر من صفر").max(1_000_000_000_000),
  currency: z.enum(["LYD", "USD"]),
  receivedOn: accountingDate,
  accountId: treasuryAccountId,
}).superRefine((value, context) => {
  if ((value.currency === "LYD" && ["cash_usd", "foreign_currency_usd"].includes(value.accountId))
      || (value.currency === "USD" && !["cash_usd", "foreign_currency_usd"].includes(value.accountId))) {
    context.addIssue({ code: "custom", path: ["accountId"], message: "اختر حساباً بعملة الإيصال" });
  }
});

export const treasuryCashOutSchema = z.object({
  category: z.string().trim().min(2, "أدخل تصنيف المصروف").max(80),
  description: z.string().trim().min(2, "أدخل بيان المصروف").max(240),
  amount: z.coerce.number().positive("المبلغ أكبر من صفر").max(1_000_000_000_000),
  currency: z.enum(["LYD", "USD"]),
  paidOn: accountingDate,
  accountId: treasuryAccountId,
  notes: z.string().trim().max(500).optional().or(z.literal("")),
}).superRefine((value, context) => {
  if ((value.currency === "LYD" && ["cash_usd", "foreign_currency_usd"].includes(value.accountId))
      || (value.currency === "USD" && !["cash_usd", "foreign_currency_usd"].includes(value.accountId))) {
    context.addIssue({ code: "custom", path: ["accountId"], message: "اختر حساباً بعملة إيصال الصرف" });
  }
});

export const treasuryOpeningBalancesSchema = z.object({
  openingOn: accountingDate,
  northAfricaBank: z.coerce.number().int().min(0).max(1_000_000_000_000),
  nationalCommercialBank: z.coerce.number().int().min(0).max(1_000_000_000_000),
  cashLyd: z.coerce.number().int().min(0).max(1_000_000_000_000),
  cashUsd: z.coerce.number().min(0).max(1_000_000_000_000)
    .refine((value) => Math.round(value * 100) === value * 100, "سنتان كحد أقصى بعد الفاصلة"),
  foreignCurrencyUsd: z.coerce.number().min(0).max(1_000_000_000_000)
    .refine((value) => Math.round(value * 100) === value * 100, "سنتان كحد أقصى بعد الفاصلة"),
});

export const accountingExpenseTemplateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  expenseType: z.literal("operating"),
  category: z.string().trim().min(2).max(80),
  amount: z.coerce.number().positive().max(1_000_000_000_000),
  currency: z.enum(["LYD", "USD"]),
  dayOfMonth: z.coerce.number().int().min(1).max(31),
  startsOn: accountingDate,
  endsOn: z.string().optional().or(z.literal("")),
});

export const salaryExpenseSchema = z.object({
  description: z.string().trim().min(2).max(240),
  amount: z.coerce.number().positive().max(1_000_000_000_000),
  incurredOn: accountingDate,
});

export const salaryTemplateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  amount: z.coerce.number().positive().max(1_000_000_000_000),
  startsOn: z.string().regex(/^\d{4}-\d{2}-01$/, "يبدأ الراتب المتكرر في أول الشهر"),
  endsOn: z.string().optional().or(z.literal("")),
});

export const salaryTemplateUpdateSchema = z.object({
  templateId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive().max(1_000_000_000_000),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "اختر نهاية شهر صحيحة").optional().or(z.literal("")),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export const expensePaymentSchema = z.object({
  expenseId: z.coerce.number().int().positive(),
  amountLyd: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  paidOn: accountingDate,
  accountId: treasuryAccountId,
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export const recurringMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}-01$/, "اختر الشهر"),
});

export const accountingOpeningBalancesSchema = z.object({
  asOfDate: accountingDate,
  cashLyd: accountingAmount,
  bankLyd: accountingAmount,
  receivablesLyd: accountingAmount,
  supplierPayablesLyd: accountingAmount,
  otherLiabilitiesLyd: accountingAmount,
});

export const zakatAssessmentSchema = z.object({
  assessmentDate: accountingDate,
  haulStartDate: accountingDate,
  nisabLyd: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  cashLyd: accountingAmount,
  bankLyd: accountingAmount,
  receivablesLyd: accountingAmount,
  otherLiabilitiesLyd: accountingAmount,
}).refine((value) => value.haulStartDate <= value.assessmentDate, {
  message: "بداية الحول بعد تاريخ التقييم",
  path: ["haulStartDate"],
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, "اكتب اسم القسم").max(80),
  slug,
  icon: z.string().trim().min(1),
  imagePath: z.string().trim().max(500).optional().or(z.literal("")),
  parentId: optionalInt,
  sortOrder: z.coerce.number().int().default(0),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean(),
});

export const brandSchema = z.object({
  name: z.string().trim().min(1, "اكتب اسم الماركة").max(80),
  slug,
  logoPath: z.string().trim().max(500).optional().or(z.literal("")),
  sortOrder: z.coerce.number().int().default(0),
  isActive: z.boolean(),
});

export const bannerSchema = z.object({
  title: z.string().trim().min(2, "اكتب العنوان").max(120),
  subtitle: z.string().trim().max(200).optional(),
  imagePath: z.string().trim().min(1, "ارفع صورة البانر"),
  linkUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !v || (v.startsWith("/") && !v.startsWith("//")) || v.startsWith("https://"), "الرابط يبدأ بـ / أو https://")
    .optional(),
  buttonLabel: z.string().trim().max(40).optional(),
  sortOrder: z.coerce.number().int().default(0),
  isActive: z.boolean(),
});

export const couponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "الكود 3 أحرف على الأقل")
    .max(30)
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z0-9_-]+$/.test(v), "الكود بأحرف إنجليزية وأرقام فقط"),
  type: z.enum(["percent", "fixed"]),
  value: z.coerce.number().int().positive("القيمة أكبر من صفر"),
  minSubtotal: z.coerce.number().int().min(0).default(0),
  maxDiscount: optionalInt,
  usageLimit: optionalInt,
  expiresAt: z.string().optional(),
  isActive: z.boolean(),
});

export const citySchema = z.object({
  name: z.string().trim().min(2).max(60),
  region: z.enum(["west", "east", "south"], { message: "اختر المنطقة" }),
  isActive: z.boolean(),
});
