"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { SideNavigation, type ShellAccount } from "@/components/side-navigation";
import { Avatar } from "@/components/avatar";
import { UiIcon, type IconName } from "@/components/ui-icon";
import type { NavLink } from "@/lib/navigation";
import { spaceOf, type SpaceId } from "@/lib/spaces";

export function MobileNavigation({ links, account, unreadCount = 0, unreadMessages = 0 }: { links: NavLink[]; account: ShellAccount; unreadCount?: number; unreadMessages?: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => { element.close(); document.body.style.overflow = previousOverflow; };
  }, [open]);

  const space = spaceOf(pathname);
  // « Accueil » ne s’allume que sur le tableau de bord : les autres pages sans espace s’ouvrent depuis le menu.
  const isOpen = (id: SpaceId) => id === "accueil" ? pathname === "/dashboard" : space === id;
  const tab = (id: SpaceId, href: string, label: string, icon: IconName, badge = 0) => <Link className={isOpen(id) ? "active" : ""} aria-current={isOpen(id) ? "page" : undefined} href={href}>
    <span className="mobile-nav-icon"><UiIcon name={icon}/>{badge > 0 && <i aria-label={`${badge} non lus`}>{badge > 9 ? "9+" : badge}</i>}</span><small>{label}</small>
  </Link>;

  return <>
    <nav className="mobile-bottom-nav" aria-label="Navigation mobile">
      {tab("accueil", "/dashboard", "Accueil", "home")}
      {tab("social", "/community", "Social", "users")}
      {tab("messages", "/messages", "Messages", "chat", unreadMessages)}
      {tab("finances", "/pay", "Finances", "wallet")}
      <button type="button" className={open || space === "gestion" ? "active" : ""} onClick={() => setOpen(true)} aria-expanded={open} aria-controls="mobile-menu" aria-haspopup="dialog">
        <span className="mobile-nav-icon"><Avatar name={account.name} url={account.avatarUrl} size={26}/></span><small>Menu</small>
      </button>
    </nav>
    <dialog ref={dialog} id="mobile-menu" className="workspace-menu-dialog" aria-labelledby="mobile-menu-title" onCancel={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="workspace-menu-body">
        <div className="workspace-menu-head">
          <Link href={account.id ? `/people/${account.id}` : "/me"} className="workspace-menu-profile" onClick={() => setOpen(false)}>
            <Avatar name={account.name} url={account.avatarUrl} size={48} ring/>
            <div><h2 id="mobile-menu-title">{account.name}</h2><p>{account.role} · Voir mon profil</p></div>
          </Link>
          <button type="button" className="icon-button" autoFocus aria-label="Fermer le menu" onClick={() => setOpen(false)}><UiIcon name="close"/></button>
        </div>
        <SideNavigation links={links} unreadCount={unreadCount} onNavigate={() => setOpen(false)}/>
        <div className="mobile-menu-signout"><SignOutButton/></div>
      </div>
    </dialog>
  </>;
}
