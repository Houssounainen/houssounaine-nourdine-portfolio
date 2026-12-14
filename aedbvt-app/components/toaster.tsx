"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { UiIcon } from "@/components/ui-icon";

type Toast = { id: number; message: string; tone: "ok" | "error" | "info" };

export function toast(message: string, tone: Toast["tone"] = "ok") {
  window.dispatchEvent(new CustomEvent("aedbvt:toast", { detail: { message, tone } }));
}

/** Confirmations discrètes en bas de l’écran après une action. */
export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string; tone: Toast["tone"] }>).detail;
      const id = Date.now() + Math.random();
      setToasts(list => [...list.slice(-2), { id, ...detail }]);
      setTimeout(() => setToasts(list => list.filter(item => item.id !== id)), 3200);
    };
    window.addEventListener("aedbvt:toast", onToast);
    return () => window.removeEventListener("aedbvt:toast", onToast);
  }, []);
  return <div className="toaster" role="status" aria-live="polite">
    <Suspense fallback={null}><RedirectMessage/></Suspense>
    {toasts.map(item => <div key={item.id} className={`toast tone-${item.tone}`}><UiIcon name={item.tone === "error" ? "info" : "check"}/>{item.message}</div>)}
  </div>;
}

/** Message transmis par une redirection (?ok=…), aussi après une action sans rechargement de page. */
function RedirectMessage() {
  const params = useSearchParams();
  const pathname = usePathname();
  const ok = params.get("ok");
  useEffect(() => {
    if (!ok) return;
    toast(ok, "ok");
    const next = new URLSearchParams(window.location.search);
    next.delete("ok");
    history.replaceState(history.state, "", window.location.pathname + (next.size ? `?${next}` : "") + window.location.hash);
  }, [ok, pathname]);
  return null;
}
