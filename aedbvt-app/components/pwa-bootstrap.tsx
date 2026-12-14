"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { UiIcon } from "@/components/ui-icon";
import {
  INSTALLED_KEY, OPEN_GUIDE_EVENT, SNOOZE_KEY, detectPlatform, getPwaState, installedOnDevice, isStandalone, setPwaState,
  type InstallPlatform,
} from "@/lib/pwa-install";

interface BeforeInstallPromptEvent extends Event{
  prompt:()=>Promise<void>;
  userChoice:Promise<{outcome:"accepted"|"dismissed";platform:string}>;
}

const SNOOZE_DAYS=14;

/** Pages publiques : le bandeau d’installation ne s’y affiche pas tout seul, pour ne pas couvrir l’accueil ni les formulaires. */
const PUBLIC_PREFIXES=["/access-denied","/application-status","/association","/auth","/events","/forgot-password","/join","/login","/news","/offline","/privacy","/soutiens","/support","/terms","/update-password","/verify"];
export function isPublicPath(pathname:string|null){
  if(!pathname||pathname==="/") return true;
  return PUBLIC_PREFIXES.some(prefix=>pathname===prefix||pathname.startsWith(prefix+"/"));
}

/** Étapes d’installation selon l’appareil, quand le navigateur ne propose pas sa propre fenêtre d’installation. */
function guideFor(platform:InstallPlatform):{intro:string;steps:string[];copy?:boolean}{
  switch(platform){
    case "ios-safari": return {intro:"Sur iPhone et iPad, l’installation se fait depuis Safari :",steps:["Touchez le bouton Partager (le carré avec une flèche vers le haut).","Choisissez « Sur l’écran d’accueil ».","Touchez « Ajouter » : l’icône AEDBVT apparaît sur l’écran d’accueil."]};
    case "ios-other": return {intro:"Sur iPhone, l’installation marche le mieux depuis Safari :",steps:["Copiez le lien ci-dessous et ouvrez-le dans Safari.","Touchez le bouton Partager, puis « Sur l’écran d’accueil ».","Touchez « Ajouter »."],copy:true};
    case "in-app": return {intro:"Cette page est ouverte dans une autre application (Facebook, Instagram…), qui ne permet pas d’installer :",steps:["Copiez le lien ci-dessous.","Ouvrez-le dans Chrome (Android) ou Safari (iPhone).","Installez l’app depuis ce navigateur."],copy:true};
    case "android": return {intro:"Sur Android, depuis Chrome :",steps:["Touchez le menu ⋮ en haut à droite.","Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».","Confirmez : l’icône AEDBVT apparaît sur l’écran d’accueil."]};
    case "desktop": return {intro:"Sur ordinateur, dans Chrome ou Edge :",steps:["Cliquez sur l’icône d’installation à droite de la barre d’adresse.","Confirmez « Installer »."]};
    default: return {intro:"Depuis votre navigateur :",steps:["Ouvrez le menu du navigateur.","Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil »."]};
  }
}

export function PwaBootstrap(){
  const pathname=usePathname();
  const [statePage,setStatePage]=useState(false);
  // Page introuvable, accès refusé, hors ligne : pas de bannière d’installation par-dessus.
  useEffect(()=>{ setStatePage(Boolean(document.querySelector(".access-state-page"))); },[pathname]);
  const publicPage=isPublicPath(pathname)||statePage;
  const promptRef=useRef<BeforeInstallPromptEvent|null>(null);
  const [offline,setOffline]=useState(false);
  const [platform,setPlatform]=useState<InstallPlatform>("other");
  const [canPrompt,setCanPrompt]=useState(false);
  const [visible,setVisible]=useState(false);
  const [guide,setGuide]=useState(false);
  const [note,setNote]=useState("");

  async function install(){
    const event=promptRef.current;
    if(!event){ setGuide(true); return; }
    await event.prompt();
    const choice=await event.userChoice;
    promptRef.current=null;
    setCanPrompt(false);
    setPwaState({canPrompt:false});
    if(choice.outcome==="accepted"){
      localStorage.setItem(INSTALLED_KEY,"1");
      setPwaState({installed:true});
      setVisible(false);
    }else setGuide(true);
  }
  const installRef=useRef(install);
  installRef.current=install;

  useEffect(()=>{
    setOffline(!navigator.onLine);
    const onOnline=()=>setOffline(false);
    const onOffline=()=>setOffline(true);
    window.addEventListener("online",onOnline);
    window.addEventListener("offline",onOffline);

    if("serviceWorker" in navigator&&window.isSecureContext){
      navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>undefined);
    }

    const detected=detectPlatform();
    setPlatform(detected);
    const standalone=isStandalone();
    // Ouverte depuis l’icône : l’app est installée sur cet appareil, on ne propose plus rien, même dans le navigateur.
    if(standalone) localStorage.setItem(INSTALLED_KEY,"1");
    const snoozed=()=>Number(localStorage.getItem(SNOOZE_KEY)||0)>Date.now();
    let cancelled=false;
    let timer:ReturnType<typeof setTimeout>|undefined;

    const beforeInstall=(event:Event)=>{
      event.preventDefault();
      promptRef.current=event as BeforeInstallPromptEvent;
      // Le navigateur ne propose l’installation que si l’app n’est pas installée.
      localStorage.removeItem(INSTALLED_KEY);
      setCanPrompt(true);
      setPwaState({installed:false,canPrompt:true});
      if(!snoozed()) setVisible(true);
    };
    const installed=()=>{
      localStorage.setItem(INSTALLED_KEY,"1");
      promptRef.current=null;
      setCanPrompt(false);
      setVisible(false);
      setGuide(false);
      setPwaState({installed:true,canPrompt:false});
    };
    window.addEventListener("beforeinstallprompt",beforeInstall);
    window.addEventListener("appinstalled",installed);

    (async()=>{
      const already=standalone||localStorage.getItem(INSTALLED_KEY)==="1"||await installedOnDevice();
      if(cancelled) return;
      setPwaState({ready:true,installed:already,standalone,platform:detected,canPrompt:Boolean(promptRef.current)});
      if(already||snoozed()) return;
      // Sans fenêtre d’installation du navigateur, on guide seulement sur téléphone, après un court délai.
      if(detected!=="desktop"&&detected!=="other") timer=setTimeout(()=>{ if(!getPwaState().installed) setVisible(true); },2500);
    })();

    const openGuide=()=>{
      if(getPwaState().installed) return;
      if(promptRef.current){ void installRef.current(); return; }
      setVisible(true);
      setGuide(true);
    };
    window.addEventListener(OPEN_GUIDE_EVENT,openGuide);

    return ()=>{
      cancelled=true;
      if(timer) clearTimeout(timer);
      window.removeEventListener("online",onOnline);
      window.removeEventListener("offline",onOffline);
      window.removeEventListener("beforeinstallprompt",beforeInstall);
      window.removeEventListener("appinstalled",installed);
      window.removeEventListener(OPEN_GUIDE_EVENT,openGuide);
    };
  },[]);

  function later(){
    localStorage.setItem(SNOOZE_KEY,String(Date.now()+SNOOZE_DAYS*86400000));
    setVisible(false);
    setGuide(false);
  }

  async function copyLink(){
    const link=window.location.origin+"/dashboard";
    try{ await navigator.clipboard.writeText(link); setNote("Lien copié."); }
    catch{ window.prompt("Copiez ce lien :",link); }
  }

  const steps=guideFor(platform);

  return <>
    {offline&&<div className="network-banner" role="status">Hors ligne · les données privées ne sont pas mises en cache.</div>}
    {visible&&(guide||!publicPage)&&<aside className={"pwa-install-card"+(guide?" is-guide":"")} aria-label="Installer l’application AEDBVT">
      <div className="pwa-install-main">
        <img src="/icons/icon-96.png" alt="" width={44} height={44} className="pwa-install-icon"/>
        <div><b>Installer l’app AEDBVT</b><small>{guide?steps.intro:"Ouvrez l’association en un geste depuis l’écran d’accueil, comme une vraie application."}</small></div>
        <button type="button" className="pwa-dismiss" onClick={later} aria-label="Masquer pendant 14 jours"><UiIcon name="close"/></button>
      </div>
      {guide&&<ol className="pwa-install-steps">{steps.steps.map(step=><li key={step}>{step}</li>)}</ol>}
      {guide&&steps.copy&&<button type="button" className="button secondary pwa-copy" onClick={copyLink}><UiIcon name="link"/>Copier le lien de l’app</button>}
      {note&&<small className="pwa-install-note" role="status">{note}</small>}
      <div className="pwa-install-actions">
        {!guide&&<button type="button" className="button primary" onClick={()=>canPrompt?install():setGuide(true)}><UiIcon name="download"/>{canPrompt?"Installer":"Comment installer"}</button>}
        {guide&&canPrompt&&<button type="button" className="button primary" onClick={install}><UiIcon name="download"/>Installer</button>}
        <button type="button" className="pwa-later" onClick={later}>Plus tard</button>
      </div>
    </aside>}
  </>;
}
