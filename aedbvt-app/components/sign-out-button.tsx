"use client";

import { UiIcon } from "@/components/ui-icon";
import { clearOfflinePages } from "@/lib/data-saver";

export function SignOutButton({ compact = false, className = "ghost-button" }: { compact?: boolean; className?: string }){
  async function signOut(){
    try{
      if("serviceWorker" in navigator){
        const registration=await navigator.serviceWorker.ready;
        const subscription=await registration.pushManager.getSubscription();
        if(subscription){
          await fetch("/api/push/subscription",{
            method:"DELETE",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({endpoint:subscription.endpoint}),
          });
          await subscription.unsubscribe();
        }
      }
    }catch{
      // La déconnexion doit rester possible même si le nettoyage push échoue.
    }

    // Les pages gardées hors connexion appartiennent à ce compte : on les efface.
    await clearOfflinePages();

    const form=document.createElement("form");
    form.method="POST";
    form.action="/auth/signout";
    document.body.appendChild(form);
    form.submit();
  }

  if(compact) return <button className="signout-icon" type="button" onClick={signOut} aria-label="Se déconnecter" title="Se déconnecter"><UiIcon name="logout"/></button>;
  return <button className={className} type="button" onClick={signOut}><UiIcon name="logout"/>Se déconnecter</button>;
}
