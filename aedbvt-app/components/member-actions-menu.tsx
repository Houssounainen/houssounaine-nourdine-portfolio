"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { UiIcon } from "@/components/ui-icon";
import { ConfirmButton } from "@/components/confirm-button";

export const MEMBER_STATUS_LABELS: Record<string, string> = { active: "Actif", pending: "En attente", inactive: "Inactif" };

export type MemberMenuActions = {
  statusAction: (formData: FormData) => Promise<void>;
  accessAction?: (formData: FormData) => Promise<void>;
  deleteAction?: (formData: FormData) => Promise<void>;
  inviteAction?: (formData: FormData) => Promise<void>;
  linkAction?: (memberId: string) => Promise<{ link?: string; error?: string }>;
};

/**
 * Menu « Actions » d’un membre : fiche, statut, compte, invitation, suppression.
 * Les actions réservées à l’administrateur ne sont passées que pour lui.
 */
export function MemberActionsMenu({
  member,
  accountActive,
  returnTo,
  actions,
  showEdit = true,
}: {
  member: { id: string; full_name: string; status: string; email?: string | null; profile_id?: string | null; account_activated_at?: string | null };
  accountActive?: boolean | null;
  returnTo: "/members" | "record";
  actions: MemberMenuActions;
  showEdit?: boolean;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [place, setPlace] = useState<CSSProperties>({});
  const [sheet, setSheet] = useState(false);
  const ref = useRef<HTMLDetailsElement>(null);

  // Sur téléphone, le menu s’ouvre en panneau en bas de l’écran. Sur ordinateur, il est placé par rapport
  // à l’écran pour ne pas être coupé par le tableau qui défile.
  function onToggle() {
    const details = ref.current;
    if (!details?.open) return;
    const small = window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
    setSheet(small);
    if (small) { setPlace({}); return; }
    const rect = details.querySelector("summary")!.getBoundingClientRect();
    const right = Math.min(Math.max(8, window.innerWidth - rect.right), Math.max(8, window.innerWidth - 268));
    const below = window.innerHeight - rect.bottom;
    setPlace(below > 380 || below > rect.top
      ? { position: "fixed", top: rect.bottom + 6, right, maxHeight: below - 16 }
      : { position: "fixed", bottom: window.innerHeight - rect.top + 6, right, maxHeight: rect.top - 16 });
  }

  function closeMenu() { if (ref.current) ref.current.open = false; }

  useEffect(() => {
    let width = window.innerWidth;
    function onPointer(event: Event) {
      const details = ref.current;
      if (!details?.open) return;
      const target = event.target as Node;
      // Un appui sur le fond assombri (le panneau lui-même) ou hors du menu le ferme.
      if (target === details || !details.contains(target)) details.open = false;
    }
    function onScroll(event: Event) {
      const details = ref.current;
      if (!details?.open || details.classList.contains("is-sheet")) return;
      // Faire défiler le menu lui-même ne doit pas le fermer.
      if (event.target instanceof Node && details.contains(event.target)) return;
      details.open = false;
    }
    function onResize() {
      // Sur téléphone, la barre d’adresse change la hauteur de l’écran : seul un changement de largeur ferme le menu.
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      closeMenu();
    }
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => { document.removeEventListener("pointerdown", onPointer); window.removeEventListener("scroll", onScroll, true); window.removeEventListener("resize", onResize); };
  }, []);
  const hidden = <>
    <input type="hidden" name="member_id" value={member.id}/>
    <input type="hidden" name="return_to" value={returnTo === "/members" ? "/members" : ""}/>
  </>;
  const canSendAccess = member.status === "active" && Boolean(member.email);

  async function copyLink() {
    if (!actions.linkAction) return;
    setBusy(true); setNote("");
    try {
      const result = await actions.linkAction(member.id);
      if (result.error || !result.link) { setNote(result.error || "Le lien n’a pas pu être créé."); return; }
      try { await navigator.clipboard.writeText(result.link); setNote("Lien copié. Envoie-le au membre par WhatsApp ou SMS."); }
      catch { window.prompt("Copie ce lien et envoie-le au membre :", result.link); }
    } finally { setBusy(false); }
  }

  return <details className={"menu-button member-actions-menu" + (sheet ? " is-sheet" : "")} ref={ref} onToggle={onToggle}>
    <summary className="button secondary compact" aria-label={"Actions pour " + member.full_name}><UiIcon name="menu"/>Actions</summary>
    <div role="menu" style={place}>
      <div className="menu-sheet-head"><b>{member.full_name}</b><button type="button" onClick={closeMenu} aria-label="Fermer le menu"><UiIcon name="close"/></button></div>
      {showEdit && <Link href={"/members/" + member.id + "#fiche"}><UiIcon name="pencil"/>Modifier la fiche</Link>}

      <p className="menu-label">Statut d’adhésion</p>
      {Object.entries(MEMBER_STATUS_LABELS).map(([value, label]) => <form action={actions.statusAction} key={value}>
        {hidden}<input type="hidden" name="status" value={value}/>
        <button type="submit" disabled={member.status === value} aria-current={member.status === value}>
          <UiIcon name={member.status === value ? "check" : "chevron"}/>{label}
        </button>
      </form>)}

      {(actions.linkAction || actions.inviteAction) && <>
        <p className="menu-label">Accès à l’application</p>
        {!canSendAccess && <small className="menu-hint">{member.email ? "Passe le membre en « Actif » pour lui envoyer un accès." : "Ajoute son email dans la fiche pour lui envoyer un accès."}</small>}
        {canSendAccess && actions.linkAction && <button type="button" onClick={copyLink} disabled={busy}>
          <UiIcon name="link"/>{member.account_activated_at ? "Lien pour réinitialiser l’accès" : member.profile_id ? "Nouveau lien d’invitation" : "Copier le lien d’invitation"}
        </button>}
        {canSendAccess && actions.inviteAction && !member.account_activated_at && <form action={actions.inviteAction}>
          <input type="hidden" name="member_id" value={member.id}/>
          <button type="submit"><UiIcon name="send"/>{member.profile_id ? "Renvoyer l’invitation par email" : "Inviter par email"}</button>
        </form>}
      </>}

      {actions.accessAction && member.profile_id && <form action={actions.accessAction}>
        {hidden}<input type="hidden" name="active" value={accountActive === false ? "true" : "false"}/>
        <button type="submit"><UiIcon name={accountActive === false ? "shield" : "lock"}/>{accountActive === false ? "Réactiver le compte" : "Désactiver le compte"}</button>
      </form>}

      {actions.deleteAction && <>
        <p className="menu-label">Zone sensible</p>
        <form action={actions.deleteAction}>
          {hidden}
          <ConfirmButton className="menu-danger" message={`Supprimer définitivement la fiche de ${member.full_name} ? Elle ira dans la corbeille : l’administrateur pourra la restaurer pendant 30 jours depuis Paramètres › Rôles et accès.`}>
            <UiIcon name="trash"/>Supprimer le membre
          </ConfirmButton>
        </form>
      </>}
      {note && <small className="menu-hint" role="status">{note}</small>}
    </div>
  </details>;
}
