import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { getCities } from "@/lib/queries";
import { AddressList } from "@/components/account/address-list";

export const metadata: Metadata = { title: "عناويني", robots: { index: false } };

export default async function AddressesPage() {
  const { user } = await requireUser("/account/addresses");
  const [rows, cities] = await Promise.all([
    query<{
      id: number;
      label: string;
      recipient_name: string;
      phone: string;
      details: string;
      is_default: boolean;
      city_name: string | null;
    }>(
      `SELECT a.id, a.label, a.recipient_name, a.phone, a.details, a.is_default, c.name AS city_name
       FROM public.addresses a
       LEFT JOIN public.cities c ON c.id = a.city_id
       WHERE a.user_id = $1
       ORDER BY a.is_default DESC, a.created_at ASC`,
      [user.id],
    ),
    getCities(),
  ]);
  const addresses = rows.map((r) => ({
    id: r.id,
    label: r.label,
    recipient_name: r.recipient_name,
    phone: r.phone,
    details: r.details,
    is_default: r.is_default,
    city: r.city_name ? { name: r.city_name } : null,
  }));
  return (
    <section>
      <h1 className="mb-4 text-xl font-bold">عناويني</h1>
      <AddressList addresses={addresses} cities={cities} />
    </section>
  );
}
