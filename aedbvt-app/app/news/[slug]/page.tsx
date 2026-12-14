import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ShareButton } from "@/components/share-button";
import { createClient } from "@/lib/supabase/server";
import { publishDueArticles } from "@/lib/article-publishing";
import { PublicNav } from "@/components/public-nav";
import { withCovers } from "@/lib/format";
import { PublicFooter } from "@/components/public-footer";

export const dynamic="force-dynamic";

export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
  const {slug}=await params;
  const supabase=await createClient();
  const {data:rows}=await supabase.rpc("get_public_article",{p_slug:slug});
  const row=rows?.[0];
  if(!row) return { title:"Actualité introuvable" };
  const article=(await withCovers(supabase,[row]))[0];
  const description=(article.excerpt||article.body||"").replace(/\s+/g," ").trim().slice(0,160)||undefined;
  return {
    title:article.title,
    description,
    openGraph:{ type:"article", title:article.title, description, url:"/news/"+slug, ...(article.cover_url?{images:[{url:article.cover_url}]}:{}) },
  };
}

export default async function ArticlePage({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;
  await publishDueArticles();

  const supabase=await createClient();
  const {data:rows}=await supabase.rpc("get_public_article",{p_slug:slug});
  const article=rows?.[0]?(await withCovers(supabase,[rows[0]]))[0]:null;
  if(!article) notFound();

  return <main id="contenu">
    <PublicNav/>
    <section className="page article-page">
      <Link className="back-link" href="/news">← Actualités</Link>
      <article>
        <p className="article-page-meta">{article.category||"Actualité"}{article.published_at?" · "+new Date(article.published_at).toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"Indian/Antananarivo"}):""}</p>
        <h1>{article.title}</h1>
        {article.excerpt&&<p className="article-page-lead">{article.excerpt}</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {article.cover_url&&<img className="article-page-cover" src={article.cover_url} alt=""/>}
        <div className="article-page-body">{article.body}</div>
        <p className="article-share"><ShareButton title={article.title} text={`${article.title} · AEDBVT`} url={"/news/"+slug} label="Partager l’article" className="button primary"/></p>
      </article>
    </section>
    <PublicFooter/>
  </main>;
}
