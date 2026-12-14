/** Réglages du mode économie de données et des pages hors connexion (stockés sur le téléphone). */
export const LITE_KEY = "aedbvt-lite"; // "1" activé, "0" désactivé, absent = automatique
export const OFFLINE_KEY = "aedbvt-offline-pages"; // "1" : garder quelques pages membres hors connexion
export const PAGES_CACHE = "aedbvt-pages-v1";
export const OFFLINE_FLAG_URL = "/__aedbvt-offline-pages";

/** Script exécuté avant l’affichage : évite le clignotement des images en mode économie. */
export const LITE_BOOT_SCRIPT = `(function(){try{var v=localStorage.getItem("${LITE_KEY}");var c=navigator.connection;var auto=!!(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||"")));if(v==="1"||(v===null&&auto))document.documentElement.dataset.lite="1";}catch(e){}})();`;

export async function setOfflinePages(enabled: boolean) {
  try {
    localStorage.setItem(OFFLINE_KEY, enabled ? "1" : "0");
    const cache = await caches.open(PAGES_CACHE);
    if (enabled) await cache.put(OFFLINE_FLAG_URL, new Response("1"));
    else await caches.delete(PAGES_CACHE);
  } catch { /* stockage indisponible */ }
}

export const OWNER_KEY = "aedbvt-offline-owner";

export async function clearOfflinePages() {
  try { await caches.delete(PAGES_CACHE); localStorage.removeItem(OFFLINE_KEY); localStorage.removeItem(OWNER_KEY); } catch { /* rien */ }
}

/** Téléphone partagé : les pages gardées par un autre compte sont effacées dès qu’un nouveau compte se connecte. */
export async function claimOfflinePages(userId: string) {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner && owner !== userId) await clearOfflinePages();
    localStorage.setItem(OWNER_KEY, userId);
  } catch { /* stockage indisponible */ }
}
