import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/access";
import { searchEverything } from "@/lib/admin-search";

/** Suggestions de la barre de recherche du bureau (accueil). Réservé au staff. */
export async function GET(request:Request){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:"Non autorisé"},{status:401});
  const {data:profile}=await supabase.from("profiles").select("role,active").eq("id",user.id).single();
  if(!profile||profile.active===false||!can(profile.role,"staff")) return NextResponse.json({error:"Accès refusé"},{status:403});

  const query=(new URL(request.url).searchParams.get("q")||"").slice(0,80);
  const results=await searchEverything(supabase,profile.role,query,4);
  return NextResponse.json({results:results.slice(0,24)},{headers:{"Cache-Control":"private, no-store"}});
}
