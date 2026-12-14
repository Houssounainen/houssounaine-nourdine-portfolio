import { notFound } from "next/navigation";
import { getAccessContext } from "@/lib/server-access";
import { getPublicSettings } from "@/lib/public-settings";
import { getSignatories } from "@/lib/official-documents";
import { getBrandAssets } from "@/lib/brand-assets";
import { getMemberCardData, type MemberCardMember } from "@/lib/member-card";
import { MemberCardPrint } from "@/components/member-card-print";

export const dynamic = "force-dynamic";

export default async function MemberCardAdminPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAccessContext("members_manage");
  if (!context.allowed) notFound();
  const { supabase } = context;
  const { data: member } = await supabase.from("members").select("id,full_name,member_number,village,program,study_level,status,joined_at,photo_path,profile_id,verification_token").eq("id", id).maybeSingle();
  if (!member) notFound();
  const [data, settings, [president], brand] = await Promise.all([
    getMemberCardData(supabase, member as MemberCardMember),
    getPublicSettings(),
    getSignatories(supabase, [{ slug: "president", title: "Le Président" }]),
    getBrandAssets(supabase),
  ]);
  return <MemberCardPrint data={data} settings={settings} presidentName={president.name} signatureUrl={brand.signatureUrls.president} stampUrl={brand.stampUrl} backHref={"/members/" + member.id} backLabel={member.full_name}/>;
}

export const metadata = { title: "Carte de membre" };
