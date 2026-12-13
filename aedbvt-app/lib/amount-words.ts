const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
const TENS = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante"];

function belowHundred(n: number): string {
  if (n <= 16) return UNITS[n];
  if (n < 20) return "dix-" + UNITS[n - 10];
  if (n < 70) {
    const ten = Math.floor(n / 10), unit = n % 10;
    if (unit === 0) return TENS[ten];
    if (unit === 1) return TENS[ten] + " et un";
    return TENS[ten] + "-" + UNITS[unit];
  }
  if (n < 80) return n === 71 ? "soixante et onze" : "soixante-" + belowHundred(n - 60);
  if (n === 80) return "quatre-vingts";
  return "quatre-vingt-" + belowHundred(n - 80);
}

function belowThousand(n: number): string {
  const hundred = Math.floor(n / 100), rest = n % 100;
  if (!hundred) return belowHundred(rest);
  const head = hundred === 1 ? "cent" : UNITS[hundred] + " cent" + (rest === 0 ? "s" : "");
  return rest ? head + " " + belowHundred(rest) : head;
}

/** Montant entier écrit en toutes lettres, en français (ex. 30 000 → « trente mille »). */
export function numberToFrenchWords(value: number): string {
  let n = Math.round(Math.abs(value));
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const scales: [number, string, string][] = [[1_000_000_000, "milliard", "milliards"], [1_000_000, "million", "millions"]];
  for (const [size, one, many] of scales) {
    const count = Math.floor(n / size);
    if (count) { parts.push(count === 1 ? "un " + one : numberToFrenchWords(count) + " " + many); n %= size; }
  }
  const thousands = Math.floor(n / 1000);
  if (thousands) {
    // « mille » est invariable ; « quatre-vingts » et « cents » perdent leur s devant mille.
    parts.push(thousands === 1 ? "mille" : belowThousand(thousands).replace(/(vingt|cent)s$/, "$1") + " mille");
    n %= 1000;
  }
  if (n) parts.push(belowThousand(n));
  return parts.join(" ");
}

/** « trente mille ariary » — pour la mention « Arrêté(e) à la somme de… ». */
export function ariaryInWords(value: number): string {
  const words = numberToFrenchWords(value);
  return words.charAt(0).toUpperCase() + words.slice(1) + " ariary";
}
