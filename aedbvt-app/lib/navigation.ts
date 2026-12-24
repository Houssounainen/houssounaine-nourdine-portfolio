export type NavLink = [string, string];

const groups = [
  { label: "Mon quotidien", paths: ["/dashboard", "/me", "/pay", "/notifications", "/agenda"] },
  { label: "Vie associative", paths: ["/community", "/polls", "/entraide", "/messages", "/chat", "/people", "/news", "/announcements", "/market", "/library", "/games", "/organization", "/bilan", "/governance", "/cases"] },
  { label: "Gestion & pilotage", paths: ["/operations", "/members", "/applications", "/requests", "/administration", "/finance", "/analytics", "/assets", "/partners"] },
  { label: "Outils", paths: ["/search", "/documents", "/communication", "/content", "/exports", "/admin"] },
];

export function groupNavigation(links: NavLink[]) {
  return groups.map(group => ({ label: group.label, links: group.paths.flatMap(path => links.filter(([href]) => href === path)) })).filter(group => group.links.length > 0);
}

export function isActiveLink(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}

export function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").trim();
}

/** Couleur de la pastille d’icône de chaque rubrique (navigation façon application mobile). */
const ROUTE_COLORS: Record<string, string> = {
  dashboard: "var(--accent)", me: "var(--violet)", pay: "var(--ok)", notifications: "var(--coral)", agenda: "var(--orange)",
  community: "var(--pink)", polls: "var(--violet)", entraide: "var(--pink)", messages: "var(--ok)", chat: "var(--sky)", news: "var(--accent)", announcements: "var(--orange)", market: "var(--teal)",
  library: "var(--violet)", games: "var(--pink)", organization: "var(--sky)", governance: "var(--text-2)", cases: "var(--coral)",
  people: "var(--accent)", search: "var(--text-2)", operations: "var(--violet)", members: "var(--accent)", applications: "var(--ok)",
  requests: "var(--orange)", administration: "var(--sky)", documents: "var(--text-2)", finance: "var(--ok)", bilan: "var(--ok)", analytics: "var(--violet)",
  communication: "var(--coral)", content: "var(--pink)", exports: "var(--text-2)", assets: "var(--orange)", partners: "var(--pink)", admin: "var(--text-2)",
};

export function routeColor(href: string) {
  return ROUTE_COLORS[href.split("/")[1]] || "var(--accent)";
}
