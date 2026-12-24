"use client";

import { useFormStatus } from "react-dom";

/** Désactive tous les boutons du formulaire pendant l’envoi : un double appui ne compte qu’une fois. */
export function PendingFieldset({ children, className }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return <fieldset className={className} disabled={pending} aria-busy={pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>{children}</fieldset>;
}
