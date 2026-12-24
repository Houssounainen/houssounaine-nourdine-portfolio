import { redirect } from "next/navigation";
import "@/app/s-social.css";
import "@/app/s-shop.css";
import "@/app/s-documents.css";
import "@/app/brand-screens.css";
import "@/app/spaces.css";
import { AppShell } from "@/components/app-shell";
import { LiveRefresh } from "@/components/live-refresh";
import { OfflineBanner } from "@/components/data-saver";
import { bootstrapAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await bootstrapAdmin(user);

  const [{data:profile},{count:unreadCount},{count:unreadMessages}]=await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("internal_notifications").select("*",{count:"exact",head:true}).eq("recipient_id",user.id).is("read_at",null),
    // Règles de la base : seuls les messages des conversations du membre sont comptés.
    supabase.from("direct_messages").select("id",{count:"exact",head:true}).neq("author_id",user.id).is("read_at",null),
  ]);

  if(!profile) redirect("/access-denied?reason=profile");
  if(profile.active===false) redirect("/access-denied?reason=suspended");

  await supabase.rpc("mark_my_account_activated");

  return <AppShell profile={profile} unreadNotifications={unreadCount||0} unreadMessages={unreadMessages||0}><LiveRefresh userId={user.id}/><OfflineBanner userId={user.id}/>{children}</AppShell>;
}
