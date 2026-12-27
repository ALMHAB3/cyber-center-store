import { redirect } from "next/navigation";

export default function ZakatRedirect() {
  redirect("/admin/treasury");
}
