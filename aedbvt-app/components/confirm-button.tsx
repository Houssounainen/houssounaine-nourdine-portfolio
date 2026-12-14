"use client";

import type { ReactNode } from "react";

/** Bouton d’envoi qui demande une confirmation avant une action sensible (suppression, annulation). */
export function ConfirmButton({ message, children, className = "button danger-button", formAction }: { message: string; children: ReactNode; className?: string; formAction?: (formData: FormData) => void | Promise<void> }) {
  return <button type="submit" className={className} formAction={formAction} formNoValidate onClick={event => { if (!window.confirm(message)) event.preventDefault(); }}>{children}</button>;
}
