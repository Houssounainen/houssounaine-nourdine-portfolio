import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/access";
import { PageIcon } from "@/components/manage/page-icon";
import { searchEverything, type SearchResult } from "@/lib/admin-search";

export default async function GlobalSearchPage({
  searchParams,
}:{searchParams:Promise<{q?:string}>}){
  const params=await searchParams;
  const query=(params.q||"").trim().slice(0,80);

  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if (!user) redirect("/login");
  const {data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(!can(profile?.role,"staff")) notFound();

  const results:SearchResult[]=query.length>=2?await searchEverything(supabase,profile?.role,query,12):[];
  const grouped=new Map<string,SearchResult[]>();
  results.forEach((result)=>grouped.set(result.kind,[...(grouped.get(result.kind)||[]),result]));

  return <section className="page">
    <header className="page-header"><div><PageIcon href="/search"/><h1>Recherche</h1></div><span className="status-pill">{query?results.length+(results.length>1?" résultats":" résultat"):"Bureau"}</span></header>

    <form className="panel global-search-form" method="get">
      <label><span className="sr-only">Rechercher dans AEDBVT</span><input name="q" defaultValue={query} minLength={2} placeholder="Membre, réglage, facture, reçu, publication, article, livre…" autoFocus/></label>
      <button className="button primary">Rechercher</button>
    </form>

    {!query&&<div className="panel empty-state mg-empty-auto">Saisissez au moins deux caractères : un nom, un numéro de membre, de facture ou de reçu, un réglage, un titre…</div>}
    {query&&query.length<2&&<div className="error-box">Saisissez au moins deux caractères.</div>}
    {query.length>=2&&!results.length&&<div className="panel empty-state mg-empty-auto">Aucun résultat trouvé pour « {query} ».</div>}

    <div className="global-search-results">
      {[...grouped.entries()].map(([kind,items])=><article className="panel" key={kind}>
        <div className="panel-head"><div><span className="eyebrow">{kind}</span><h2>{items.length} {Number(items.length)>1?"résultats":"résultat"}</h2></div></div>
        <div className="global-search-list">{items.map((item,index)=><Link href={item.href} key={item.href+"-"+index}><span className="badge">{item.kind}</span><div><b>{item.title}</b><small>{item.meta||"AEDBVT"}</small></div><span>›</span></Link>)}</div>
      </article>)}
    </div>
  </section>;
}

export const metadata = { title: "Recherche" };
