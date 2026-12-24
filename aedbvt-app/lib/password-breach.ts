import "server-only";
import { createHash } from "node:crypto";

/**
 * Vérifie si un mot de passe figure dans les fuites connues (service Pwned Passwords de HaveIBeenPwned).
 *
 * Le mot de passe ne quitte jamais le serveur : on calcule son empreinte SHA-1 et on n’envoie
 * que ses 5 premiers caractères (k-anonymat). Le service renvoie la liste des empreintes qui
 * commencent ainsi, et la comparaison se fait ici.
 *
 * Si le service ne répond pas à temps, on laisse passer le mot de passe (« false ») :
 * une panne extérieure ne doit pas empêcher un membre de s’inscrire ou de changer son mot de passe.
 */
export async function isPasswordBreached(password: string, timeoutMs = 2500): Promise<boolean> {
  if (!password) return false;
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "aedbvt-app" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return false;
    const body = await response.text();
    return matchesSuffix(body, suffix);
  } catch {
    return false;
  }
}

/** Cherche le suffixe dans la réponse « SUFFIXE:NOMBRE » ; les lignes de remplissage ont un nombre à 0. */
export function matchesSuffix(body: string, suffix: string): boolean {
  for (const line of body.split(/\r?\n/)) {
    const [candidate, count] = line.trim().split(":");
    if (candidate?.toUpperCase() === suffix && Number(count) > 0) return true;
  }
  return false;
}

export const BREACHED_PASSWORD_MESSAGE =
  "Ce mot de passe apparaît dans des fuites de données connues. Choisissez-en un autre, que vous n’utilisez nulle part ailleurs.";
