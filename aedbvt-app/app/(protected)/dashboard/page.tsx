import { InstallAppButton } from "@/components/install-app-button";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { publishDueArticles } from "@/lib/article-publishing";
import { Avatar } from "@/components/avatar";
import { relativeTime, isMissingTable } from "@/lib/format";
import { getPeople } from "@/lib/people";
import { ROLE_LABELS, normalizeRole, can } from "@/lib/access";
import { AdminSearchBar } from "@/components/admin-search-bar";
import { ROLE_MISSIONS, toolsForRole } from "@/lib/role-catalog";
import { startConversation } from "../messages/actions";

const TZ="Indian/Antananarivo";

type Post={id:string;author_id:string|null;author_name:string;body:string;images:string[]|null;category:string;created_at:string};
type Listing={id:string;title:string;price:number|null;images:string[]|null;status:string;author_id:string|null;author_name:string;created_at:string};
type Due={cycle_label:string;cycle_status:string;balance:number;due_on:string|null};

function shortDate(date:string){
  return new Date(date).toLocaleDateString("fr-FR",{day:"numeric",month:"short",timeZone:TZ});
}
const ariary=(value:number)=>value.toLocaleString("fr-FR")+" Ar";
const POST_CATEGORIES:Record<string,string>={annonce:"Annonce",fete:"Fête",social:"Vie sociale",partage:"Partage",photo:"Photo"};

export default async function DashboardPage() {
  await publishDueArticles();
  const supabase = await createClient();
  const now = new Date().toISOString();
  const today = now.slice(0,10);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role,full_name,avatar_url").eq("id",user.id).single();
  const role=profile?.role||"membre";
  const staff=["admin","bureau","tresorier","secretaire"].includes(role);
  const finance=["admin","bureau","tresorier"].includes(role);
  const contentManager=["admin","bureau","secretaire"].includes(role);

  const memberQuery=staff
    ? supabase.from("members").select("*",{count:"exact",head:true}).eq("status","active")
    : supabase.from("members").select("*",{count:"exact",head:true}).eq("profile_id",user.id).eq("status","active");

  const [
    members,payments,events,meetings,docs,articles,announcements,ownMember,
    taskResult,openTaskCount,overdueTaskCount,blockedTaskCount
  ] = await Promise.all([
    memberQuery,
    supabase.from("payments").select("amount").eq("status","confirmed"),
    supabase.from("events").select("id,title,starts_at,ends_at,location,category",{count:"exact"}).gte("starts_at",now).order("starts_at").limit(3),
    supabase.from("meetings").select("id,title,starts_at,location,mode",{count:"exact"}).gte("starts_at",now).order("starts_at").limit(3),
    supabase.from("governance_documents").select("*",{count:"exact",head:true}).eq("published",true),
    supabase.from("articles").select("id,slug,title,excerpt,category,cover_url,published_at,created_at").eq("published",true).order("published_at",{ascending:false}).limit(3),
    supabase.from("announcements").select("id,title,message,level,pinned,published_at,created_at").not("published_at","is",null).order("created_at",{ascending:false}).limit(8),
    supabase.from("members").select("id,status,member_number").eq("profile_id",user.id).maybeSingle(),
    staff
      ? supabase.from("operational_tasks").select("id,title,status,priority,progress,due_on,assignee_id").not("status","in","(done,cancelled)").order("updated_at",{ascending:false}).limit(4)
      : Promise.resolve({data:[]}),
    staff ? supabase.from("operational_tasks").select("id",{count:"exact",head:true}).not("status","in","(done,cancelled)") : Promise.resolve({count:0,error:null}),
    staff ? supabase.from("operational_tasks").select("id",{count:"exact",head:true}).not("status","in","(done,cancelled)").lt("due_on",today) : Promise.resolve({count:0,error:null}),
    staff ? supabase.from("operational_tasks").select("id",{count:"exact",head:true}).eq("status","blocked") : Promise.resolve({count:0,error:null}),
  ]);

  const memberId=(ownMember.data as {id?:string}|null)?.id;
  // Vie des membres (migration 034) : chaque requête échoue proprement tant que la base n’est pas à jour.
  const [birthdayResult,pollResult,aidResult]=await Promise.all([
    supabase.rpc("upcoming_birthdays",{p_days:7}),
    supabase.from("polls").select("id,question,closes_at,closed_at").is("closed_at",null).order("created_at",{ascending:false}).limit(6),
    supabase.from("mutual_aid_posts").select("id",{count:"exact",head:true}).is("deleted_at",null).eq("status","ouvert").gt("expires_at",now),
  ]);
  const birthdays=((birthdayResult.error?[]:birthdayResult.data)||[]) as {member_id:string;profile_id:string|null;full_name:string;day:number;month:number;in_days:number}[];
  const openPolls=((pollResult.error?[]:pollResult.data)||[]).filter((p:{closes_at:string|null})=>!p.closes_at||p.closes_at>now) as {id:string;question:string}[];
  const {data:myVotes}=openPolls.length?await supabase.from("poll_votes").select("poll_id").eq("voter_id",user.id).in("poll_id",openPolls.map(p=>p.id)):{data:[] as {poll_id:string}[]};
  const voted=new Set((myVotes||[]).map(v=>v.poll_id));
  const birthdayPeople=await getPeople(supabase,birthdays.map(b=>b.profile_id));
  const [posts,listings,library,recentListings,duesResult]=await Promise.all([
    supabase.from("community_posts").select("id,author_id,author_name,body,images,category,created_at").is("deleted_at",null).order("created_at",{ascending:false}).limit(8),
    supabase.from("market_listings").select("id",{count:"exact",head:true}).is("deleted_at",null).eq("status","available"),
    supabase.from("library_items").select("id",{count:"exact",head:true}).is("deleted_at",null),
    supabase.from("market_listings").select("id,title,price,images,status,author_id,author_name,created_at").is("deleted_at",null).neq("status","sold").order("created_at",{ascending:false}).limit(4),
    memberId
      ? supabase.from("member_dues_overview").select("cycle_label,cycle_status,balance,due_on").eq("member_id",memberId).order("starts_on",{ascending:true})
      : Promise.resolve({data:null,error:null}),
  ]);
  const feed=(posts.error?[]:(posts.data||[])) as Post[];
  const allProducts=(recentListings.error?[]:(recentListings.data||[])) as Listing[];
  const products=allProducts.slice(0,allProducts.length>=4?4:allProducts.length>=2?2:1);
  const people=await getPeople(supabase,[...feed.map(post=>post.author_id),...products.map(item=>item.author_id)]);
  const person=(id:string|null,fallback:string)=>{const found=id?people.get(id):undefined;return {name:found?.full_name||fallback,url:found?.avatar_url||null};};

  const listingCount=listings.count||0;
  const shortcuts:[string,string,string][]=[
    ["/library","Bibliothèque",library.error?"":(library.count||0)+" ressource"+((library.count||0)>1?"s":"")],
    ["/entraide","Entraide",aidResult.error?"":(aidResult.count||0)+" annonce"+((aidResult.count||0)>1?"s":"")],
    ["/chat","Discussion",""],
    ["/games","Jeux",""],
  ];

  const collected=(payments.data||[]).reduce((sum,p)=>sum+Number(p.amount||0),0);

  const pinned=(announcements.data||[]).filter((x)=>x.pinned).sort((a,b)=>(a.level==="urgent"?-1:0)-(b.level==="urgent"?-1:0));
  const agenda=[
    ...(events.data||[]).map((item)=>({...item,ends_at:(item as {ends_at?:string|null}).ends_at||null,label:item.category||"Événement",kind:"event"})),
    ...(meetings.data||[]).map((item)=>({...item,ends_at:null,label:"Réunion · "+(item.mode||"Présentiel"),kind:"meeting"})),
  ].sort((a,b)=>new Date(a.starts_at).getTime()-new Date(b.starts_at).getTime()).slice(0,3);

  const tasks=taskResult.data||[];
  const activeTasks=tasks.filter((t:any)=>!["done","cancelled"].includes(t.status));
  const overdue=overdueTaskCount.count||0;
  const blocked=blockedTaskCount.count||0;
  const openCount=openTaskCount.count||0;
  const agendaCount=(events.count||0)+(meetings.count||0);
  const statsUnavailable=[members,payments,events,meetings,docs,openTaskCount,overdueTaskCount,blockedTaskCount].some(result=>result.error);

  // Prochaine échéance de cotisation
  const dues=((duesResult.error?[]:duesResult.data)||[]) as Due[];
  const nextDue=dues.find(row=>row.cycle_status==="open"&&Number(row.balance)>0);
  const duesKnown=Boolean(memberId)&&!(duesResult.error&&!isMissingTable(duesResult.error));
  const memberActive=(ownMember.data as {status?:string}|null)?.status==="active";

  // « 15 h » en français : on lit seulement la partie « heure », sinon Number() donne NaN et c’est toujours « Bonsoir ».
  const hour=Number(new Intl.DateTimeFormat("fr-FR",{hour:"numeric",hourCycle:"h23",timeZone:TZ}).formatToParts(new Date()).find(part=>part.type==="hour")?.value??12);
  const greeting=hour<18&&hour>=5?"Bonjour":"Bonsoir";
  const firstName=profile?.full_name?.split(" ")[0];
  const todayLabel=new Date().toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",timeZone:TZ});
  const announcement=pinned[0];
  const dash=(value:unknown,error:unknown)=>error?"—":String(value);
  const memberNumber=(ownMember.data as {member_number?:string}|null)?.member_number;

  const taskPriority:Record<string,string>={urgent:"Urgent",critical:"Critique",high:"Haute"};
  const longDay=(date:string)=>new Date(date+"T12:00:00").toLocaleDateString("fr-FR",{day:"numeric",month:"long",timeZone:TZ});

  return (
    <section className="page dash">
      <header className="page-header">
        <div>
          <h1>{greeting}{firstName?" "+firstName:""}</h1>
          <p>{todayLabel.charAt(0).toUpperCase()+todayLabel.slice(1)}. {ROLE_LABELS[normalizeRole(role)]}{memberNumber?", membre n° "+memberNumber:""}</p>
        </div>
        <div className="header-actions">
          <InstallAppButton/>
          <Link className="button secondary" href="/me#carte">Ma carte</Link>
          {contentManager&&<Link className="button primary" href="/content?new=1">Publier</Link>}
        </div>
      </header>

      {can(role,"staff")&&<AdminSearchBar/>}

      {announcement&&<Link href="/announcements" className={"dash-notice level-"+announcement.level}><b>{announcement.title}</b><span>{announcement.message}</span></Link>}
      {statsUnavailable&&<p className="notice" role="status">Certains chiffres n’ont pas pu être chargés. Actualisez la page.</p>}

      <div className={"dash-dues"+(nextDue?" is-due":"")}>
        {nextDue?<>
          <p>Cotisation {nextDue.cycle_label} : <b>{ariary(Number(nextDue.balance))}</b> à régler{nextDue.due_on?" avant le "+longDay(nextDue.due_on):""}</p>
          <Link className="button primary" href="/pay">Payer</Link>
        </>:memberId&&duesKnown&&memberActive?<>
          <p>Cotisation : <b>vous êtes à jour.</b></p>
          <Link href="/pay">Mes reçus</Link>
        </>:<>
          <p>{memberId?<><b>Adhésion à vérifier.</b> Consultez votre espace membre.</>:<><b>Compte non lié.</b> Le secrétariat doit relier votre compte à votre fiche.</>}</p>
          <Link href="/me">Mon espace</Link>
        </>}
      </div>

      <div className="stat-grid">
        {staff?<article><small>Membres actifs</small><strong>{dash(members.count||0,members.error)}</strong></article>:<article><small>Adhésion</small><strong>{memberActive?"Active":"À vérifier"}</strong></article>}
        <article><small>{finance?"Cotisations encaissées":"Mes paiements"}</small><strong>{payments.error?"—":ariary(collected)}</strong></article>
        <article><small>Rendez-vous à venir</small><strong>{events.error||meetings.error?"—":agendaCount}</strong></article>
        {staff?<article className={overdue||blocked?"attention-stat":""}><small>Actions ouvertes</small><strong>{dash(openCount,openTaskCount.error)}</strong>{(overdue>0||blocked>0)&&<span>{overdue} en retard, {blocked} bloquée{blocked>1?"s":""}</span>}</article>:<article><small>Documents publiés</small><strong>{dash(docs.count||0,docs.error)}</strong></article>}
      </div>

      <div className="dash-columns">
        <div>
          <section aria-labelledby="dash-feed">
            <header className="dash-head"><h2 id="dash-feed">Dans la communauté</h2><Link href="/community">Ouvrir le fil</Link></header>
            {feed.length>0?<ul className="dash-feed">
              {feed.slice(0,4).map(post=>{const author=person(post.author_id,post.author_name);const photo=post.images?.[0];return <li key={post.id}><Link href={"/community#post-"+post.id}>
                <Avatar name={author.name} url={author.url} size={36}/>
                <span>
                  <small><b>{author.name}</b> {relativeTime(post.created_at)}, {(POST_CATEGORIES[post.category]||"Publication").toLowerCase()}</small>
                  <span className="dash-feed-text">{post.body}</span>
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {photo&&<img src={photo} alt="" loading="lazy"/>}
              </Link></li>;})}
            </ul>:<p className="dash-none">Personne n’a encore publié. <Link href="/community?new=1">Écrire la première publication</Link></p>}
          </section>

          <section aria-labelledby="dash-news">
            <header className="dash-head"><h2 id="dash-news">Actualités</h2><Link href="/news">Toutes</Link></header>
            {(articles.data||[]).length>0?<ul className="dash-list">
              {(articles.data||[]).map(item=><li key={item.id}><Link href={"/news/"+item.slug}>
                <span><b>{item.title}</b>{item.excerpt&&<small>{item.excerpt}</small>}</span>
                {item.published_at&&<time dateTime={item.published_at}>{shortDate(item.published_at)}</time>}
              </Link></li>)}
            </ul>:<p className="dash-none">Aucun article publié.</p>}
          </section>

          {staff&&<section aria-labelledby="dash-tasks">
            <header className="dash-head"><h2 id="dash-tasks">Actions du Bureau</h2><Link href="/operations">Pilotage</Link></header>
            {activeTasks.length?<ul className="dash-list">
              {activeTasks.slice(0,5).map((task:any)=><li key={task.id}><Link href={"/operations/tasks/"+task.id}>
                <span><b>{task.title}</b><small>{task.due_on?"Échéance "+longDay(task.due_on):"Sans échéance"}, {Number(task.progress)||0} % fait</small></span>
                {taskPriority[task.priority]&&<span className={"badge priority-"+task.priority}>{taskPriority[task.priority]}</span>}
              </Link></li>)}
            </ul>:<p className="dash-none">Aucune action en cours.</p>}
          </section>}
        </div>

        <aside>
          <section aria-labelledby="dash-agenda">
            <header className="dash-head"><h2 id="dash-agenda">Agenda</h2><Link href="/agenda">Calendrier</Link></header>
            {agenda.length?<ul className="dash-dates">
              {agenda.map(item=>{const date=new Date(item.starts_at);return <li key={item.kind+"-"+item.id}><Link href="/agenda">
                <time dateTime={item.starts_at}><b>{date.toLocaleDateString("fr-FR",{day:"numeric",timeZone:TZ})}</b>{date.toLocaleDateString("fr-FR",{month:"short",timeZone:TZ})}</time>
                <span><b>{item.title}</b><small>{date.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",timeZone:TZ})}, {item.location||"lieu à confirmer"}</small></span>
              </Link></li>;})}
            </ul>:<p className="dash-none">Rien de prévu pour l’instant.</p>}
          </section>

          {birthdays.length>0&&<section aria-labelledby="dash-birthdays">
            <header className="dash-head"><h2 id="dash-birthdays">Anniversaires</h2></header>
            <ul className="dash-people">{birthdays.slice(0,5).map(b=>{const p=b.profile_id?birthdayPeople.get(b.profile_id):undefined;const self=b.profile_id===user.id;return <li key={b.member_id}>
              <Avatar name={b.full_name} url={p?.avatar_url||null} size={32} href={b.profile_id?`/people/${b.profile_id}`:undefined}/>
              <span><b>{self?"Vous":b.full_name}</b><small>{b.in_days===0?"Aujourd’hui":b.in_days===1?"Demain":new Date(Date.UTC(2000,b.month-1,b.day)).toLocaleDateString("fr-FR",{day:"numeric",month:"long",timeZone:"UTC"})}</small></span>
              {b.in_days===0&&!self&&b.profile_id&&<form action={startConversation}><input type="hidden" name="profile_id" value={b.profile_id}/><button className="button secondary">Souhaiter</button></form>}
            </li>;})}</ul>
          </section>}

          {openPolls.length>0&&<section aria-labelledby="dash-polls">
            <header className="dash-head"><h2 id="dash-polls">Sondages ouverts</h2></header>
            <ul className="dash-list">{openPolls.slice(0,3).map(p=><li key={p.id}><Link href={`/polls#poll-${p.id}`}><span><b>{p.question}</b></span><span className="dash-go">{voted.has(p.id)?"Résultats":"Voter"}</span></Link></li>)}</ul>
          </section>}

          <section aria-labelledby="dash-market">
            <header className="dash-head"><h2 id="dash-market">Marché</h2><Link href="/market">{listingCount>0?`${listingCount} annonce${listingCount>1?"s":""}`:"Ouvrir"}</Link></header>
            {products.length>0?<ul className="dash-list dash-market">
              {products.map(item=><li key={item.id}><Link href={"/market/"+item.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {item.images?.[0]&&<img src={item.images[0]} alt="" loading="lazy"/>}
                <span><b>{item.title}</b><small>{person(item.author_id,item.author_name).name}{item.status==="reserved"?", réservé":""}</small></span>
                <strong>{item.price==null?"À discuter":ariary(Number(item.price))}</strong>
              </Link></li>)}
            </ul>:<p className="dash-none">Aucune annonce. <Link href="/market?new=1">Déposer une annonce</Link></p>}
          </section>

          <nav aria-labelledby="dash-links">
            <header className="dash-head"><h2 id="dash-links">Raccourcis</h2></header>
            <ul className="dash-links">
              {shortcuts.map(([href,label,meta])=><li key={href}><Link href={href}>{label}</Link>{meta&&<small>{meta}</small>}</li>)}
            </ul>
          </nav>
        </aside>
      </div>

      {staff&&<section className="dash-tools" aria-labelledby="dash-tools">
        <header className="dash-head"><h2 id="dash-tools">{ROLE_MISSIONS[normalizeRole(role)].title}</h2></header>
        <p>{ROLE_MISSIONS[normalizeRole(role)].mission}</p>
        <ul>{toolsForRole(role).slice(0,8).map(tool=><li key={tool.href}><Link href={tool.href}><b>{tool.label}</b><small>{tool.desc}</small></Link></li>)}</ul>
      </section>}
    </section>
  );
}

export const metadata = { title: "Tableau de bord" };
