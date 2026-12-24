import type { Metadata, Viewport } from "next";
import { PwaBootstrap } from "@/components/pwa-bootstrap";
import { FormGuard } from "@/components/form-guard";
import { LITE_BOOT_SCRIPT } from "@/lib/data-saver";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { GeistMono } from "geist/font/mono";
import { Libre_Franklin, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import "./ui.css";
import "./app.css";
import "./s-home.css";
import "./s-admin.css";
import "./s-life.css";
import "./brand.css";
import "./s-accueil.css";

// Libre Franklin pour l’interface, Source Serif 4 (la famille du cachet) pour les titres du site public.
const sans = Libre_Franklin({ subsets: ["latin"], display: "swap", variable: "--font-sans" });
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["600"], display: "swap", variable: "--font-serif", adjustFontFallback: true });

export const metadata: Metadata = {
  metadataBase:new URL(process.env.NEXT_PUBLIC_APP_URL||"https://aedbvt-houssounourdine-2288.vercel.app"),
  applicationName:"AEDBVT",
  title: { default: "AEDBVT", template: "%s · AEDBVT" },
  description: "Application de gestion de l’AEDBVT à Tuléar.",
  openGraph:{ siteName:"AEDBVT", locale:"fr_FR", type:"website", images:[{url:"/icons/icon-512.png",width:512,height:512,alt:"Logo AEDBVT"}] },
  manifest:"/manifest.webmanifest",
  appleWebApp:{
    capable:true,
    title:"AEDBVT",
    statusBarStyle:"black-translucent",
  },
  icons:{
    icon:[
      {url:"/icons/favicon-32.png",sizes:"32x32",type:"image/png"},
      {url:"/icons/favicon-48.png",sizes:"48x48",type:"image/png"},
      {url:"/icons/icon-192.png",sizes:"192x192",type:"image/png"},
    ],
    shortcut:[{url:"/icons/favicon-48.png",type:"image/png"}],
    apple:[{url:"/icons/apple-touch-icon.png",sizes:"180x180",type:"image/png"}],
  },
};

export const viewport:Viewport={
  width:"device-width",
  initialScale:1,
  viewportFit:"cover",
  themeColor:"#0a2559",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${sans.variable} ${GeistMono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT + LITE_BOOT_SCRIPT }}/></head>
      <body>
        <a className="skip-link" href="#contenu">Aller au contenu</a>
        <PwaBootstrap/>
        <FormGuard/>
        {children}
      </body>
    </html>
  );
}
