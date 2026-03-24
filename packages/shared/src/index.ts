export type Severity = "error" | "warning";

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const SUPPORTED_IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

export function normalizeZipPath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+/g, "/");
}

export function sortByNormalizedPath<T extends { path: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => normalizeZipPath(a.path).localeCompare(normalizeZipPath(b.path)));
}

export function slugify(input: string): string {
  const normalized = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.length > 0 ? normalized : "item";
}

export function basename(path: string): string {
  const normalized = normalizeZipPath(path);
  const parts = normalized.split("/");
  return parts[parts.length - 1] ?? normalized;
}

export function extensionOf(path: string): string {
  const file = basename(path);
  const index = file.lastIndexOf(".");
  if (index < 0) {
    return "";
  }
  return file.slice(index).toLowerCase();
}

export function isSupportedImageFilename(path: string): boolean {
  return SUPPORTED_IMAGE_EXTENSIONS.has(extensionOf(path));
}

export function mimeFromFilename(path: string): string | null {
  switch (extensionOf(path)) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return null;
  }
}

export function isValidHref(href: string): boolean {
  try {
    const url = new URL(href);
    return LINK_PROTOCOLS.has(url.protocol);
  } catch {
    return false;
  }
}

export function createStableIdFactory(prefix: string): (seed: string) => string {
  const counts = new Map<string, number>();

  return (seed: string) => {
    const base = slugify(seed);
    const count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);

    if (count === 1) {
      return `${prefix}_${base}`;
    }

    return `${prefix}_${base}_${count}`;
  };
}

export function toDataUri(buffer: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

export function compactText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}
