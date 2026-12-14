import { can, normalizeRole, type AppRole, type Capability } from "@/lib/access";
import type { IconName } from "@/components/ui-icon";

/** Ce que chaque rôle fait dans l’association, en mots simples. */
export const ROLE_MISSIONS: Record<AppRole, { title: string; mission: string; posts: string[] }> = {
  admin: { title: "Administrateur", mission: "Tous les accès : paramètres, rôles, journal, corbeille. À réserver au Président ou à une personne de confiance.", posts: ["president"] },
  bureau: { title: "Bureau", mission: "Pilote l’association : actions du Bureau, gouvernance, membres, documents, signalements et modération.", posts: ["vice-president", "communication", "vie-etudiante", "solidarite", "controle"] },
  tresorier: { title: "Trésorier · caissier", mission: "Encaisse et suit l’argent : cotisations, paiements, reçus, factures, dépenses, patrimoine et rapport financier d’AG.", posts: ["tresorerie"] },
  secretaire: { title: "Secrétaire", mission: "Tient le secrétariat : registre des membres, candidatures, courriers, documents officiels, contenus et communication.", posts: ["secretariat"] },
  membre: { title: "Membre", mission: "Son espace personnel : carte, cotisations, paiements, messages, agenda et vie de l’association.", posts: [] },
};

export type RoleTool = { href: string; label: string; desc: string; icon: IconName; capability: Capability | null };

/** Outils de travail, du plus spécifique au plus général. Chaque rôle voit ceux que ses accès permettent. */
export const ROLE_TOOLS: RoleTool[] = [
  { href: "/finance", label: "Finances", desc: "Caisse, dépenses, budget", icon: "wallet", capability: "finance_manage" },
  { href: "/finance/dues", label: "Cotisations", desc: "Qui a payé, qui doit", icon: "receipt", capability: "finance_manage" },
  { href: "/finance/mobile", label: "Paiements mobiles", desc: "Valider les paiements reçus", icon: "phone", capability: "finance_manage" },
  { href: "/finance/rapport-ag", label: "Rapport financier d’AG", desc: "Bilan prêt à présenter", icon: "chart", capability: "finance_manage" },
  { href: "/administration", label: "Secrétariat", desc: "Courriers, registre, attestations", icon: "mail", capability: "administration_manage" },
  { href: "/members", label: "Membres", desc: "Fiches, invitations, statuts", icon: "users", capability: "members_manage" },
  { href: "/applications", label: "Candidatures", desc: "Nouvelles adhésions à traiter", icon: "user", capability: "members_manage" },
  { href: "/documents", label: "Documents", desc: "Factures, devis, reçus A4", icon: "document", capability: "documents_manage" },
  { href: "/requests", label: "Demandes", desc: "Demandes des membres", icon: "list", capability: "requests_manage" },
  { href: "/operations", label: "Pilotage", desc: "Actions et suivi du Bureau", icon: "shield", capability: "operations_manage" },
  { href: "/governance", label: "Gouvernance", desc: "AG, décisions, textes", icon: "book", capability: "governance_manage" },
  { href: "/content", label: "Contenu", desc: "Articles et actualités", icon: "pencil", capability: "content_manage" },
  { href: "/communication", label: "Communication", desc: "Diffusions aux membres", icon: "send", capability: "communication_manage" },
  { href: "/assets", label: "Patrimoine", desc: "Matériel et stock", icon: "grid", capability: "assets_view" },
  { href: "/partners", label: "Partenaires", desc: "Soutiens et engagements", icon: "heart", capability: "partners_manage" },
  { href: "/cases", label: "Signalements", desc: "Dossiers confidentiels", icon: "eye", capability: "case_manage" },
  { href: "/analytics", label: "Statistiques", desc: "Chiffres de l’association", icon: "chart", capability: "analytics_view" },
  { href: "/exports", label: "Exports", desc: "Tableurs et listes", icon: "download", capability: "exports_manage" },
  { href: "/admin/roles", label: "Rôles et accès", desc: "Attribuer, passation, corbeille", icon: "lock", capability: "admin_manage" },
  { href: "/admin/audit", label: "Journal d’audit", desc: "Qui a fait quoi", icon: "clock", capability: "audit_view" },
];

/** Les outils qu’un rôle utilise vraiment (les plus spécifiques d’abord). */
export function toolsForRole(role: string | null | undefined): RoleTool[] {
  const r = normalizeRole(role);
  return ROLE_TOOLS.filter(tool => !tool.capability || can(r, tool.capability));
}

/** Rôle conseillé pour un poste de l’organigramme. */
export function roleForPost(slug: string): AppRole | null {
  const entry = (Object.entries(ROLE_MISSIONS) as [AppRole, { posts: string[] }][]).find(([, info]) => info.posts.includes(slug));
  return entry ? entry[0] : null;
}

/** Rôles de travail, dans l’ordre d’affichage. */
export const WORK_ROLES: AppRole[] = ["admin", "bureau", "tresorier", "secretaire"];
