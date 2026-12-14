import type { IconName } from "@/components/ui-icon";

/** Catégories du fil de la Communauté (partagées serveur / client). */
export const POST_CATEGORIES: Record<string, string> = { social: "Social", fete: "Fête", partage: "Partage", photo: "Photos", annonce: "Annonce" };

/** Couleur et pictogramme de chaque catégorie du fil (pastilles, filtres, composer). */
export const POST_CATEGORY_STYLE: Record<string, { color: string; icon: IconName }> = {
  social: { color: "var(--accent)", icon: "users" },
  fete: { color: "var(--pink)", icon: "sparkle" },
  partage: { color: "var(--teal)", icon: "book" },
  photo: { color: "var(--orange)", icon: "image" },
  annonce: { color: "var(--coral)", icon: "bell" },
};

/** Couleur des badges de rôle (annuaire, profils). */
export const ROLE_COLORS: Record<string, string> = { admin: "var(--violet)", bureau: "var(--accent)", tresorier: "var(--teal)", secretaire: "var(--sky)", membre: "var(--muted)" };
