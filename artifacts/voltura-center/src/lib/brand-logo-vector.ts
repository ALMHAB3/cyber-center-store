export type BrandLogoVectorPath = {
  d: string;
  fill: string;
  opacity: number;
};

export type BrandLogoVector = {
  width: number;
  height: number;
  paths: BrandLogoVectorPath[];
};

const VECTOR_PATH_PREFIX = "brands/vector/";
const VECTOR_PATH_RE = /^brands\/vector\/([A-Za-z0-9_-]{1,700})\/([0-9a-f-]{36})\.svg$/i;
const PATH_DATA_RE = /^[MmLlHhVvCcSsQqTtAaZzEe0-9+.,\s-]+$/;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const SVG_PATH_RE = /<path fill="(#[0-9a-f]{6})" stroke="\1" stroke-width="1" d="([^"]+)"(?: opacity="([0-9.]+)")?\/>/gi;

/** Only original raster assets uploaded to the brands folder can be traced. */
export function isBrandRasterStoragePath(path: string): boolean {
  if (path.length > 500 || !path.startsWith("brands/") || path.startsWith(VECTOR_PATH_PREFIX)) return false;
  const segments = path.split("/");
  if (segments.length < 2 || segments.some((segment) => !segment || segment === "." || segment === "..")) return false;
  if (segments.some((segment) => !/^[A-Za-z0-9._-]+$/.test(segment))) return false;
  return /\.(?:jpe?g|png|webp|avif)$/i.test(segments.at(-1) ?? "");
}

/** Reads the preserved raster source from a generated SVG object's encoded storage path. */
export function getOriginalBrandLogoPath(path: string | null | undefined): string | null {
  if (!path) return null;
  const vectorMatch = VECTOR_PATH_RE.exec(path);
  if (vectorMatch) {
    try {
      const encoded = vectorMatch[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = encoded + "=".repeat((4 - (encoded.length % 4)) % 4);
      const binary = atob(padded);
      const sourcePath = new TextDecoder().decode(
        Uint8Array.from(binary, (character) => character.charCodeAt(0)),
      );
      return isBrandRasterStoragePath(sourcePath) ? sourcePath : null;
    } catch {
      return null;
    }
  }
  return isBrandRasterStoragePath(path) ? path : null;
}

export function isGeneratedBrandLogoVectorPath(path: string | null | undefined): boolean {
  return Boolean(path && VECTOR_PATH_RE.test(path) && getOriginalBrandLogoPath(path));
}

/** Do not serve arbitrary SVGs as brand artwork; vector files must use our generated storage format. */
export function isSafeBrandLogoDisplayPath(path: string | null | undefined): boolean {
  if (!path) return false;
  if (isGeneratedBrandLogoVectorPath(path) || isBrandRasterStoragePath(path)) return true;
  return !/\.svg(?:$|[?#])/i.test(path);
}

export function createBrandLogoVectorPath(sourcePath: string, id: string): string {
  const bytes = new TextEncoder().encode(sourcePath);
  const encoded = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return `${VECTOR_PATH_PREFIX}${encoded}/${id}.svg`;
}

/** Detects raster data from file bytes rather than trusting an uploaded MIME type. */
export function rasterImageMimeType(bytes: Uint8Array): string | null {
  if (bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    return "image/webp";
  }
  if (bytes.length >= 16
    && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp"
    && /(?:avif|avis)/.test(String.fromCharCode(...bytes.slice(8, Math.min(bytes.length, 64))))) {
    return "image/avif";
  }
  return null;
}

/** Rejects SVG markup and non-path data; only bounded, simple vector paths are accepted. */
export function validateBrandLogoVector(input: unknown): BrandLogoVector | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const width = value.width;
  const height = value.height;
  if (!Number.isInteger(width) || !Number.isInteger(height)
    || (width as number) < 1 || (width as number) > 512
    || (height as number) < 1 || (height as number) > 512
    || !Array.isArray(value.paths) || value.paths.length < 1 || value.paths.length > 1024) {
    return null;
  }

  let totalPathBytes = 0;
  const paths: BrandLogoVectorPath[] = [];
  for (const item of value.paths) {
    if (!item || typeof item !== "object") return null;
    const candidate = item as Record<string, unknown>;
    const d = candidate.d;
    const fill = candidate.fill;
    const opacity = candidate.opacity;
    if (typeof d !== "string" || d.length < 3 || d.length > 120_000 || !PATH_DATA_RE.test(d) || !/[Mm]/.test(d.trimStart()[0] ?? "")
      || typeof fill !== "string" || !HEX_COLOR_RE.test(fill)
      || typeof opacity !== "number" || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
      return null;
    }
    totalPathBytes += d.length;
    if (totalPathBytes > 500_000) return null;
    const normalizedOpacity = Number(opacity.toFixed(3));
    if (normalizedOpacity > 0) paths.push({ d, fill: fill.toLowerCase(), opacity: Math.min(1, normalizedOpacity) });
  }
  if (!paths.length) return null;
  return { width: width as number, height: height as number, paths };
}

export function buildSafeBrandLogoSvg(input: BrandLogoVector): string {
  const vector = validateBrandLogoVector(input);
  if (!vector) throw new Error("Invalid logo vector data.");
  const paths = vector.paths.map(({ d, fill, opacity }) => {
    const alpha = opacity < 1 ? ` opacity="${opacity.toFixed(3)}"` : "";
    // d contains only SVG path commands and numeric separators; fill is a fixed hex color.
    return `<path fill="${fill}" stroke="${fill}" stroke-width="1" d="${d.trim()}"${alpha}/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${vector.width}" height="${vector.height}" viewBox="0 0 ${vector.width} ${vector.height}">${paths}</svg>`;
}

/** Confirms stored SVG bytes exactly match the canonical path-only output we generate. */
export function isSafeGeneratedBrandLogoSvg(svg: string): boolean {
  const root = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)">([\s\S]+)<\/svg>$/.exec(svg);
  if (!root || svg.length > 1_000_000) return false;
  const width = Number(root[1]);
  const height = Number(root[2]);
  if (width !== Number(root[3]) || height !== Number(root[4])) return false;
  const body = root[5];
  const paths: BrandLogoVectorPath[] = [];
  let matched = "";
  for (const match of body.matchAll(SVG_PATH_RE)) {
    const [, fill, d, opacityText] = match;
    const opacity = opacityText === undefined ? 1 : Number(opacityText);
    paths.push({ d, fill, opacity });
    matched += match[0];
    if (paths.length > 1024) return false;
  }
  if (!paths.length || matched !== body) return false;
  const vector = validateBrandLogoVector({ width, height, paths });
  return Boolean(vector && buildSafeBrandLogoSvg(vector) === svg);
}
