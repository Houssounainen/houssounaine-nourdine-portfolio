export const TZ = "Indian/Antananarivo";

/**
 * Date du jour à Madagascar (AAAA-MM-JJ). Le serveur tourne en temps universel (UTC) :
 * « new Date().toISOString().slice(0,10) » donnait la veille entre minuit et 3 h.
 */
export function todayIso(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Jour du mois à Madagascar (getDate() donnait le jour à l’heure du serveur). */
export function dayOfMonth(date: Date) {
  return Number(new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "numeric" }).format(date));
}

/** Date et heure lisibles, toujours à l’heure de Madagascar. */
export function dateTimeFr(value: string | Date) {
  return new Date(value).toLocaleString("fr-FR", { timeZone: TZ });
}

export function relativeTime(date: string | Date, now = Date.now()) {
  const value = typeof date === "string" ? new Date(date) : date;
  const seconds = Math.round((now - value.getTime()) / 1000);
  if (seconds < 60) return "à l’instant";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "hier" : `il y a ${days} j`;
  return value.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: value.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric", timeZone: TZ });
}

export function initials(name?: string | null) {
  const words = (name || "?").split(/\s+/).filter(Boolean);
  // « Contrôle des comptes » → CC, pas CD : les petits mots de liaison ne comptent pas.
  const main = words.filter(word => !/^(de|des|du|d['’].*|la|le|les|l['’].*|et|&|à|au|aux)$/i.test(word));
  return (main.length ? main : words).map(part => part.replace(/^[dl]['’]/i, "")[0] || part[0]).slice(0, 2).join("").toUpperCase();
}

export function isMissingTable(error: { code?: string } | null | undefined) {
  return Boolean(error && ["42P01", "PGRST205", "PGRST200"].includes(error.code || ""));
}

export function publicMediaPrefix() {
  return `${(process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "")}/storage/v1/object/public/community-media/`;
}

/** Ne conserve que des URL d’images de notre propre stockage public. */
export function safeImageUrls(values: FormDataEntryValue[], max: number) {
  const prefix = publicMediaPrefix();
  return values.map(String).filter(url => url.startsWith(prefix) && !url.includes("..")).slice(0, max);
}

/** Ajoute l’image de couverture aux articles publics (fonction dédiée, sans altérer get_public_articles). */
export async function withCovers<T extends { slug: string; cover_url?: string | null }>(supabase: { rpc: (fn: string) => PromiseLike<{ data: unknown }> }, articles: T[]): Promise<T[]> {
  if (!articles.length) return articles;
  const { data } = await supabase.rpc("get_public_article_covers");
  const covers = new Map(((data || []) as { slug: string; cover_url: string }[]).map(row => [row.slug, row.cover_url]));
  return articles.map(article => ({ ...article, cover_url: article.cover_url ?? covers.get(article.slug) ?? null }));
}
