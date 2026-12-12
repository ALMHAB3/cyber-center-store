/** Turns a stored image path into a URL. Paths starting with "/" are files in /public (demo images). */
export function imageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("/objects/")) return `/api/storage${path}`;
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("/")) return path;
  return `/api/storage/objects/${path}`;
}
