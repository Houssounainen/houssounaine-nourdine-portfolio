/**
 * Lien WhatsApp « cliquer pour discuter » (wa.me) avec un message déjà écrit.
 * L’administrateur l’envoie lui-même depuis son téléphone : rien ne part automatiquement.
 */
export function whatsappNumber(phone: string | null | undefined) {
  let digits = String(phone || "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^0\d{9}$/.test(digits)) digits = "261" + digits.slice(1); // 034 12 345 67 → 261 34 12 345 67
  digits = digits.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(phone: string | null | undefined, message: string) {
  const number = whatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}

export function memberWhatsappMessage(fullName: string, appUrl: string) {
  const first = fullName.split(/\s+/)[0] || "";
  return `Bonjour ${first}, c’est l’AEDBVT. Retrouvez les annonces, les actualités et vos messages dans l’application de l’association : ${appUrl}`;
}
