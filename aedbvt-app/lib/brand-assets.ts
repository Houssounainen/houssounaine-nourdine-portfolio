import type { SupabaseClient } from "@supabase/supabase-js";

/** Postes du Bureau qui peuvent avoir une signature enregistrée. */
export const SIGNATURE_POSTS = [
  { slug: "president", title: "Le Président" },
  { slug: "tresorerie", title: "Le Trésorier" },
  { slug: "secretariat", title: "Le Secrétaire général" },
] as const;

export type BrandPaths = { stamp?: string | null; signatures?: Record<string, string | null> };
export type BrandAssets = { stampUrl: string | null; signatureUrls: Record<string, string> };

export const BRAND_BUCKET = "branding";
export const BRAND_SETTING_KEY = "brand_assets";

export async function getBrandPaths(supabase: SupabaseClient): Promise<BrandPaths> {
  const { data } = await supabase.from("app_settings").select("value").eq("key", BRAND_SETTING_KEY).maybeSingle();
  const value = data?.value;
  return value && typeof value === "object" ? value as BrandPaths : {};
}

/**
 * Cachet et signatures sous forme de liens signés (valables 1 h), lus avec la session de la personne connectée.
 * Les fichiers restent privés : aucun lien public n’existe.
 */
export async function getBrandAssets(supabase: SupabaseClient): Promise<BrandAssets> {
  const paths = await getBrandPaths(supabase);
  const entries: [string, string][] = [];
  if (paths.stamp) entries.push(["stamp", paths.stamp]);
  for (const [slug, path] of Object.entries(paths.signatures || {})) if (path) entries.push([slug, path]);
  if (!entries.length) return { stampUrl: null, signatureUrls: {} };
  const { data } = await supabase.storage.from(BRAND_BUCKET).createSignedUrls(entries.map(([, path]) => path), 3600);
  const urls = new Map((data || []).map(item => [item.path, item.signedUrl]));
  const signatureUrls: Record<string, string> = {};
  let stampUrl: string | null = null;
  for (const [slug, path] of entries) {
    const url = urls.get(path);
    if (!url) continue;
    if (slug === "stamp") stampUrl = url; else signatureUrls[slug] = url;
  }
  return { stampUrl, signatureUrls };
}
