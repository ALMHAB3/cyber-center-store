import { NextRequest } from "next/server";
import { GET as exportShipments } from "@/app/api/admin/accounting/purchases/export/route";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return exportShipments(request);
}
