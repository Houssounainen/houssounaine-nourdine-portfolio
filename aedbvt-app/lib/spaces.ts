import { isActiveLink, type NavLink } from "@/lib/navigation";

/**
 * L’appli réunit quatre applications : un réseau social, une messagerie, un portefeuille et un outil de
 * gestion. Chaque « espace » a sa barre d’onglets et son style (attribut data-space, voir app/spaces.css).
 */
export type SpaceId = "accueil" | "social" | "messages" | "finances" | "gestion";

const SPACES: { id: SpaceId; links: NavLink[] }[] = [
  { id: "social", links: [["/community", "Fil"], ["/people", "Membres"], ["/market", "Marché"], ["/library", "Bibliothèque"], ["/games", "Jeux"], ["/polls", "Sondages"], ["/entraide", "Entraide"]] },
  { id: "messages", links: [["/messages", "Messages"], ["/chat", "Salon général"]] },
  { id: "finances", links: [["/pay", "Payer"], ["/bilan", "Bilan"], ["/finance", "Caisse"], ["/finance/dues", "Cotisations"], ["/finance/mobile", "Mobile money"], ["/finance/rapport-ag", "Rapport d’AG"]] },
  { id: "gestion", links: [["/operations", "Pilotage"], ["/members", "Membres"], ["/applications", "Candidatures"], ["/requests", "Demandes"], ["/administration", "Secrétariat"], ["/documents", "Documents"], ["/analytics", "Statistiques"], ["/assets", "Patrimoine"], ["/partners", "Partenaires"], ["/communication", "Communication"], ["/content", "Contenu"], ["/exports", "Exports"], ["/admin", "Paramètres"]] },
];

export function spaceOf(pathname: string): SpaceId {
  return SPACES.find(space => space.links.some(([href]) => isActiveLink(pathname, href)))?.id || "accueil";
}

/** Onglets de l’espace, limités aux rubriques ouvertes au rôle du membre. */
export function spaceTabs(space: SpaceId, allowed: NavLink[]): NavLink[] {
  const roots = new Set(allowed.map(([href]) => href));
  return (SPACES.find(item => item.id === space)?.links || []).filter(([href]) => roots.has(`/${href.split("/")[1]}`));
}

/** L’onglet ouvert est le lien le plus précis : /finance/dues avant /finance. */
export function activeTab(pathname: string, tabs: NavLink[]) {
  return [...tabs].sort((a, b) => b[0].length - a[0].length).find(([href]) => isActiveLink(pathname, href))?.[0];
}
