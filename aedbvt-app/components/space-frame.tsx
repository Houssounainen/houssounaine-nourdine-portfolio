"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { NavLink } from "@/lib/navigation";
import { activeTab, spaceOf, spaceTabs } from "@/lib/spaces";

/** Zone de contenu : annonce l’espace ouvert (réseau social, messagerie, finances, gestion) et ses onglets. */
export function SpaceFrame({ links, children }: { links: NavLink[]; children: ReactNode }) {
  const pathname = usePathname();
  const space = spaceOf(pathname);
  const tabs = space === "messages" ? [] : spaceTabs(space, links);
  const current = activeTab(pathname, tabs);
  return <main id="contenu" className="app-main" data-space={space}>
    {tabs.length > 1 && <nav className="space-tabs" aria-label="Rubriques de cet espace">
      {tabs.map(([href, label]) => <Link key={href} href={href} className={href === current ? "is-active" : undefined} aria-current={href === current ? "page" : undefined}>{label}</Link>)}
    </nav>}
    {children}
  </main>;
}
