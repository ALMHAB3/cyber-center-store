import { NextRequest } from "next/server";
import { GET as exportTreasury } from "@/app/api/admin/treasury/export/route";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return exportTreasury(request);
}
