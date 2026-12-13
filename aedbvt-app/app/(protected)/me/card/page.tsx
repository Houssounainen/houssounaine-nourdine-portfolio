import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPublicSettings } from "@/lib/public-settings";
import { getSignatories } from "@/lib/official-documents";
import { getMemberCardData, type MemberCardMember } from "@/lib/member-card";
import { MemberCardPrint } from "@/components/member-card-print";

export const dynamic = "force-dynamic";

export default async function MyCardPrintPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: member } = await supabase.from("members").select("id,full_name,member_number,village,program,study_level,status,joined_at,photo_path,profile_id,verification_token").eq("profile_id", user.id).maybeSingle();
  if (!member) redirect("/me");
  const [data, settings, [president]] = await Promise.all([
    getMemberCardData(supabase, member as MemberCardMember),
    getPublicSettings(),
    getSignatories(supabase, [{ slug: "president", title: "Le Président" }]),
  ]);
  return <MemberCardPrint data={data} settings={settings} presidentName={president.name} backHref="/me#carte" backLabel="Mon espace"/>;
}
