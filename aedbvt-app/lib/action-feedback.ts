import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeInternalPath } from "@/lib/safe-path";

/**
 * Retour visible après une action de formulaire.
 * Avant, une action refusée ou ratée ne disait rien : le panneau affichait « Enregistré »
 * alors que rien n’était enregistré. On renvoie maintenant sur la page d’où vient l’envoi,
 * avec ?echec=… (message rouge) ou ?ok=… (message vert), lus par le Toaster.
 */
async function pageOfOrigin(fallback: string) {
  const list = await headers();
  const referer = list.get("referer");
  const host = list.get("x-forwarded-host") || list.get("host");
  if (referer && host) {
    try {
      const url = new URL(referer);
      if (url.host === host) return safeInternalPath(url.pathname + url.search, fallback);
    } catch { /* adresse illisible : page par défaut */ }
  }
  return fallback;
}

async function back(param: "ok" | "echec", message: string, fallback: string): Promise<never> {
  const url = new URL(await pageOfOrigin(fallback), "https://interne.invalid");
  url.searchParams.delete("ok");
  url.searchParams.delete("echec");
  url.searchParams.set(param, message.slice(0, 180));
  redirect(url.pathname + url.search);
}

/** Échec : message d’erreur sur la page d’origine. Ne revient jamais. */
export function failBack(message: string, fallback = "/dashboard"): Promise<never> {
  return back("echec", message, fallback);
}

/** Réussite annoncée explicitement (rarement utile : le panneau annonce déjà « Enregistré »). */
export function okBack(message: string, fallback = "/dashboard"): Promise<never> {
  return back("ok", message, fallback);
}

/** Messages courants, pour parler pareil partout. */
export const FEEDBACK = {
  denied: "Vous n’avez pas les droits pour cette action.",
  signedOut: "Votre session a expiré. Reconnectez-vous puis recommencez.",
  missing: "Il manque une information obligatoire, ou une valeur n’est pas valable.",
  failed: "L’enregistrement n’a pas abouti. Réessayez dans un instant.",
} as const;

type DbError = { code?: string; message?: string } | null | undefined;

/** Traduit une erreur de la base en phrase claire, sans jamais montrer de détail technique. */
export function explainDbError(error: DbError) {
  const code = error?.code || "";
  const message = (error?.message || "").trim();
  // Messages écrits en français par nos fonctions de la base (raise exception) : on les montre tels quels.
  if (code === "P0001" && message && message.length <= 180 && !/[{}<>]/.test(message)) return message;
  if (code === "42501" || /row-level security|permission denied/i.test(message)) return FEEDBACK.denied;
  if (code === "23505") return "Cet élément existe déjà.";
  if (code === "23503") return "Un élément lié est introuvable ou encore utilisé ailleurs.";
  if (code === "23514" || code === "22P02" || code === "22007" || code === "22008") return "Une valeur saisie n’est pas acceptée. Vérifiez le formulaire.";
  if (code === "23502") return FEEDBACK.missing;
  return FEEDBACK.failed;
}

/**
 * Exécute une écriture dans la base et, en cas d’échec, revient sur la page avec un message rouge.
 * S’utilise à la place de « await supabase.from(…).insert(…) » dont l’erreur était ignorée.
 */
export async function must<T extends { error: DbError }>(query: PromiseLike<T>): Promise<T> {
  const result = await query;
  if (result.error) {
    console.error("[action] écriture refusée", result.error.code, result.error.message);
    await failBack(explainDbError(result.error));
  }
  return result;
}
