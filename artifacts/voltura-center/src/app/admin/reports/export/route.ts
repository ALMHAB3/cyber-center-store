import { NextRequest } from "next/server";
import { GET as exportReport } from "@/app/api/admin/reports/export/route";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return exportReport(request);
}
