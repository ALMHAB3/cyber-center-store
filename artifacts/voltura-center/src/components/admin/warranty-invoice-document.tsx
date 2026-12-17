"use client";

import { useMemo, useRef, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";

export type WarrantyInvoiceItem = {
  productName: string;
  variantName: string | null;
  sku: string | null;
  serialNumber: string;
  warrantyMonths: number;
  warrantyExpiresOn: string | null;
};

export type WarrantyInvoiceDocumentProps = {
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  customerCity: string;
  saleDate: string;
  items: WarrantyInvoiceItem[];
};

function formatDate(value: string | null) {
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

function formatWarranty(months: number) {
  const safeMonths = Number.isFinite(months) ? months : 0;
  return `${new Intl.NumberFormat("ar").format(safeMonths)} شهر`;
}

export default function WarrantyInvoiceDocument({
  invoiceNumber,
  customerName,
  customerPhone,
  customerCity,
  saleDate,
  items,
}: WarrantyInvoiceDocumentProps) {
  const itemCount = useMemo(() => new Intl.NumberFormat("ar").format(items.length), [items.length]);
  const documentRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState("");

  async function downloadPdf() {
    if (!documentRef.current || isGeneratingPdf) return;
    setPdfError("");
    setIsGeneratingPdf(true);
    try {
      const { default: html2pdf } = await import("html2pdf.js");
      const safeInvoiceNumber = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "-");
      await html2pdf()
        .set({
          margin: [10, 10, 12, 10],
          filename: `warranty-invoice-${safeInvoiceNumber || "invoice"}.pdf`,
          image: { type: "jpeg", quality: 0.98 },
          enableLinks: true,
          html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: "#ffffff",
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
    <div ref={documentRef} className={`warranty-document-shell${isGeneratingPdf ? " pdf-exporting" : ""}`} aria-busy={isGeneratingPdf}>
      <style>{`
        .warranty-document-shell {
          --warranty-ink: #0c1f2e;
          --warranty-muted: #557080;
          --warranty-border: #d6e3e7;
          --warranty-wash: #f3f7f8;
          --warranty-accent: #0a7e8f;
          color: var(--warranty-ink);
          font-family: var(--font-body), "Segoe UI", Tahoma, sans-serif;
        }
        .warranty-document-shell * { box-sizing: border-box; }
        .warranty-paper {
          width: min(100%, 920px);
          margin-inline: auto;
          overflow: hidden;
          border: 1px solid var(--warranty-border);
          border-radius: 18px;
          background: #fff;
          box-shadow: 0 12px 36px rgb(12 31 46 / 0.08);
        }
        .warranty-top-rule {
          height: 6px;
          background: linear-gradient(90deg, #0c1f2e 0%, #0f3c41 65%, #87f1fe 100%);
        }
        .warranty-content { padding: clamp(20px, 4vw, 42px); }
        .warranty-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 24px;
          padding-bottom: 26px;
          border-bottom: 1px solid var(--warranty-border);
        }
        .warranty-brand {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }
        .warranty-mark {
          display: grid;
          width: 42px;
          height: 42px;
          flex: 0 0 auto;
          place-items: center;
          border-radius: 12px;
          background: var(--warranty-ink);
          color: #87f1fe;
        }
        .warranty-brand-name {
          margin: 0;
          font-size: 17px;
          font-weight: 800;
          letter-spacing: -0.035em;
        }
        .warranty-brand-caption {
          margin: 3px 0 0;
          color: var(--warranty-muted);
          font-size: 11px;
          letter-spacing: 0.02em;
        }
        .warranty-heading { text-align: end; }
        .warranty-heading h1 {
          margin: 0;
          font-family: var(--font-heading), var(--font-body), "Segoe UI", Tahoma, sans-serif;
          font-size: clamp(22px, 3vw, 30px);
          font-weight: 800;
          letter-spacing: -0.04em;
          line-height: 1.2;
        }
        .warranty-heading p {
          margin: 7px 0 0;
          color: var(--warranty-muted);
          font-size: 12px;
        }
        .warranty-summary {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-top: 22px;
        }
        .warranty-summary-cell {
          min-width: 0;
          padding: 13px 15px;
          border: 1px solid var(--warranty-border);
          border-radius: 12px;
          background: var(--warranty-wash);
        }
        .warranty-label {
          display: block;
          margin-bottom: 6px;
          color: var(--warranty-muted);
          font-size: 11px;
          font-weight: 600;
        }
        .warranty-value {
          display: block;
          overflow-wrap: anywhere;
          font-size: 14px;
          font-weight: 700;
          line-height: 1.5;
        }
        .warranty-value-ltr {
          direction: ltr;
          text-align: right;
          unicode-bidi: isolate;
          font-variant-numeric: tabular-nums;
        }
        .warranty-section-title {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 12px;
          margin: 30px 0 12px;
        }
        .warranty-section-title h2 {
          margin: 0;
          font-size: 16px;
          font-weight: 800;
        }
        .warranty-section-title span {
          color: var(--warranty-muted);
          font-size: 11px;
        }
        .warranty-table-wrap {
          overflow: hidden;
          border: 1px solid var(--warranty-border);
          border-radius: 12px;
        }
        .warranty-table {
          width: 100%;
          border-collapse: collapse;
          text-align: start;
          font-size: 12px;
        }
        .warranty-table thead { background: #e9f1f3; }
        .warranty-table th {
          padding: 11px 12px;
          color: #365462;
          font-size: 10px;
          font-weight: 700;
          white-space: nowrap;
        }
        .warranty-table td {
          padding: 13px 12px;
          vertical-align: top;
          line-height: 1.55;
        }
        .warranty-table tbody tr + tr td { border-top: 1px solid var(--warranty-border); }
        .warranty-product { min-width: 140px; font-weight: 700; }
        .warranty-subtext {
          display: block;
          margin-top: 3px;
          color: var(--warranty-muted);
          font-size: 10px;
          font-weight: 400;
        }
        .warranty-serial {
          direction: ltr;
          display: inline-block;
          max-width: 100%;
          overflow-wrap: anywhere;
          text-align: left;
          unicode-bidi: isolate;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.015em;
        }
        .warranty-endnote {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          margin-top: 20px;
          padding: 14px 15px;
          border-inline-start: 3px solid var(--warranty-accent);
          border-radius: 8px;
          background: #f3f7f8;
          color: #365462;
          font-size: 11px;
          line-height: 1.8;
        }
        .warranty-endnote p { margin: 0; }
        .warranty-footer {
          display: flex;
          justify-content: space-between;
          gap: 16px;
          margin-top: 28px;
          padding-top: 15px;
          border-top: 1px solid var(--warranty-border);
          color: var(--warranty-muted);
          font-size: 10px;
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
        .warranty-secondary-button {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          min-height: 40px;
          padding: 0 14px;
          border: 1px solid var(--warranty-border);
          border-radius: 10px;
          background: #fff;
          color: var(--warranty-ink);
          cursor: pointer;
          font: inherit;
          font-size: 12px;
          font-weight: 700;
        }
        .warranty-secondary-button:disabled, .warranty-print-button:disabled { cursor: wait; opacity: 0.65; }
        .warranty-pdf-error { margin: 0; color: #b42332; font-size: 12px; }
        .warranty-print-button {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          min-height: 40px;
          padding: 0 15px;
          border: 0;
          border-radius: 10px;
          background: var(--warranty-ink);
          color: #eaf6f8;
          cursor: pointer;
          font: inherit;
          font-size: 12px;
          font-weight: 700;
          transition: transform 160ms ease, opacity 160ms ease;
        }
        .warranty-print-button:hover { transform: translateY(-1px); }
        .warranty-print-button:focus-visible { outline: 2px solid var(--warranty-accent); outline-offset: 3px; }
        .warranty-document-shell.pdf-exporting .warranty-print-action { display: none !important; }
        @media (max-width: 640px) {
          .warranty-print-action { align-items: stretch; flex-direction: column; }
          .warranty-paper { border-radius: 14px; }
          .warranty-header { gap: 14px; }
          .warranty-mark { width: 36px; height: 36px; border-radius: 10px; }
          .warranty-brand-name { font-size: 14px; }
          .warranty-brand-caption { font-size: 9px; }
          .warranty-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .warranty-table-wrap { overflow-x: auto; }
          .warranty-table { min-width: 680px; }
        }
        @media print {
          @page { size: A4; margin: 14mm; }
          html, body { background: #fff !important; }
          body * { visibility: hidden !important; }
          .warranty-document-shell, .warranty-document-shell * { visibility: visible !important; }
          .warranty-document-shell {
            position: absolute;
            inset: 0;
            z-index: 99999;
            width: 100%;
            background: #fff;
          }
          .warranty-document-shell { color: #0c1f2e !important; }
          .warranty-print-action { display: none !important; }
          .warranty-paper {
            width: 100%;
            overflow: visible;
            border: 0;
            border-radius: 0;
            box-shadow: none;
          }
          .warranty-content { padding: 8mm 0 0; }
          .warranty-top-rule { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .warranty-summary-cell, .warranty-table thead, .warranty-endnote {
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }
          .warranty-table-wrap { overflow: visible; }
          .warranty-table { min-width: 0; }
          .warranty-table tr { break-inside: avoid; }
          .warranty-header, .warranty-summary, .warranty-section-title { break-inside: avoid; }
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
        <div className="warranty-top-rule" aria-hidden="true" />
        <div className="warranty-content">
          <header className="warranty-header">
            <div className="warranty-brand">
              <span className="warranty-mark" aria-hidden="true">
                <svg width="23" height="23" viewBox="0 0 24 24" fill="none">
                  <path d="M13.1 2.8 5.7 13h5l-.8 8.2L18.3 11h-5.1l-.1-8.2Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
              </span>
              <div>
                <p className="warranty-brand-name">Voltura Center</p>
                <p className="warranty-brand-caption">مستند خدمة إلكتروني</p>
              </div>
            </div>
            <div className="warranty-heading">
              <h1>فاتورة الضمان</h1>
              <p>بيانات البيع والمنتجات والأرقام التسلسلية</p>
            </div>
          </header>

          <section className="warranty-summary" aria-label="بيانات الفاتورة والعميل">
            <div className="warranty-summary-cell">
              <span className="warranty-label">رقم الفاتورة</span>
              <span className="warranty-value warranty-value-ltr" dir="ltr">{invoiceNumber || "—"}</span>
            </div>
            <div className="warranty-summary-cell">
              <span className="warranty-label">تاريخ البيع</span>
              <span className="warranty-value">{formatDate(saleDate)}</span>
            </div>
            <div className="warranty-summary-cell">
              <span className="warranty-label">اسم العميل</span>
              <span className="warranty-value">{customerName || "—"}</span>
            </div>
            <div className="warranty-summary-cell">
              <span className="warranty-label">رقم الهاتف</span>
              <span className="warranty-value warranty-value-ltr" dir="ltr">{customerPhone || "—"}</span>
            </div>
            <div className="warranty-summary-cell">
              <span className="warranty-label">المدينة</span>
              <span className="warranty-value">{customerCity || "—"}</span>
            </div>
            <div className="warranty-summary-cell">
              <span className="warranty-label">عدد المنتجات</span>
              <span className="warranty-value">{itemCount}</span>
            </div>
          </section>

          <section aria-labelledby="warranty-products-heading">
            <div className="warranty-section-title">
              <h2 id="warranty-products-heading">تفاصيل المنتجات والضمان</h2>
              <span>يرجى مطابقة الرقم التسلسلي على المنتج</span>
            </div>
            <div className="warranty-table-wrap">
              <table className="warranty-table">
                <thead>
                  <tr>
                    <th scope="col">المنتج</th>
                    <th scope="col">الرقم التسلسلي</th>
                    <th scope="col">مدة الضمان</th>
                    <th scope="col">انتهاء الضمان</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={`${item.serialNumber}-${index}`}>
                      <td className="warranty-product">
                        {item.productName || "—"}
                        {item.variantName && <span className="warranty-subtext">{item.variantName}</span>}
                        {item.sku && (
                          <span className="warranty-subtext" dir="rtl">
                            رمز المنتج: <bdi dir="ltr">{item.sku}</bdi>
                          </span>
                        )}
                      </td>
                      <td><span className="warranty-serial" dir="ltr">{item.serialNumber || "—"}</span></td>
                      <td>{formatWarranty(item.warrantyMonths)}</td>
                      <td>{formatDate(item.warrantyExpiresOn)}</td>
                    </tr>
                  ))}
                  {!items.length && (
                    <tr>
                      <td colSpan={4} style={{ padding: "24px", textAlign: "center", color: "var(--warranty-muted)" }}>
                        لا توجد منتجات مسجلة في هذه الفاتورة.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="warranty-endnote">
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ flex: "0 0 auto", marginTop: 2 }}>
              <path d="M12 3 5 6v5c0 4.5 2.9 7.8 7 10 4.1-2.2 7-5.5 7-10V6l-7-3Z" stroke="var(--warranty-accent)" strokeWidth="1.7" strokeLinejoin="round" />
              <path d="m9 12 2 2 4-4" stroke="var(--warranty-accent)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p>احتفظ بهذه الفاتورة للرجوع إلى بيانات المنتجات والأرقام التسلسلية الموضحة فيها.</p>
          </div>

          <footer className="warranty-footer">
            <span>Voltura Center</span>
            <span>فاتورة ضمان · {invoiceNumber || "—"}</span>
          </footer>
        </div>
      </article>
    </div>
  );
}
