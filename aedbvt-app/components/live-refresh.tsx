"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Rend l’application « vivante » : quand l’administration publie ou modifie une réunion,
 * un événement, une annonce, un article, un document… la page ouverte se met à jour seule
 * chez chaque membre, sans recharger. La base ne transmet que ce que le membre a le droit de voir.
 * On n’interrompt jamais une saisie : la mise à jour attend que le champ soit quitté.
 */
const LIVE_TABLES = [
  "events", "meetings", "announcements", "articles", "community_posts", "community_post_comments",
  "library_items", "market_listings", "governance_documents", "organization_positions", "operational_tasks",
  "assemblies", "elections", "motions", "membership_dues_cycles", "member_dues", "payments", "internal_notifications",
] as const;

export function LiveRefresh({ userId }: { userId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);
  const firstEventAt = useRef(0);

  useEffect(() => {
    const busy = () => {
      const active = document.activeElement;
      return !!document.querySelector("dialog[open]") || (active instanceof HTMLElement && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)));
    };
    const flush = () => {
      if (document.visibilityState !== "visible" || busy()) { pending.current = true; return; }
      pending.current = false;
      firstEventAt.current = 0;
      router.refresh();
    };
    const schedule = () => {
      // Une rafale de changements (ouverture d’un exercice de cotisations, import de membres…)
      // ne doit pas recharger la page en boucle : on regroupe, avec une attente maximale,
      // et un petit délai au hasard pour que tous les membres ne rechargent pas à la même seconde.
      const lite = !!document.documentElement.dataset.lite;
      const now = Date.now();
      if (!firstEventAt.current) firstEventAt.current = now;
      const quiet = lite ? 20_000 : 1_500;
      const maxWait = lite ? 60_000 : 8_000;
      const jitter = Math.floor(Math.random() * (lite ? 5_000 : 1_500));
      const delay = Math.max(0, Math.min(quiet + jitter, firstEventAt.current + maxWait - now));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    };
    const resume = () => { if (pending.current) schedule(); };

    const client = createClient();
    let channel = client.channel(`aedbvt-live:${userId}`);
    for (const table of LIVE_TABLES) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, schedule);
    channel.subscribe();

    // Retour sur l’application après un moment ailleurs : on rattrape ce qui a changé.
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (pending.current || Date.now() - hiddenAt > 30_000) schedule();
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("focusout", resume);
    window.addEventListener("online", schedule);
    const closeWatcher = new MutationObserver(resume);
    closeWatcher.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });

    return () => {
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("focusout", resume);
      window.removeEventListener("online", schedule);
      closeWatcher.disconnect();
      void client.removeChannel(channel);
    };
  }, [router, userId]);

  return null;
}
