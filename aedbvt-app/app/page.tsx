import Image from "next/image";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { createClient } from "@/lib/supabase/server";
import { getPublicSettings } from "@/lib/public-settings";
import { PublicNav } from "@/components/public-nav";
import { PublicFooter } from "@/components/public-footer";
import { withCovers } from "@/lib/format";

export const dynamic = "force-dynamic";

type PublicArticle = { id: string; slug: string; title: string; featured: boolean; category: string; published_at: string | null; excerpt: string | null; body: string; cover_url?: string | null };
type PublicEvent = { title: string; starts_at: string; ends_at: string | null; location: string | null };
type PublicPosition = { slug: string; title: string; parent_slug: string | null; holder_name: string | null };

const TZ = "Indian/Antananarivo";
const day = (date: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) => new Date(date).toLocaleDateString("fr-FR", { ...options, timeZone: TZ });

export default async function Home() {
  const settings = await getPublicSettings();
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ? await createClient()
    : null;
  const results = supabase ? await Promise.all([
    supabase.rpc("get_public_articles"),
    supabase.rpc("get_public_events"),
    supabase.rpc("get_public_organization"),
    supabase.rpc("get_public_partners"),
  ]) : Array.from({ length: 4 }, () => ({ data: null, error: { message: "Service temporairement indisponible" } }));
  const [articleResult, eventResult, positionResult, partnerResult] = results;
  const articles = supabase ? await withCovers(supabase, (articleResult.data || []) as PublicArticle[]) : [];
  const upcoming = ((eventResult.data || []) as PublicEvent[])
    .filter(event => new Date(event.ends_at || event.starts_at).getTime() >= Date.now())
    .sort((a,b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const allPositions = (positionResult.data || []) as PublicPosition[];
  const positions = allPositions.filter(position => position.parent_slug).length
    ? allPositions.filter(position => position.parent_slug)
    : allPositions.filter(position => position.holder_name);
  const partners = (partnerResult.data || []) as { id?: string; name: string }[];
  const [lead, ...others] = articles.slice(0, 5);
  const time = (date: string) => new Date(date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });

  return <main id="contenu" className="public-shell pub-home">
    <PublicNav/>

    <section className="pub-hero" aria-labelledby="pub-hero-title">
      <div className="pub-hero-text">
        <h1 id="pub-hero-title">{settings.association_name.replace(/-/g,"\u2011")}</h1>
        <p>{settings.homepage_message}</p>
        <div className="pub-hero-actions">
          <Link className="button" href="/join">Demander l’adhésion</Link>
          <Link className="pub-hero-link" href="/application-status">Suivre une demande</Link>
        </div>
      </div>
      <div className="pub-hero-seal">
        <Image src="/aedbvt-logo.webp" alt="" width={460} height={460} priority/>
        {upcoming[0] && <Link href="/events" className="pub-sticker">
          <small>{day(upcoming[0].starts_at, { weekday: "long" })}</small>
          <b>{day(upcoming[0].starts_at, { day: "numeric" })}</b>
          <small>{day(upcoming[0].starts_at, { month: "long" })}</small>
          <span>{upcoming[0].title}</span>
        </Link>}
      </div>
    </section>

    <div className="site">
      {results.some(result => result.error) && <p className="notice" role="status">Une partie des informations n’a pas pu être chargée. Actualisez la page.</p>}

      <div className={"pub-front" + (upcoming.length ? "" : " is-solo")}>
        <section aria-labelledby="news-title">
          <header className="pub-head"><h2 id="news-title">Actualités</h2><Link href="/news">Toutes les actualités</Link></header>
          {lead ? <>
            <Link href={"/news/" + lead.slug} className={"pub-lead" + (lead.cover_url ? " has-photo" : "")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {lead.cover_url && <img src={lead.cover_url} alt=""/>}
              <span>
                <small>{lead.category}{lead.published_at && <>, {day(lead.published_at)}</>}</small>
                <h3>{lead.title}</h3>
                {lead.excerpt && <p>{lead.excerpt}</p>}
              </span>
            </Link>
            {others.length > 0 && <ul className="pub-more">{others.map(article => <li key={article.id}>
              <Link href={"/news/" + article.slug}>
                <time dateTime={article.published_at || undefined}>{article.published_at ? day(article.published_at, { day: "numeric", month: "short" }) : ""}</time>
                <span><b>{article.title}</b><small>{article.category}</small></span>
              </Link>
            </li>)}</ul>}
          </> : <p className="pub-none">Aucune publication pour le moment.</p>}
        </section>

        <section aria-labelledby="events-title">
          <header className="pub-head"><h2 id="events-title">Agenda</h2><Link href="/events">Tout l’agenda</Link></header>
          {upcoming.length ? <ul className="pub-dates">{upcoming.slice(0, 4).map(event => <li key={event.title + event.starts_at}>
            <time dateTime={event.starts_at}><b>{day(event.starts_at, { day: "numeric" })}</b>{day(event.starts_at, { month: "short" })}</time>
            <div>
              <h3>{event.title}</h3>
              <p>{day(event.starts_at, { weekday: "long" })}, {time(event.starts_at)}{event.location && <><br/>{event.location}</>}</p>
            </div>
          </li>)}</ul> : <p className="pub-none">Aucun rendez-vous public n’est programmé.</p>}
        </section>
      </div>

      <section className="pub-row" aria-labelledby="board-title">
        <header><h2 id="board-title">Le Bureau</h2><Link href="/association">L’association et ses textes</Link></header>
        {positions.length ? <ul className="pub-people">{positions.map(position => <li key={position.slug} className={position.holder_name ? "" : "is-vacant"}>
          {position.holder_name ? <Avatar name={position.holder_name} size={52}/> : <i aria-hidden="true"/>}
          <span><b>{position.holder_name || "Poste vacant"}</b><small>{position.title}</small></span>
        </li>)}</ul> : <p className="pub-none">La composition du Bureau sera publiée prochainement.</p>}
      </section>

      {partners.length > 0 && <section className="pub-row" aria-labelledby="partners-title">
        <header><h2 id="partners-title">Partenaires</h2><Link href="/soutiens">Voir les partenaires</Link></header>
        <ul className="pub-names">{partners.map(partner => <li key={partner.id || partner.name}>{partner.name}</li>)}</ul>
      </section>}

      <section className="pub-row pub-adhere" aria-labelledby="join-title">
        <header><h2 id="join-title">Adhérer</h2></header>
        <div className="pub-adhesion">
          <ol>
            <li>Remplissez le formulaire en ligne : identité, études, coordonnées.</li>
            <li>Le Bureau examine la demande. Vous suivez son avancement avec votre référence.</li>
            <li>Une fois la demande acceptée, votre accès à l’espace membre est ouvert.</li>
          </ol>
          <p><Link className="button" href="/join">Remplir le formulaire</Link></p>
        </div>
      </section>
      <p className="site-note">{settings.legal_status_note}</p>
    </div>
    <PublicFooter/>
  </main>;
}
