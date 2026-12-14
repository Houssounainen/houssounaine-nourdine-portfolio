import type { SupabaseClient } from "@supabase/supabase-js";

export type Signatory = { title: string; name: string | null; slug?: string };

/**
 * Signataires des documents officiels, repris de l’organigramme (postes du Bureau).
 * Si un poste n’est pas encore attribué, la case de signature reste vierge.
 */
export async function getSignatories(supabase: SupabaseClient, slugs: { slug: string; title: string }[]): Promise<Signatory[]> {
  const { data } = await supabase
    .from("organization_positions")
    .select("slug,members(full_name)")
    .in("slug", slugs.map(item => item.slug));
  const names = new Map<string, string | null>();
  for (const row of (data || []) as { slug: string; members: { full_name: string } | { full_name: string }[] | null }[]) {
    const member = Array.isArray(row.members) ? row.members[0] : row.members;
    names.set(row.slug, member?.full_name || null);
  }
  return slugs.map(item => ({ title: item.title, name: names.get(item.slug) || null, slug: item.slug }));
}

export const FINANCE_SIGNATORIES = [
  { slug: "tresorerie", title: "Le Trésorier" },
  { slug: "president", title: "Le Président" },
];

export const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Indian/Antananarivo" }) : "—";

export const formatAriary = (value: number) => Number(value || 0).toLocaleString("fr-FR") + " Ar";
