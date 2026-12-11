import { NextResponse } from "next/server";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth";

const ALLOWED_FOLDERS = new Set(["products", "banners", "brands"]);
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const current = await getCurrentUser();
  if (!current?.isAdmin) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const folder = String(formData.get("folder") ?? "products");

  if (!ALLOWED_FOLDERS.has(folder)) {
    return NextResponse.json({ error: "مجلد غير صالح" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "لم يتم إرفاق ملف" }, { status: 400 });
  }
  const ext = ALLOWED_TYPES[file.type];
  if (!ext) {
    return NextResponse.json({ error: "الصيغ المسموحة: JPG، PNG، WEBP، AVIF" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "حجم الصورة أكبر من 5 ميغابايت" }, { status: 400 });
  }

  const filename = `${crypto.randomUUID()}.${ext}`;
  const relPath = `${folder}/${filename}`;
  const uploadDir = path.join(process.cwd(), "uploads", folder);
  await fs.mkdir(uploadDir, { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(path.join(uploadDir, filename), buffer);

  return NextResponse.json({ path: relPath });
}
