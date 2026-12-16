import { NextRequest } from "next/server";
import { GET as exportOrders } from "@/app/api/admin/orders/export/route";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return exportOrders(request);
}
