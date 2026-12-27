import { NextRequest } from "next/server";
import { GET as exportDailySales } from "@/app/api/admin/daily-sales/export/route";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return exportDailySales(request);
}
