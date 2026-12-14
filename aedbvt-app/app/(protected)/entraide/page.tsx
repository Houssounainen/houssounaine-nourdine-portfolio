import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/auth";
import { Sheet } from "@/components/sheet";
import { UiIcon, type IconName } from "@/components/ui-icon";
import { Avatar } from "@/components/avatar";
import { ShareButton } from "@/components/share-button";
import { ConfirmButton } from "@/components/confirm-button";
import { getPeople } from "@/lib/people";
import { relativeTime } from "@/lib/format";
import { startConversation } from "../messages/actions";
import { createAidPost, removeAidPost, setAidStatus } from "./actions";

const KIND_INFO: Record<string, { label: string; icon: IconName; color: string; hint: string }> = {
  tutorat: { label: "Tutorat", icon: "cap", color: "var(--accent)", hint: "Cours, révisions, aide aux devoirs" },
  logement: { label: "Logement", icon: "home", color: "var(--teal)", hint: "Colocation, chambre à Tuléar" },
  stage: { label: "Stage", icon: "document", color: "var(--violet)", hint: "Stages et mémoires" },
  emploi: { label: "Emploi", icon: "wallet", color: "var(--orange)", hint: "Petits boulots, offres" },
  objet: { label: "Prêt d’objet", icon: "tag", color: "var(--pink)", hint: "Livres, matériel, transport" },
  autre: { label: "Autre", icon: "heart", color: "var(--coral)", hint: "Tout coup de main" },
};

type Post = { id: string; author_id: string; kind: string; intent: string; title: string; body: string | null; location: string | null; status: string; expires_at: string; created_at: string };

export default async function EntraidePage({ searchParams }: { searchParams: Promise<{ type?: string; sens?: string; erreur?: string; new?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const staff = isStaff(profile?.role);

  const { data, error } = await supabase.from("mutual_aid_posts").select("id,author_id,kind,intent,title,body,location,status,expires_at,created_at").is("deleted_at", null).order("created_at", { ascending: false }).limit(120);
  const ready = !error;
  const now = Date.now();
  const all = ((data || []) as Post[]).filter(p => new Date(p.expires_at).getTime() > now || p.author_id === user.id);
  const type = params.type && KIND_INFO[params.type] ? params.type : "";
  const sens = params.sens === "offre" || params.sens === "demande" ? params.sens : "";
  const posts = all.filter(p => (!type || p.kind === type) && (!sens || p.intent === sens))
    .sort((a, b) => Number(a.status === "pourvu") - Number(b.status === "pourvu"));
  const people = await getPeople(supabase, posts.map(p => p.author_id));
  const counts = new Map<string, number>();
  all.filter(p => p.status === "ouvert").forEach(p => counts.set(p.kind, (counts.get(p.kind) || 0) + 1));
  const href = (t: string, s: string) => "/entraide" + (t || s ? "?" + new URLSearchParams({ ...(t ? { type: t } : {}), ...(s ? { sens: s } : {}) }) : "");

  const form = <form action={createAidPost} className="form-stack">
    <div className="form-two">
      <label>Je…<select name="intent" defaultValue="demande"><option value="demande">cherche de l’aide</option><option value="offre">propose mon aide</option></select></label>
      <label>Type<select name="kind" defaultValue={type || "tutorat"}>{Object.entries(KIND_INFO).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}</select></label>
    </div>
    <label>Titre<input name="title" required minLength={3} maxLength={120} placeholder="Ex. Cherche colocation près de l’université"/></label>
    <label>Détails<textarea name="body" rows={4} maxLength={2000} placeholder="Ce qu’il faut savoir : matière, budget, dates…"/></label>
    <div className="form-two">
      <label>Lieu (facultatif)<input name="location" maxLength={120} placeholder="Tuléar, Bandrani…"/></label>
      <label>Visible pendant<select name="days" defaultValue="60"><option value="14">2 semaines</option><option value="30">1 mois</option><option value="60">2 mois</option><option value="120">4 mois</option></select></label>
    </div>
    <p className="form-hint">Les membres vous répondent par message privé : votre numéro n’est jamais affiché.</p>
    <button className="button primary">Publier</button>
  </form>;

  return <section className="page aid-page">
    <header className="page-header hm-page-head">
      <span className="icon-tile solid lg" style={{ "--tile": "var(--pink)" } as React.CSSProperties}><UiIcon name="heart"/></span>
      <div><h1>Entraide</h1><p>Tutorat, logement à Tuléar, stages et coups de main entre membres.</p></div>
      {ready && <div className="header-actions"><Sheet label="Publier une annonce" title="Nouvelle annonce d’entraide" defaultOpen={params.new === "1"} successMessage="">{form}</Sheet></div>}
    </header>
    {params.erreur && <article className="panel warning" role="alert"><p>{params.erreur}</p></article>}
    {!ready && <article className="panel warning"><p>L’espace d’entraide sera disponible dès la mise à jour de la base de données.</p></article>}

    {ready && <>
      <nav className="aid-kinds" aria-label="Types d’entraide">
        <Link href={href("", sens)} className={"aid-kind" + (!type ? " is-active" : "")} aria-current={!type ? "page" : undefined} style={{ "--tile": "var(--text-2)" } as React.CSSProperties}><span className="icon-tile"><UiIcon name="grid"/></span><b>Tout</b><small>{all.filter(p => p.status === "ouvert").length}</small></Link>
        {Object.entries(KIND_INFO).map(([value, info]) => <Link key={value} href={href(value, sens)} className={"aid-kind" + (type === value ? " is-active" : "")} aria-current={type === value ? "page" : undefined} style={{ "--tile": info.color } as React.CSSProperties}>
          <span className="icon-tile"><UiIcon name={info.icon}/></span><b>{info.label}</b><small>{counts.get(value) || 0}</small>
        </Link>)}
      </nav>
      <div className="segmented aid-sens" role="group" aria-label="Sens">
        {([["", "Tout"], ["demande", "Demandes"], ["offre", "Offres"]] as const).map(([value, label]) => <Link key={value || "all"} href={href(type, value)} aria-current={sens === value ? "page" : undefined} className={sens === value ? "is-on" : ""}>{label}</Link>)}
      </div>

      <div className="aid-grid">
        {posts.map(post => {
          const info = KIND_INFO[post.kind] || KIND_INFO.autre;
          const author = people.get(post.author_id);
          const mine = post.author_id === user.id;
          const expired = new Date(post.expires_at).getTime() <= now;
          return <article key={post.id} id={"aide-" + post.id} className={"panel aid-card" + (post.status === "pourvu" ? " is-done" : "")} style={{ "--tile": info.color } as React.CSSProperties}>
            <header>
              <span className="icon-tile solid"><UiIcon name={info.icon}/></span>
              <span className={"aid-intent is-" + post.intent}>{post.intent === "offre" ? "Propose" : "Cherche"}</span>
              <span className="aid-type">{info.label}</span>
              {post.status === "pourvu" && <span className="badge ok">Trouvé</span>}
              {expired && <span className="badge">Expirée</span>}
            </header>
            <h2>{post.title}</h2>
            {post.body && <p className="aid-body">{post.body}</p>}
            <p className="aid-meta">{post.location && <><UiIcon name="pin"/>{post.location} · </>}{relativeTime(post.created_at)}</p>
            <footer>
              <span className="aid-author"><Avatar name={author?.full_name || "Membre"} url={author?.avatar_url || null} size={28} href={`/people/${post.author_id}`}/><small>{author?.full_name || "Membre"}</small></span>
              <div className="aid-actions">
                <ShareButton title={post.title} text={`Entraide AEDBVT · ${info.label} : ${post.title}`} url={`/entraide#aide-${post.id}`} compact className="icon-button"/>
                {!mine && post.status === "ouvert" && <form action={startConversation}><input type="hidden" name="profile_id" value={post.author_id}/><button className="button primary"><UiIcon name="mail"/>Contacter</button></form>}
                {mine && expired && post.status === "ouvert" && <form action={setAidStatus}><input type="hidden" name="id" value={post.id}/><input type="hidden" name="status" value="ouvert"/><button className="button primary">Prolonger 60 jours</button></form>}
                {(mine || staff) && <form action={setAidStatus}><input type="hidden" name="id" value={post.id}/><input type="hidden" name="status" value={post.status === "pourvu" ? "ouvert" : "pourvu"}/><button className="button secondary">{post.status === "pourvu" ? "Rouvrir" : "Trouvé"}</button></form>}
                {(mine || staff) && <form action={removeAidPost}><input type="hidden" name="id" value={post.id}/><ConfirmButton className="icon-button" message="Retirer cette annonce ?"><UiIcon name="trash"/></ConfirmButton></form>}
              </div>
            </footer>
          </article>;
        })}
      </div>
      {!posts.length && <div className="hm-empty is-column"><span className="icon-tile solid lg" style={{ "--tile": "var(--pink)" } as React.CSSProperties}><UiIcon name="heart"/></span><div><b>Aucune annonce {type ? "de ce type " : ""}pour l’instant</b><small>Un cours à donner, une chambre à partager, un stage à signaler ? Lancez-vous.</small></div><Link className="button primary" href={"/entraide?new=1" + (type ? "&type=" + type : "")}>Publier</Link></div>}
    </>}
  </section>;
}

export const metadata = { title: "Entraide" };
