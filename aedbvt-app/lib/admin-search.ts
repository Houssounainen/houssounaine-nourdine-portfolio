import type { SupabaseClient } from "@supabase/supabase-js";
import { can, navigationForRole, type Capability } from "@/lib/access";
import { normalizeSearch } from "@/lib/navigation";

/**
 * Recherche globale du bureau et de l’administrateur : pages et réglages, puis les registres
 * de l’association. Chaque source n’est interrogée que si le rôle y a accès, et les règles
 * de la base filtrent encore chaque ligne.
 */

export type SearchKind = "Page" | "Réglage" | "Membre" | "Candidature" | "Facture" | "Devis" | "Reçu" | "Dépense"
  | "Article" | "Annonce" | "Publication" | "Livre" | "Événement" | "Action" | "Gouvernance" | "Patrimoine" | "Partenaire";
export type SearchResult = { kind: SearchKind; title: string; meta: string; href: string };

type Shortcut = { title: string; href: string; keywords: string; capability?: Capability; kind?: SearchKind };

/** Réglages et écrans utiles, avec les mots que l’on tape pour les trouver. */
const SHORTCUTS: Shortcut[] = [
  { title: "Paramètres de l’association", href: "/admin/settings#identite", keywords: "parametres reglages configuration nom officiel identite association logo", capability: "admin_manage", kind: "Réglage" },
  { title: "Coordonnées et contacts", href: "/admin/settings#contacts", keywords: "email telephone contact support confidentialite coordonnees", capability: "admin_manage", kind: "Réglage" },
  { title: "Cotisation annuelle par défaut", href: "/admin/settings#application", keywords: "cotisation montant annuel ariary texte accueil administrateur affiche", capability: "admin_manage", kind: "Réglage" },
  { title: "Numéros de paiement mobile", href: "/admin/settings#paiement", keywords: "mvola orange money airtel paiement mobile beneficiaire", capability: "admin_manage", kind: "Réglage" },
  { title: "Notifications par e-mail", href: "/admin/settings#emails", keywords: "email e-mail resend notifications envoi", capability: "admin_manage", kind: "Réglage" },
  { title: "État du système", href: "/admin/system", keywords: "systeme sante configuration push vapid supabase variables", capability: "admin_manage", kind: "Réglage" },
  { title: "Journal d’audit", href: "/admin/audit", keywords: "audit historique journal modifications traces", capability: "audit_view", kind: "Réglage" },
  { title: "Mes notifications et préférences", href: "/notifications", keywords: "notifications preferences alertes push cloche", kind: "Réglage" },
  { title: "Cotisations des membres", href: "/finance/dues", keywords: "cotisations echeances impayes retard dus", capability: "finance_manage" },
  { title: "Paiements mobiles à valider", href: "/finance/mobile", keywords: "paiement mobile mvola orange airtel validation", capability: "finance_manage" },
  { title: "Factures et devis", href: "/documents", keywords: "facture devis document officiel imprimer", capability: "documents_manage" },
  { title: "Importer des membres", href: "/members/import", keywords: "import csv excel membres", capability: "member_import" },
  { title: "Annuaire imprimable des membres", href: "/members/annuaire", keywords: "annuaire liste imprimer membres", capability: "members_manage" },
  { title: "Ajouter un membre", href: "/members", keywords: "ajouter nouveau membre inscrire invitation lien", capability: "members_manage" },
  { title: "Messages privés", href: "/messages", keywords: "messages prives mp conversation" },
  { title: "Ma carte de membre", href: "/me/card", keywords: "carte membre qr" },
];

/** Retire ce qui casserait un filtre PostgREST. */
function term(query: string) {
  return query.replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

const any = (columns: string[], value: string) => columns.map(column => `${column}.ilike.*${value}*`).join(",");
const join = (...parts: unknown[]) => parts.filter(part => part !== null && part !== undefined && part !== "").join(" · ");
const money = (value: unknown) => value === null || value === undefined ? "" : `${Number(value).toLocaleString("fr-FR")} Ar`;
const day = (value: unknown) => value ? new Date(String(value)).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Indian/Antananarivo" }) : "";
const clip = (value: unknown, size = 90) => { const text = String(value || "").replace(/\s+/g, " ").trim(); return text.length > size ? text.slice(0, size - 1) + "…" : text; };

export function searchShortcuts(role: string | null | undefined, query: string): SearchResult[] {
  const needle = normalizeSearch(query);
  if (needle.length < 2) return [];
  const words = needle.split(" ").filter(Boolean);
  const pages: Shortcut[] = navigationForRole(role).map(([href, title]) => ({ title, href, keywords: "", kind: "Page" }));
  const seen = new Set<string>();
  return [...SHORTCUTS.filter(item => !item.capability || can(role, item.capability)), ...pages]
    .filter(item => {
      const haystack = normalizeSearch(`${item.title} ${item.keywords} ${item.href.replace(/[/#-]/g, " ")}`);
      return words.every(word => haystack.includes(word));
    })
    .filter(item => !seen.has(item.href) && seen.add(item.href))
    .slice(0, 8)
    .map(item => ({ kind: item.kind || "Page", title: item.title, meta: item.kind === "Réglage" ? "Réglage" : "Page de l’application", href: item.href }));
}

export async function searchEverything(supabase: SupabaseClient, role: string | null | undefined, query: string, perSource = 6): Promise<SearchResult[]> {
  const value = term(query);
  if (value.length < 2) return [];
  const results: SearchResult[] = searchShortcuts(role, query);
  const jobs: PromiseLike<void>[] = [];
  const run = (enabled: boolean, job: () => PromiseLike<void>) => { if (enabled) jobs.push(job()); };
  const limit = perSource;

  run(can(role, "members_manage"), () => supabase.from("members").select("id,full_name,member_number,village,email,phone,status")
    .or(any(["full_name", "member_number", "village", "email", "phone", "program"], value)).order("full_name").limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Membre", title: row.full_name, meta: join(row.member_number, row.village, row.phone), href: `/members/${row.id}` }); }));

  run(can(role, "members_manage"), () => supabase.from("membership_applications").select("id,reference,full_name,email,status,village")
    .or(any(["reference", "full_name", "email", "village"], value)).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Candidature", title: row.full_name, meta: join(row.reference, row.status, row.village), href: "/applications" }); }));

  run(can(role, "documents_manage"), () => supabase.from("invoices").select("id,number,recipient_name,subject,total,status,issued_at")
    .or(any(["number", "recipient_name", "subject", "recipient_email"], value)).order("issued_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Facture", title: join(row.number, row.recipient_name) || "Facture", meta: join(money(row.total), row.status, day(row.issued_at)), href: `/documents/invoices/${row.id}` }); }));

  run(can(role, "documents_manage"), () => supabase.from("quotes").select("id,number,recipient_name,subject,total,status,issued_at")
    .or(any(["number", "recipient_name", "subject", "recipient_email"], value)).order("issued_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Devis", title: join(row.number, row.recipient_name) || "Devis", meta: join(money(row.total), row.status, day(row.issued_at)), href: `/documents/quotes/${row.id}` }); }));

  run(can(role, "finance_manage"), () => supabase.from("payments").select("id,receipt_number,external_reference,amount,method,paid_at,status")
    .or(any(["receipt_number", "external_reference", "notes", "method"], value)).order("paid_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Reçu", title: row.receipt_number || row.external_reference || "Paiement", meta: join(money(row.amount), row.method, day(row.paid_at)), href: `/receipts/${row.id}` }); }));

  run(can(role, "finance_manage"), () => supabase.from("expenses").select("id,label,reference,amount,spent_at")
    .or(any(["label", "reference", "notes"], value)).order("spent_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Dépense", title: row.label, meta: join(money(row.amount), row.reference, day(row.spent_at)), href: "/finance" }); }));

  const contentManager = can(role, "content_manage");
  run(true, () => supabase.from("articles").select("id,title,excerpt,slug,status,published_at")
    .or(any(["title", "excerpt", "slug", "category"], value)).order("published_at", { ascending: false, nullsFirst: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) {
      const published = row.status === "published";
      if (!published && !contentManager) continue;
      results.push({ kind: "Article", title: row.title, meta: published ? join("Publié", day(row.published_at)) : row.status === "scheduled" ? "Programmé" : "Brouillon", href: published ? `/news/${row.slug}` : "/content" });
    } }));

  run(true, () => supabase.from("announcements").select("id,title,message,published_at")
    .or(any(["title", "message"], value)).order("published_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Annonce", title: row.title, meta: join(clip(row.message, 70), day(row.published_at)), href: "/announcements" }); }));

  run(true, () => supabase.from("community_posts").select("id,author_name,body,created_at").is("deleted_at", null)
    .or(any(["body", "author_name"], value)).order("created_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Publication", title: clip(row.body, 80) || "Photo", meta: join(row.author_name, day(row.created_at)), href: `/community#post-${row.id}` }); }));

  run(true, () => supabase.from("library_items").select("id,title,author_name,category,created_at").is("deleted_at", null)
    .or(any(["title", "description", "author_name", "category"], value)).order("created_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Livre", title: row.title, meta: join(row.category, row.author_name), href: "/library" }); }));

  run(true, () => supabase.from("events").select("id,title,location,starts_at")
    .or(any(["title", "description", "location"], value)).order("starts_at", { ascending: false }).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Événement", title: row.title, meta: join(day(row.starts_at), row.location), href: "/agenda" }); }));

  run(can(role, "operations_manage"), () => supabase.from("operational_tasks").select("id,title,status,priority")
    .or(any(["title", "description"], value)).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Action", title: row.title, meta: join(row.priority, row.status), href: `/operations/tasks/${row.id}` }); }));

  run(true, () => supabase.from("governance_documents").select("id,title,category,version")
    .or(any(["title", "category"], value)).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Gouvernance", title: row.title, meta: join(row.category, row.version ? "v" + row.version : ""), href: `/governance/documents/${row.id}` }); }));

  run(can(role, "assets_view"), () => supabase.from("assets").select("id,asset_number,name,location,status")
    .or(any(["name", "asset_number", "description", "serial_number", "location"], value)).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Patrimoine", title: row.name, meta: join(row.asset_number, row.status, row.location), href: `/assets/${row.id}` }); }));

  run(can(role, "partners_manage"), () => supabase.from("partners").select("id,name,partner_type,status")
    .or(any(["name", "partner_type", "contact_name", "email"], value)).limit(limit)
    .then(({ data }) => { for (const row of data || []) results.push({ kind: "Partenaire", title: row.name, meta: join(row.partner_type, row.status), href: `/partners/${row.id}` }); }));

  // Une source en panne ne doit pas vider toute la recherche.
  await Promise.allSettled(jobs);
  return results;
}
