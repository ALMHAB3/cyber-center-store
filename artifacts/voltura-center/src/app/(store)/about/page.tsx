import type { Metadata } from "next";
import { ProsePage } from "@/components/ui/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "من نحن", description: site.description, alternates: { canonical: "/about" } };

export default function AboutPage() {
  return (
    <ProsePage title="من نحن" intro={site.tagline}>
      <section>
        <h2>فولتورا سنتر</h2>
        <p>
          متجر إلكترونيات من مصراتة. نراجع حالياً بيانات المنتجات والمدن قبل إعادة فتح الطلبات.
        </p>
      </section>
      <section>
        <h2>ما نلتزم به</h2>
        <ul>
          <li>ستظهر المنتجات وأسعارها بعد اعتماد بيانات المتجر.</li>
          <li>ستُعلن المدن ورسوم التوصيل قبل فتح الطلبات.</li>
          <li>للاستفسار، تواصل معنا عبر قنوات الاتصال الموجودة في الموقع.</li>
          <li>الدفع نقداً عند الاستلام متاح حالياً؛ ستُضاف طرق التحويل بعد تأكيد بياناتها.</li>
        </ul>
      </section>
    </ProsePage>
  );
}
