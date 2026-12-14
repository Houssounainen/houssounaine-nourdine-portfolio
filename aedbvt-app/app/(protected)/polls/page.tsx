import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isStaff } from "@/lib/auth";
import { Sheet } from "@/components/sheet";
import { UiIcon } from "@/components/ui-icon";
import { ShareButton } from "@/components/share-button";
import { ConfirmButton } from "@/components/confirm-button";
import { getPolls, type PollView } from "@/lib/polls";
import { closePoll, createPoll, deletePoll, votePoll } from "./actions";

const TZ = "Indian/Antananarivo";

function PollCard({ poll, staff }: { poll: PollView; staff: boolean }) {
  const voted = poll.myChoices.length > 0;
  const showResults = voted || !poll.open || staff;
  const top = Math.max(0, ...poll.options.map(o => o.votes));
  return <article className={`panel poll-card${poll.open ? "" : " is-closed"}`} id={`poll-${poll.id}`}>
    <header className="poll-head">
      <span className={`badge${poll.open ? " ok" : ""}`}>{poll.open ? "Ouvert" : "Clos"}</span>
      <small>{poll.voters} votant{poll.voters > 1 ? "s" : ""}{poll.closes_at && poll.open ? " · jusqu’au " + new Date(poll.closes_at).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TZ }) : ""}{poll.multiple ? " · plusieurs choix" : ""}</small>
    </header>
    <h2>{poll.question}</h2>
    {poll.details && <p className="poll-details">{poll.details}</p>}
    {poll.open && <form action={votePoll} className="poll-form">
      <input type="hidden" name="poll_id" value={poll.id}/>
      {poll.options.map(option => <label key={option.id} className={`poll-option${showResults ? " has-result" : ""}`} style={{ "--pct": option.pct + "%" } as React.CSSProperties}>
        <input type={poll.multiple ? "checkbox" : "radio"} name="option" value={option.id} defaultChecked={poll.myChoices.includes(option.id)} required={!poll.multiple}/>
        <span>{option.label}</span>
        {showResults && <b>{option.pct} %</b>}
      </label>)}
      <button className="button primary">{voted ? "Modifier mon vote" : "Voter"}</button>
    </form>}
    {!poll.open && <ul className="poll-results">
      {poll.options.map(option => <li key={option.id} className={option.votes === top && top > 0 ? "is-top" : ""} style={{ "--pct": option.pct + "%" } as React.CSSProperties}><span>{option.label}{poll.myChoices.includes(option.id) && <em> · votre choix</em>}</span><b>{option.pct} % · {option.votes}</b></li>)}
    </ul>}
    <footer className="poll-foot">
      <small>{voted ? "Vote secret : personne ne voit votre choix." : poll.open ? "Les résultats s’affichent après votre vote." : "Résultats définitifs."}</small>
      <div>
        <ShareButton title={poll.question} text={`Sondage AEDBVT : ${poll.question}\nVotez dans l’application`} url={`/polls#poll-${poll.id}`} compact className="icon-button"/>
        {staff && poll.open && <form action={closePoll}><input type="hidden" name="poll_id" value={poll.id}/><button className="button secondary">Clore</button></form>}
        {staff && <form action={deletePoll}><input type="hidden" name="poll_id" value={poll.id}/><ConfirmButton className="icon-button" message="Supprimer ce sondage et ses votes ?"><UiIcon name="trash"/></ConfirmButton></form>}
      </div>
    </footer>
  </article>;
}

export default async function PollsPage({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  const staff = isStaff(profile?.role);
  const { polls, ready } = await getPolls(supabase, user.id);
  const open = polls.filter(p => p.open);
  const closed = polls.filter(p => !p.open);

  return <section className="page polls-page">
    <header className="page-header hm-page-head">
      <span className="icon-tile solid lg" style={{ "--tile": "var(--violet)" } as React.CSSProperties}><UiIcon name="chart"/></span>
      <div><h1>Sondages</h1><p>Donnez votre avis en un geste : dates, choix d’activités, décisions rapides.</p></div>
      {staff && ready && <div className="header-actions"><Sheet label="Nouveau sondage" title="Nouveau sondage" successMessage="">
        <form action={createPoll} className="form-stack">
          <label>Question<input name="question" required minLength={3} maxLength={240} placeholder="Quelle date pour la sortie de fin d’année ?"/></label>
          <label>Précisions (facultatif)<textarea name="details" rows={2} maxLength={1000}/></label>
          <label>Choix possibles<textarea name="options" rows={4} required placeholder={"Un choix par ligne\nSamedi 20\nDimanche 21"}/></label>
          <div className="form-two">
            <label>Clôture (facultatif)<input type="datetime-local" name="closes_at"/></label>
            <label className="checkbox-row"><input type="checkbox" name="multiple"/>Plusieurs choix permis</label>
          </div>
          <label className="checkbox-row"><input type="checkbox" name="notify" defaultChecked/>Prévenir les membres par notification</label>
          <button className="button primary">Publier le sondage</button>
        </form>
      </Sheet></div>}
    </header>
    {params.erreur && <article className="panel warning" role="alert"><p>{params.erreur}</p></article>}
    {!ready && <article className="panel warning"><p>Les sondages seront disponibles dès la mise à jour de la base de données.</p></article>}
    {ready && <>
      <div className="poll-grid">{open.map(poll => <PollCard key={poll.id} poll={poll} staff={staff}/>)}</div>
      {!open.length && <div className="hm-empty is-column"><span className="icon-tile solid lg" style={{ "--tile": "var(--violet)" } as React.CSSProperties}><UiIcon name="chart"/></span><div><b>Aucun sondage ouvert</b><small>{staff ? "Lancez le premier : une question, deux choix, c’est parti." : "Le Bureau vous consultera ici."}</small></div></div>}
      {closed.length > 0 && <><h2 className="section-title">Sondages clos</h2><div className="poll-grid">{closed.map(poll => <PollCard key={poll.id} poll={poll} staff={staff}/>)}</div></>}
    </>}
  </section>;
}

export const metadata = { title: "Sondages" };
