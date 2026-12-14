"use server";

import { revalidatePath } from "next/cache";
import { getAccessContext } from "@/lib/server-access";
import { BRAND_BUCKET, BRAND_SETTING_KEY, SIGNATURE_POSTS, getBrandPaths, type BrandPaths } from "@/lib/brand-assets";

const SLOTS = new Set<string>(["stamp", ...SIGNATURE_POSTS.map(post => post.slug)]);

async function save(paths: BrandPaths) {
  const { allowed, supabase } = await getAccessContext("admin_manage");
  if (!allowed) throw new Error("Réservé à l’administrateur.");
  const { error } = await supabase.from("app_settings").upsert({ key: BRAND_SETTING_KEY, value: paths, updated_at: new Date().toISOString() });
  if (error) throw new Error("Enregistrement impossible.");
}

/** Enregistre le fichier déjà envoyé dans le stockage privé et retire l’ancien. */
export async function setBrandAsset(slot: string, path: string) {
  const { allowed, supabase } = await getAccessContext("admin_manage");
  if (!allowed) return { error: "Réservé à l’administrateur." };
  if (!SLOTS.has(slot) || !path.startsWith(slot + "/") || path.includes("..")) return { error: "Fichier non valide." };
  const paths = await getBrandPaths(supabase);
  const previous = slot === "stamp" ? paths.stamp : paths.signatures?.[slot];
  const next: BrandPaths = slot === "stamp"
    ? { ...paths, stamp: path }
    : { ...paths, signatures: { ...(paths.signatures || {}), [slot]: path } };
  try { await save(next); } catch (error) { return { error: (error as Error).message }; }
  if (previous && previous !== path) await supabase.storage.from(BRAND_BUCKET).remove([previous]);
  revalidatePath("/admin/identite");
  return { ok: true };
}

export async function removeBrandAsset(formData: FormData) {
  const slot = String(formData.get("slot") || "");
  const { allowed, supabase } = await getAccessContext("admin_manage");
  if (!allowed || !SLOTS.has(slot)) return;
  const paths = await getBrandPaths(supabase);
  const previous = slot === "stamp" ? paths.stamp : paths.signatures?.[slot];
  const next: BrandPaths = slot === "stamp"
    ? { ...paths, stamp: null }
    : { ...paths, signatures: { ...(paths.signatures || {}), [slot]: null } };
  await save(next);
  if (previous) await supabase.storage.from(BRAND_BUCKET).remove([previous]);
  revalidatePath("/admin/identite");
}
