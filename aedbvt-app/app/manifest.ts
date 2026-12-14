import type { MetadataRoute } from "next";

export default function manifest():MetadataRoute.Manifest{
  return {
    name:"AEDBVT · Gestion associative",
    short_name:"AEDBVT",
    description:"Application officielle de gestion associative AEDBVT.",
    id:"/",
    start_url:"/dashboard",
    scope:"/",
    display:"standalone",
    background_color:"#ffffff",
    theme_color:"#07162f",
    orientation:"portrait-primary",
    lang:"fr",
    categories:["productivity","social","education"],
    icons:[
      {src:"/icons/icon-192.png",sizes:"192x192",type:"image/png",purpose:"any"},
      {src:"/icons/icon-512.png",sizes:"512x512",type:"image/png",purpose:"any"},
      {src:"/icons/icon-maskable-192.png",sizes:"192x192",type:"image/png",purpose:"maskable"},
      {src:"/icons/icon-maskable-512.png",sizes:"512x512",type:"image/png",purpose:"maskable"},
    ],
    shortcuts:[
      {name:"Tableau de bord",short_name:"Accueil",url:"/dashboard",icons:[{src:"/icons/icon-96.png",sizes:"96x96",type:"image/png"}]},
      {name:"Mon espace",short_name:"Profil",url:"/me",icons:[{src:"/icons/icon-96.png",sizes:"96x96",type:"image/png"}]},
      {name:"Agenda",short_name:"Agenda",url:"/agenda",icons:[{src:"/icons/icon-96.png",sizes:"96x96",type:"image/png"}]},
      {name:"Notifications",short_name:"Alertes",url:"/notifications",icons:[{src:"/icons/icon-96.png",sizes:"96x96",type:"image/png"}]},
    ],
  };
}
