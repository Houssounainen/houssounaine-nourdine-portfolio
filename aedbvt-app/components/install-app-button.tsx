"use client";

import { useEffect, useState } from "react";
import { UiIcon } from "@/components/ui-icon";
import { getPwaState, openInstallGuide, subscribePwaState } from "@/lib/pwa-install";

/** Bouton « Installer l’app » : caché quand l’app est déjà installée sur cet appareil. */
export function InstallAppButton({ className = "button secondary", label = "Installer l’app" }: { className?: string; label?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const update = () => { const state = getPwaState(); setShow(state.ready && !state.installed); };
    update();
    return subscribePwaState(update);
  }, []);
  if (!show) return null;
  return <button type="button" className={className} onClick={openInstallGuide}><UiIcon name="download"/>{label}</button>;
}
