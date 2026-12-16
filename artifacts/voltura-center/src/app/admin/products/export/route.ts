import { GET as exportProducts } from "@/app/api/admin/products/export/route";

export const dynamic = "force-dynamic";

export async function GET() {
  return exportProducts();
}
