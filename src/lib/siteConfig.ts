/**
 * Canonical site URL & brand label helpers (zero Three.js imports).
 */

export const DEFAULT_SITE_URL = "http://localhost:3000";
export const DEFAULT_SITE_LABEL = "AETHER // 01";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_SITE_URL;

  try {
    const parsed = new URL(raw);
    const cleanedPath =
      parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${cleanedPath}`;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function getSiteLabel(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_LABEL?.trim();
  return raw && raw.length > 0 ? raw : DEFAULT_SITE_LABEL;
}
