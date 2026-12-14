"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Formulaires qui gèrent déjà leur propre envoi (messagerie instantanée). */
const SKIP = ".chat-composer, .dm-composer, [data-no-guard]";
const busy = new Set<HTMLButtonElement | HTMLInputElement>();

function release(button: HTMLButtonElement | HTMLInputElement) {
  button.disabled = false;
  button.removeAttribute("aria-busy");
  button.classList.remove("is-busy");
  busy.delete(button);
}

function releaseAll() { [...busy].forEach(release); }

/**
 * Réseau lent : un deuxième appui sur « Enregistrer », « Payer » ou « Voter » ne doit pas envoyer deux fois.
 * Le bouton appuyé reste inactif jusqu’à la réponse (changement de page, formulaire vidé) ou 10 secondes au plus.
 */
function Guard() {
  const pathname = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    const onSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if ((form.getAttribute("method") || "").toLowerCase() === "get" || form.target === "_blank" || form.matches(SKIP)) return;
      const button = (event as SubmitEvent).submitter;
      if (!(button instanceof HTMLButtonElement || button instanceof HTMLInputElement) || button.disabled) return;
      // Après coup : le formulaire a déjà lu le bouton (nom et valeur) avant qu’on le désactive.
      setTimeout(() => {
        if (!button.isConnected) return;
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.classList.add("is-busy");
        busy.add(button);
        const done = () => release(button);
        form.addEventListener("reset", done, { once: true });
        setTimeout(done, 10_000);
      }, 0);
    };
    document.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", releaseAll);
    return () => { document.removeEventListener("submit", onSubmit); window.removeEventListener("pageshow", releaseAll); };
  }, []);
  useEffect(() => { releaseAll(); }, [pathname, params]);
  return null;
}

export function FormGuard() {
  return <Suspense fallback={null}><Guard/></Suspense>;
}
