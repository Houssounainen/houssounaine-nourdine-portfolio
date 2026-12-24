import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { normalizeRole, ROLE_LABELS } from "@/lib/access";
import { Avatar, AvatarStack } from "@/components/avatar";
import { UiIcon } from "@/components/ui-icon";

export const dynamic = "force-dynamic";
export const metadata = { title: "Annuaire" };

type PersonRow = { id: string; full_name: string; avatar_url: string | null; role: string; village: string | null; program: string | null; study_level: string | null; member_number: string | null; joined_at: string | null };


function hrefWith(params: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...patch })) if (value) next.set(key, value);
  const query = next.toString();
  return query ? `/people?${query}` : "/people";
}

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; village?: string; program?: string }> }) {
  const params = await searchParams;
  const context = await getAccessContext();
  if (!context.user) redirect("/login?next=/people");
  if (!context.allowed) redirect("/access-denied");

  const q = (params.q || "").trim().slice(0, 80);
  const { data, error } = await context.supabase.rpc("list_people", { p_query: null, p_limit: 500 });
  const everyone = (Array.isArray(data) ? data : []) as PersonRow[];
  const villages = [...new Set(everyone.map(person => person.village).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "fr"));
  const programs = [...new Set(everyone.map(person => person.program).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "fr"));
  const needle = q.toLocaleLowerCase("fr");
  const people = everyone.filter(person =>
    (!params.village || person.village === params.village)
    && (!params.program || person.program === params.program)
    && (!needle || [person.full_name, person.program, person.village, person.study_level].some(value => value?.toLocaleLowerCase("fr").includes(needle))));
  const byLetter = new Map<string, PersonRow[]>();
  for (const person of [...people].sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"))) {
    const letter = (person.full_name.trim()[0] || "#").normalize("NFD")[0].toLocaleUpperCase("fr");
    byLetter.set(letter, [...(byLetter.get(letter) || []), person]);
  }
  const groups = [...byLetter];
  const filtered = Boolean(q || params.village || params.program);
  const current = { q: q || undefined, village: params.village, program: params.program };

  return <section className="page soc-people">
    <header className="soc-people-hero">
      <div>
        <h1>Annuaire des membres</h1>
        <p>Retrouvez un membre, son village et sa filière, puis consultez son profil.</p>
      </div>
      {everyone.length > 0 && <div className="soc-people-hero-stack">
        <AvatarStack people={everyone.map(person => ({ name: person.full_name, url: person.avatar_url }))} max={7} size={40}/>
        <small><b>{everyone.length}</b> membre{everyone.length > 1 ? "s" : ""} actif{everyone.length > 1 ? "s" : ""}</small>
      </div>}
    </header>

    <form className="soc-people-search" action="/people" role="search">
      <label className="sr-only" htmlFor="people-q">Rechercher un membre</label>
      <UiIcon name="search"/>
      <input id="people-q" name="q" defaultValue={q} placeholder="Nom, filière, village…" autoComplete="off"/>
      {params.village && <input type="hidden" name="village" value={params.village}/>}
      <label className="sr-only" htmlFor="people-program">Filière</label>
      <select id="people-program" name="program" defaultValue={params.program || ""}>
        <option value="">Toutes les filières</option>
        {programs.map(program => <option key={program} value={program}>{program}</option>)}
      </select>
      <button className="button primary" type="submit">Rechercher</button>
    </form>

    {villages.length > 0 && <nav className="soc-people-villages" aria-label="Filtrer par village">
      <Link href={hrefWith(current, { village: undefined })} className={`soc-cat-chip${!params.village ? " is-active" : ""}`} style={{ "--cat": "#101828" } as React.CSSProperties} aria-current={!params.village ? "page" : undefined}><UiIcon name="mapPin"/>Tous les villages</Link>
      {villages.map(village => <Link key={village} href={hrefWith(current, { village })} className={`soc-cat-chip${params.village === village ? " is-active" : ""}`} style={{ "--cat": "var(--teal)" } as React.CSSProperties} aria-current={params.village === village ? "page" : undefined}><UiIcon name="mapPin"/>{village}</Link>)}
    </nav>}

    {error && <p className="notice">L’annuaire n’a pas pu être chargé. Actualisez la page.</p>}
    {filtered && <p className="soc-people-count">{people.length} résultat{people.length > 1 ? "s" : ""} · <Link href="/people">Effacer les filtres</Link></p>}
    {!filtered && <nav className="soc-contacts-quick" aria-label="Raccourcis">
      <Link href="/messages"><span><UiIcon name="mail"/></span><b>Messages privés</b><small>Écrire à un membre</small></Link>
      <Link href="/chat"><span><UiIcon name="chat"/></span><b>Discussion générale</b><small>Parler à toute l’association</small></Link>
    </nav>}
    {groups.map(([letter, group]) => <section className="soc-contacts" key={letter} aria-label={`Membres, lettre ${letter}`}>
      <h2>{letter}</h2>
      <div>
        {group.map(person => {
          const role = normalizeRole(person.role);
          const line = [person.program, person.study_level, person.village].filter(Boolean).join(" · ");
          return <Link className="soc-contact" key={person.id} href={`/people/${person.id}`}>
            <Avatar name={person.full_name} url={person.avatar_url} size={52}/>
            <span><b>{person.full_name}</b><small>{line || "Profil à compléter"}</small></span>
            {person.id === context.user?.id ? <em>Vous</em> : role !== "membre" ? <em>{ROLE_LABELS[role]}</em> : null}
          </Link>;
        })}
      </div>
    </section>)}
    {!people.length && !error && <div className="panel soc-empty">
      <h2>Aucun membre trouvé</h2>
      <p>{filtered ? "Essayez un autre nom, une autre filière ou un autre village." : "Les membres actifs apparaîtront ici."}</p>
      {filtered && <Link className="button secondary" href="/people">Voir tout l’annuaire</Link>}
    </div>}
  </section>;
}
