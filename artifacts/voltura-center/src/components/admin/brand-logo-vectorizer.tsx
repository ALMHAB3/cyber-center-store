"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ImageTracer from "imagetracerjs";
import { ImagePlus, LoaderCircle, RotateCcw, WandSparkles } from "lucide-react";
import { restoreBrandLogoOriginal, saveBrandLogoVector } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import {
  buildSafeBrandLogoSvg,
  getOriginalBrandLogoPath,
  isBrandRasterStoragePath,
  rasterImageMimeType,
  validateBrandLogoVector,
  type BrandLogoVector,
} from "@/lib/brand-logo-vector";
import { imageUrl } from "@/lib/images";
import { createClient } from "@/lib/supabase/client";

function parseTracerColor(color: string): string | null {
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(color);
  if (rgb) {
    const channels = rgb.slice(1).map(Number);
    if (channels.some((channel) => channel > 255)) return null;
    return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  }
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  return null;
}

function parseTracerOutput(svg: string): BrandLogoVector | null {
  if (svg.length > 2_000_000 || /<!doctype|<script|foreignObject|<image|<use/i.test(svg)) return null;
  const document = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = document.documentElement;
  if (root.localName !== "svg" || document.querySelector("parsererror")) return null;
  const width = Number.parseInt(root.getAttribute("width") ?? "", 10);
  const height = Number.parseInt(root.getAttribute("height") ?? "", 10);
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;

  const paths: BrandLogoVector["paths"] = [];
  for (const node of Array.from(root.children)) {
    if (node.localName !== "path") return null;
    const d = node.getAttribute("d") ?? "";
    const fill = parseTracerColor(node.getAttribute("fill") ?? "");
    const opacityText = node.getAttribute("opacity") ?? "1";
    const opacity = Number(opacityText);
    if (!fill || !Number.isFinite(opacity)) return null;
    paths.push({ d, fill, opacity });
  }
  return validateBrandLogoVector({ width, height, paths });
}

export function BrandLogoVectorizer({
  brandId,
  brandName,
  logoPath,
}: {
  brandId: number;
  brandName: string;
  logoPath: string;
}) {
  const router = useRouter();
  const sourcePath = getOriginalBrandLogoPath(logoPath);
  const isVector = logoPath.startsWith("brands/vector/") && sourcePath !== null;
  const [preview, setPreview] = useState<{ vector: BrandLogoVector; svg: string; sourcePath: string } | null>(null);
  const [busy, setBusy] = useState<"preview" | "approve" | "restore" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function makePreview() {
    setBusy("preview");
    setMessage(null);
    setError(null);
    setPreview(null);
    try {
      if (!sourcePath || !isBrandRasterStoragePath(sourcePath)) {
        throw new Error("ارفع نسخة PNG أو JPG أو WEBP أو AVIF إلى صور الماركات قبل تحويلها.");
      }
      const supabase = createClient();
      const { data: blob, error: downloadError } = await supabase.storage.from("media").download(sourcePath);
      if (downloadError || !blob || blob.size > 5 * 1024 * 1024) {
        throw new Error("تعذّر قراءة الصورة الأصلية أو تجاوزت 5 ميغابايت.");
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const mimeType = rasterImageMimeType(bytes);
      if (!mimeType) throw new Error("الملف ليس صورة نقطية آمنة؛ لم يتم تعديل الشعار.");

      const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }));
      if (bitmap.width < 1 || bitmap.height < 1 || bitmap.width > 8192 || bitmap.height > 8192) {
        bitmap.close();
        throw new Error("أبعاد الصورة كبيرة جداً للمعاينة الآمنة.");
      }
      const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        bitmap.close();
        throw new Error("تعذّر تجهيز معاينة الشعار.");
      }
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();

      const imageData = context.getImageData(0, 0, width, height);
      const traced = ImageTracer.imagedataToSVG(imageData, {
        numberofcolors: 16,
        colorquantcycles: 3,
        pathomit: 2,
        ltres: 1,
        qtres: 1,
        roundcoords: 2,
        layering: 0,
      });
      const vector = parseTracerOutput(traced);
      if (!vector) throw new Error("نتيجة التتبع معقدة أو غير صالحة؛ أبقينا الصورة الأصلية دون تغيير.");
      setPreview({ vector, svg: buildSafeBrandLogoSvg(vector), sourcePath });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذّر إنشاء معاينة SVG.");
    } finally {
      setBusy(null);
    }
  }

  async function approvePreview() {
    if (!preview) return;
    setBusy("approve");
    setError(null);
    setMessage(null);
    try {
      const result = await saveBrandLogoVector({ brandId, sourcePath: preview.sourcePath, vector: preview.vector });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPreview(null);
      setMessage(result.message);
      router.refresh();
    } catch {
      setError("تعذّر حفظ نسخة SVG؛ بقي الشعار الأصلي كما هو.");
    } finally {
      setBusy(null);
    }
  }

  async function restoreOriginal() {
    setBusy("restore");
    setError(null);
    setMessage(null);
    try {
      const result = await restoreBrandLogoOriginal(brandId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPreview(null);
      setMessage(result.message);
      router.refresh();
    } catch {
      setError("تعذّرت استعادة الصورة؛ بقي الشعار الحالي كما هو.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mt-3 rounded-xl border border-border bg-surface-2 p-3" aria-label={`تحويل شعار ${brandName}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={makePreview} disabled={busy !== null}>
          {busy === "preview" ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <WandSparkles size={16} aria-hidden />}
          معاينة SVG
        </Button>
        {isVector && (
          <Button type="button" variant="outline" onClick={restoreOriginal} disabled={busy !== null}>
            {busy === "restore" ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <RotateCcw size={16} aria-hidden />}
            استعادة الصورة الأصلية
          </Button>
        )}
        {!sourcePath && (
          <span className="flex items-center gap-1 text-xs text-muted">
            <ImagePlus size={14} aria-hidden />
            ارفع صورة نقطية إلى مجلد شعارات الماركات أولاً.
          </span>
        )}
      </div>

      <p className="mt-2 text-xs leading-5 text-muted">
        تُنشأ مسارات SVG محلياً من الشعار. لا يتغير الشعار في المتجر حتى تعتمد المعاينة، وتبقى الصورة الأصلية محفوظة للاستعادة.
      </p>

      {preview && (
        <div className="mt-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1 text-xs font-semibold text-muted">الأصل</p>
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-border bg-surface p-3">
                <Image src={imageUrl(preview.sourcePath)!} alt={`الأصل: ${brandName}`} fill sizes="160px" unoptimized className="object-contain p-3" />
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-muted">معاينة SVG المتجهي</p>
              <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-border bg-surface p-3">
                <Image
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview.svg)}`}
                  alt={`معاينة SVG: ${brandName}`}
                  width={preview.vector.width}
                  height={preview.vector.height}
                  unoptimized
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">
            {preview.vector.paths.length} مساراً متجهياً · {preview.vector.width} × {preview.vector.height}
          </p>
          <Button type="button" onClick={approvePreview} disabled={busy !== null} className="mt-3">
            {busy === "approve" ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <WandSparkles size={16} aria-hidden />}
            اعتماد SVG وحفظ الأصل
          </Button>
        </div>
      )}

      {message && <p className="mt-2 text-sm text-success" role="status">{message}</p>}
      {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </section>
  );
}
