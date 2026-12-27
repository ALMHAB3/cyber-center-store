import type { Metadata } from "next";
import { Mail, MapPin, Phone } from "lucide-react";
import { site } from "@/lib/site";
import { FacebookIcon, InstagramIcon, TikTokIcon, WhatsAppIcon } from "@/components/ui/brand-icons";
import { ContactForm } from "@/components/store/contact-form";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata: Metadata = {
  title: "تواصل معنا",
  description: `تواصل مع ${site.nameAr} للاستفسار عن المنتجات والطلبات والتوصيل.`,
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const channels = [
    { icon: WhatsAppIcon, label: "واتساب", value: site.phoneDisplay, href: site.whatsapp && whatsappLink(), ltr: true },
    { icon: Phone, label: "الهاتف", value: site.phoneDisplay, href: site.phoneIntl && `tel:${site.phoneIntl}`, ltr: true },
    { icon: Mail, label: "البريد الإلكتروني", value: site.email, href: site.email && `mailto:${site.email}`, ltr: true },
    { icon: MapPin, label: "العنوان", value: site.address },
    { icon: InstagramIcon, label: "إنستغرام", value: site.name, href: site.social.instagram, ltr: true },
    { icon: TikTokIcon, label: "TikTok", value: site.name, href: site.social.tiktok, ltr: true },
    { icon: FacebookIcon, label: "فيسبوك", value: site.name, href: site.social.facebook, ltr: true },
  ].filter(({ label, href }) => href || label === "العنوان");
  return (
    <div className="mx-auto max-w-5xl px-4 pt-5 lg:px-6">
      <Breadcrumbs items={[{ label: "تواصل معنا" }]} />
      <h1 className="text-2xl font-bold sm:text-3xl">تواصل معنا</h1>
      <p className="mt-2 text-muted">نرد على واتساب بأسرع وقت خلال ساعات العمل.</p>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ul className="grid grid-cols-1 content-start gap-3 sm:grid-cols-2">
          {channels.map(({ icon: Icon, label, value, href, ltr }) => (
            <li key={label} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink text-primary">
                <Icon size={20} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-muted">{label}</span>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" dir={ltr ? "ltr" : undefined} className="num block truncate font-semibold hover:text-primary-strong">
                    {value}
                  </a>
                ) : (
                  <span className="block font-semibold">{value}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-bold">أرسل لنا رسالة</h2>
          <ContactForm />
        </div>
      </div>
    </div>
  );
}
