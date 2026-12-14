"use client";

/**
 * État d’installation de l’application (PWA), partagé entre l’invite flottante et les boutons « Installer l’app ».
 * L’app est « installée » quand elle est ouverte depuis l’icône de l’écran d’accueil, quand le navigateur dit
 * qu’elle est installée sur l’appareil, ou quand l’installation vient d’être faite depuis ce navigateur.
 */

export type InstallPlatform = "android" | "ios-safari" | "ios-other" | "in-app" | "desktop" | "other";

export type PwaState = {
  ready: boolean;
  installed: boolean;
  standalone: boolean;
  canPrompt: boolean;
  platform: InstallPlatform;
};

export const INSTALLED_KEY = "aedbvt-app-installed";
export const SNOOZE_KEY = "aedbvt-install-snooze-until";
export const OPEN_GUIDE_EVENT = "aedbvt:install-open";
const STATE_EVENT = "aedbvt:pwa-state";

let state: PwaState = { ready: false, installed: false, standalone: false, canPrompt: false, platform: "other" };

export function getPwaState() { return state; }

export function setPwaState(next: Partial<PwaState>) {
  state = { ...state, ...next };
  window.dispatchEvent(new CustomEvent(STATE_EVENT));
}

export function subscribePwaState(listener: () => void) {
  window.addEventListener(STATE_EVENT, listener);
  return () => window.removeEventListener(STATE_EVENT, listener);
}

export function openInstallGuide() {
  window.dispatchEvent(new CustomEvent(OPEN_GUIDE_EVENT));
}

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches
    || window.matchMedia("(display-mode: fullscreen)").matches
    || window.matchMedia("(display-mode: minimal-ui)").matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export function detectPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Snapchat|TikTok|; wv\)/i.test(ua)) return "in-app";
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua) ? "ios-other" : "ios-safari";
  if (/android/i.test(ua)) return "android";
  if (!/mobile/i.test(ua)) return "desktop";
  return "other";
}

/** Chrome sur Android sait dire si l’app est déjà installée, même quand on l’ouvre dans un onglet. */
export async function installedOnDevice() {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  if (!nav.getInstalledRelatedApps) return false;
  try { return (await nav.getInstalledRelatedApps()).length > 0; } catch { return false; }
}
