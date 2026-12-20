"use client";

import { useRef, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";

export type WarrantyInvoiceItem = {
  productName: string | null;
  variantName: string | null;
  sku: string | null;
  serialNumber: string | null;
  warrantyMonths: number | null;
  warrantyExpiresOn: string | null;
  unitPriceLyd: number | null;
  unitPriceUsd: number | null;
};

export type WarrantyInvoiceDocumentProps = {
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  customerCity: string;
  saleDate: string;
  items: WarrantyInvoiceItem[];
  currency: "LYD" | "USD";
  totalLyd: number | null;
  totalUsd: number | null;
  exchangeRateLyd: number | null;
};

const unavailable = "غير متاح";

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("ar", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function formatAmount(value: number | null | undefined, currency: "LYD" | "USD") {
  if (typeof value !== "number" || !Number.isFinite(value)) return `${unavailable} ${currency}`;
  const amount = new Intl.NumberFormat("ar-LY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${amount} ${currency}`;
}

function formatWarranty(months: number | null | undefined) {
  if (typeof months !== "number" || !Number.isFinite(months)) return "—";
  return `${new Intl.NumberFormat("ar").format(months)} شهر`;
}

export default function WarrantyInvoiceDocument({
  invoiceNumber,
  customerName,
  customerPhone,
  customerCity,
  saleDate,
  items,
  currency,
  totalLyd,
  totalUsd,
  exchangeRateLyd,
}: WarrantyInvoiceDocumentProps) {
  const safeItems = Array.isArray(items) ? items : [];
  const documentRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState("");

  async function downloadPdf() {
    if (!documentRef.current || isGeneratingPdf) return;
    setPdfError("");
    setIsGeneratingPdf(true);
    try {
      const { default: html2pdf } = await import("html2pdf.js");
      const safeInvoiceNumber = (invoiceNumber || "").replace(/[^a-zA-Z0-9_-]/g, "-");
      await html2pdf()
        .set({
          margin: [10, 10, 12, 10],
          filename: `warranty-invoice-${safeInvoiceNumber || "invoice"}.pdf`,
          image: { type: "jpeg", quality: 0.98 },
          enableLinks: true,
          html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: "#fffefa",
            windowWidth: documentRef.current.scrollWidth,
            scrollY: 0,
          },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        })
        .from(documentRef.current)
        .save();
    } catch {
      setPdfError("تعذر تنزيل ملف PDF. أعد المحاولة أو استخدم الطباعة.");
    } finally {
      setIsGeneratingPdf(false);
    }
  }

  return (
    <div
      ref={documentRef}
      className={`warranty-document-shell${isGeneratingPdf ? " pdf-exporting" : ""}`}
      aria-busy={isGeneratingPdf}
    >
      <style>{`
        .warranty-document-shell {
          --paper: #fffefa;
          --ink: #25384c;
          --muted: #637080;
          --rule: #8693a0;
          --tint: #e9edf2;
          --soft: #f4f5f5;
          color: var(--ink);
          font-family: var(--font-body), "Tahoma", "Arial", sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .warranty-document-shell * { box-sizing: border-box; }
        .warranty-paper {
          position: relative;
          isolation: isolate;
          width: min(100%, 920px);
          margin-inline: auto;
          overflow: hidden;
          border: 1px solid #d5d9dc;
          background: var(--paper);
          box-shadow: 0 14px 38px rgb(38 53 69 / 0.09);
        }
        .warranty-paper::before {
          position: absolute;
          z-index: -1;
          top: 43%;
          left: 50%;
          content: "VOLTURA";
          color: #e6e9ec;
          font-family: Georgia, "Times New Roman", serif;
          font-size: clamp(76px, 15vw, 166px);
          font-weight: 700;
          letter-spacing: .08em;
          line-height: 1;
          opacity: .58;
          transform: translate(-50%, -50%) rotate(-24deg);
          white-space: nowrap;
          pointer-events: none;
        }
        .warranty-content { position: relative; padding: clamp(22px, 4vw, 44px); }
        .warranty-business {
          margin: 0;
          color: #203c59;
          font-family: Georgia, "Times New Roman", serif;
          font-size: clamp(22px, 3vw, 30px);
          font-weight: 700;
          letter-spacing: .01em;
          line-height: 1.25;
          text-align: center;
        }
        .warranty-brand-caption {
          margin: 4px 0 15px;
          color: var(--muted);
          font-size: 11px;
          text-align: center;
        }
        .warranty-top-rule { height: 2px; background: #29435f; }
        .warranty-invoice-meta {
          display: grid;
          grid-template-columns: minmax(150px, 220px) 1fr;
          align-items: start;
          gap: 16px;
          margin-top: 24px;
        }
        .warranty-date {
          padding: 7px 10px 8px;
          background: var(--tint);
          text-align: center;
        }
        .warranty-label {
          display: block;
          margin-bottom: 4px;
          color: #536477;
          font-size: 11px;
          font-weight: 700;
        }
        .warranty-value {
          display: block;
          overflow-wrap: anywhere;
          font-size: 13px;
          font-weight: 600;
          line-height: 1.6;
        }
        .warranty-value-ltr {
          direction: ltr;
          text-align: right;
          unicode-bidi: isolate;
          font-variant-numeric: tabular-nums;
        }
        .warranty-heading {
          margin: 23px 0 13px;
          padding: 6px 12px;
          background: var(--tint);
          color: #283e57;
          font-size: 14px;
          font-weight: 700;
          text-align: center;
        }
        .warranty-customer {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px 24px;
          margin: 0 0 24px;
        }
        .warranty-customer-line {
          display: flex;
          align-items: baseline;
          gap: 7px;
          min-width: 0;
          padding: 2px 0;
        }
        .warranty-customer-line .warranty-label { flex: 0 0 auto; margin: 0; }
        .warranty-customer-line .warranty-value { min-width: 0; }
        .warranty-section-title {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 12px;
          margin: 0 0 8px;
        }
        .warranty-section-title h2 { margin: 0; font-size: 14px; font-weight: 700; }
        .warranty-section-title span { color: var(--muted); font-size: 10px; }
        .warranty-table-wrap { overflow-x: auto; }
        .warranty-table {
          width: 100%;
          border: 1px solid #586675;
          border-collapse: collapse;
          background: transparent;
          text-align: start;
          font-size: 11px;
        }
        .warranty-table th, .warranty-table td {
          border: 1px solid #697582;
          padding: 9px 8px;
          vertical-align: top;
          line-height: 1.55;
        }
        .warranty-table thead { background: #e5e9ef; }
        .warranty-table th {
          color: #34475c;
          font-size: 10px;
          font-weight: 700;
          white-space: nowrap;
        }
        .warranty-table tbody tr { break-inside: avoid; }
        .warranty-product { min-width: 180px; font-weight: 700; }
        .warranty-subtext {
          display: block;
          margin-top: 2px;
          color: var(--muted);
          font-size: 9px;
          font-weight: 400;
        }
        .warranty-product-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 2px 10px;
          margin-top: 4px;
        }
        .warranty-product-meta .warranty-subtext { margin-top: 0; }
        .warranty-serial {
          direction: ltr;
          display: inline-block;
          max-width: 100%;
          overflow-wrap: anywhere;
          text-align: left;
          unicode-bidi: isolate;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 10px;
          font-weight: 600;
        }
        .warranty-money { display: block; direction: ltr; text-align: right; unicode-bidi: isolate; white-space: nowrap; }
        .warranty-money + .warranty-money { margin-top: 3px; }
        .warranty-quantity { min-width: 44px; text-align: center; font-variant-numeric: tabular-nums; }
        .warranty-total {
          display: grid;
          grid-template-columns: minmax(140px, 1fr) minmax(220px, 40%);
          margin-inline-start: auto;
          border: 1px solid #586675;
          border-top: 0;
        }
        .warranty-total-label {
          padding: 8px 10px;
          background: var(--tint);
          font-size: 12px;
          font-weight: 700;
        }
        .warranty-total-values { padding: 7px 10px; text-align: end; }
        .warranty-total-value { display: block; font-size: 12px; font-weight: 700; line-height: 1.6; }
        .warranty-total-value + .warranty-total-value { border-top: 1px solid #d1d6da; }
        .warranty-total-value small { margin-inline-start: 6px; color: var(--muted); font-size: 9px; font-weight: 500; }
        .warranty-rate {
          margin: 7px 0 0;
          color: var(--muted);
          font-size: 10px;
          text-align: end;
        }
        .warranty-endnote {
          margin-top: 17px;
          padding: 9px 11px;
          border-inline-start: 2px solid #61758a;
          background: #f3f4f4;
          color: #45566a;
          font-size: 10px;
          line-height: 1.8;
        }
        .warranty-endnote p { margin: 0; }
        .warranty-signatures {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 40px;
          margin-top: 54px;
          padding-inline: 8px;
        }
        .warranty-signature {
          min-height: 62px;
          padding-top: 30px;
          border-top: 1px solid #87919a;
          color: #425165;
          font-size: 11px;
          font-weight: 600;
          text-align: center;
        }
        .warranty-footer {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          margin-top: 22px;
          padding-top: 8px;
          border-top: 1px solid #cbd0d4;
          color: var(--muted);
          font-size: 9px;
        }
        .warranty-print-action {
          display: flex;
          width: min(100%, 920px);
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin: 0 auto 12px;
        }
        .warranty-print-actions { display: flex; flex-wrap: wrap; gap: 8px; }
        .warranty-secondary-button, .warranty-print-button {
          display: inline-flex;
          min-height: 40px;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 0 14px;
          border: 1px solid #c7ced4;
          background: #fffefa;
          color: #293d52;
          cursor: pointer;
          font: inherit;
          font-size: 12px;
          font-weight: 700;
        }
        .warranty-print-button { border-color: #29435f; background: #29435f; color: #fffefa; }
        .warranty-secondary-button:disabled, .warranty-print-button:disabled { cursor: wait; opacity: .65; }
        .warranty-print-button:hover, .warranty-secondary-button:hover { transform: translateY(-1px); }
        .warranty-print-button:focus-visible, .warranty-secondary-button:focus-visible {
          outline: 2px solid #58718c;
          outline-offset: 3px;
        }
        .warranty-pdf-error { margin: 0; color: #a3292d; font-size: 12px; }
        .warranty-document-shell.pdf-exporting .warranty-print-action { display: none !important; }
        @media (max-width: 640px) {
          .warranty-print-action { align-items: stretch; flex-direction: column; }
          .warranty-content { padding: 20px 16px; }
          .warranty-invoice-meta { grid-template-columns: minmax(110px, 38%) 1fr; gap: 10px; }
          .warranty-customer { grid-template-columns: 1fr; gap: 5px; }
          .warranty-table { min-width: 680px; }
          .warranty-total { grid-template-columns: minmax(110px, 1fr) minmax(180px, 45%); }
          .warranty-signatures { gap: 20px; }
        }
        @media print {
          @page { size: A4; margin: 14mm; }
          html, body { background: #fffefa !important; }
          body * { visibility: hidden !important; }
          .warranty-document-shell, .warranty-document-shell * { visibility: visible !important; }
          .warranty-document-shell {
            position: absolute;
            inset: 0;
            z-index: 99999;
            width: 100%;
            background: #fffefa;
          }
          .warranty-print-action { display: none !important; }
          .warranty-paper {
            width: 100%;
            overflow: visible;
            border: 0;
            box-shadow: none;
          }
          .warranty-content { padding: 7mm 0 0; }
          .warranty-paper::before { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .warranty-date, .warranty-heading, .warranty-table thead, .warranty-total-label, .warranty-endnote {
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }
          .warranty-table-wrap { overflow: visible; }
          .warranty-table { min-width: 0; }
          .warranty-signatures, .warranty-invoice-meta, .warranty-customer, .warranty-total { break-inside: avoid; }
        }
      `}</style>

      <div className="warranty-print-action" dir="rtl">
        {pdfError && <p className="warranty-pdf-error" role="alert">{pdfError}</p>}
        <div className="warranty-print-actions">
          <button type="button" className="warranty-print-button" onClick={() => void downloadPdf()} disabled={isGeneratingPdf}>
            {isGeneratingPdf ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Download size={16} aria-hidden />}
            {isGeneratingPdf ? "جارٍ تجهيز PDF…" : "تنزيل ملف PDF"}
          </button>
          <button type="button" className="warranty-secondary-button" onClick={() => window.print()} disabled={isGeneratingPdf}>
            <Printer size={16} aria-hidden /> طباعة
          </button>
        </div>
      </div>

      <article className="warranty-paper" dir="rtl" aria-label="فاتورة ضمان">
        <div className="warranty-content">
          <header>
            <h1 className="warranty-business">Voltura Center</h1>
            <p className="warranty-brand-caption">للأجهزة والمعدات الإلكترونية</p>
            <div className="warranty-top-rule" />
            <div className="warranty-invoice-meta">
              <div className="warranty-date">
                <span className="warranty-label">تاريخ الفاتورة</span>
                <span className="warranty-value warranty-value-ltr" dir="ltr">{formatDate(saleDate)}</span>
              </div>
              <div className="warranty-invoice-number">
                <span className="warranty-label">رقم الفاتورة</span>
                <span className="warranty-value warranty-value-ltr" dir="ltr">{invoiceNumber || "—"}</span>
                <span className="warranty-label" style={{ marginTop: 7 }}>العملة المعتمدة</span>
                <span className="warranty-value warranty-value-ltr" dir="ltr">{currency || "—"}</span>
              </div>
            </div>
            <div className="warranty-heading">فاتورة ضمان</div>
          </header>

          <section className="warranty-customer" aria-label="بيانات العميل">
            <div className="warranty-customer-line">
              <span className="warranty-label">اسم الزبون:</span>
              <span className="warranty-value">{customerName || "—"}</span>
            </div>
            <div className="warranty-customer-line">
              <span className="warranty-label">رقم الهاتف:</span>
              <span className="warranty-value warranty-value-ltr" dir="ltr">{customerPhone || "—"}</span>
            </div>
            <div className="warranty-customer-line">
              <span className="warranty-label">المدينة:</span>
              <span className="warranty-value">{customerCity || "—"}</span>
            </div>
          </section>

          <section aria-labelledby="warranty-products-heading">
            <div className="warranty-section-title">
              <h2 id="warranty-products-heading">تفاصيل المنتجات والضمان</h2>
              <span>يرجى مطابقة الرقم التسلسلي مع المنتج</span>
            </div>
            <div className="warranty-table-wrap">
              <table className="warranty-table">
                <thead>
                  <tr>
                    <th scope="col">ر.م</th>
                    <th scope="col">البيان</th>
                    <th scope="col">السعر (الوحدة)</th>
                    <th scope="col">الكمية</th>
                    <th scope="col">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {safeItems.map((item, index) => (
                    <tr key={`${item.serialNumber || item.sku || item.productName || "item"}-${index}`}>
                      <td>{new Intl.NumberFormat("ar").format(index + 1)}</td>
                      <td className="warranty-product">
                        {item.productName || "منتج غير محدد"}
                        {item.variantName && <span className="warranty-subtext">{item.variantName}</span>}
                        <span className="warranty-product-meta">
                          <span className="warranty-subtext">
                            الرقم التسلسلي: <bdi className="warranty-serial" dir="ltr">{item.serialNumber || "—"}</bdi>
                          </span>
                          <span className="warranty-subtext">الضمان: {formatWarranty(item.warrantyMonths)}</span>
                          <span className="warranty-subtext">ينتهي: {formatDate(item.warrantyExpiresOn)}</span>
                          {item.sku && <span className="warranty-subtext">رمز المنتج: <bdi dir="ltr">{item.sku}</bdi></span>}
                        </span>
                      </td>
                      <td>
                        <span className="warranty-money">{formatAmount(item.unitPriceLyd, "LYD")}</span>
                        <span className="warranty-money">{formatAmount(item.unitPriceUsd, "USD")}</span>
                      </td>
                      <td className="warranty-quantity">١</td>
                      <td>
                        <span className="warranty-money">{formatAmount(item.unitPriceLyd, "LYD")}</span>
                        <span className="warranty-money">{formatAmount(item.unitPriceUsd, "USD")}</span>
                      </td>
                    </tr>
                  ))}
                  {!safeItems.length && (
                    <tr>
                      <td colSpan={5} style={{ padding: "20px", textAlign: "center", color: "#637080" }}>
                        لا توجد منتجات مسجلة في هذه الفاتورة.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="warranty-total">
              <div className="warranty-total-label">الإجمالي</div>
              <div className="warranty-total-values">
                <span className="warranty-total-value">
                  {formatAmount(totalLyd, "LYD")} <small>الدينار الليبي</small>
                </span>
                <span className="warranty-total-value">
                  {formatAmount(totalUsd, "USD")} <small>الدولار الأمريكي</small>
                </span>
              </div>
            </div>
            {typeof exchangeRateLyd === "number" && Number.isFinite(exchangeRateLyd) && exchangeRateLyd > 0 && (
              <p className="warranty-rate">
                سعر الصرف المسجل: 1 USD = {formatAmount(exchangeRateLyd, "LYD")}
              </p>
            )}
          </section>

          <div className="warranty-endnote">
            <p>يرجى الاحتفاظ بهذه الفاتورة لإثبات الضمان، وإبرازها عند طلب الصيانة. القيم التاريخية غير المتاحة موضحة كما هي دون تقدير.</p>
          </div>

          <section className="warranty-signatures" aria-label="التوقيع والختم">
            <div className="warranty-signature">التوقيع والختم</div>
            <div className="warranty-signature">توقيع الزبون</div>
          </section>

          <footer className="warranty-footer">
            <span>Voltura Center</span>
            <span>فاتورة ضمان · <bdi dir="ltr">{invoiceNumber || "—"}</bdi></span>
          </footer>
        </div>
      </article>
    </div>
  );
}
