import QRCode from "qrcode";
import { normalizeRole, ROLE_LABELS } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";

type Client = { from: (table: string) => any; storage: { from: (bucket: string) => any } };

export type MemberCardMember = {
  id: string;
  full_name: string;
  member_number: string | null;
  village: string | null;
  program: string | null;
  study_level: string | null;
  status: string;
  joined_at: string | null;
  photo_path: string | null;
  profile_id: string | null;
  verification_token: string | null;
};

export type MemberCardData = {
  member: MemberCardMember;
  photoUrl: string | null;
  qr: string;
  verificationUrl: string;
  roleLabel: string;
  position: string | null;
  validUntil: string | null;
  duesUpToDate: boolean;
};

/** Rassemble ce que la carte de membre affiche : photo, QR de vérification, rôle, poste au Bureau et validité. */
export async function getMemberCardData(supabase: Client, member: MemberCardMember): Promise<MemberCardData> {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const verificationUrl = appUrl + "/verify/member/" + (member.verification_token || "");

  const [photo, profile, positions, dues] = await Promise.all([
    member.photo_path ? supabase.storage.from("identity-photos").createSignedUrl(member.photo_path, 3600) : Promise.resolve({ data: null }),
    member.profile_id ? supabase.from("profiles").select("role").eq("id", member.profile_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("organization_positions").select("title,sort_order").eq("member_id", member.id).eq("active", true).order("sort_order").limit(1),
    supabase.from("member_dues_overview").select("ends_on,cycle_status,balance").eq("member_id", member.id).order("starts_on", { ascending: false }).limit(3),
  ]);

  // La photo posée par le secrétariat est rangée dans son dossier : le membre ne peut pas la lire lui-même.
  // La fiche ayant déjà été lue avec ses droits, le serveur signe le lien de sa propre photo.
  let photoUrl: string | null = photo.data?.signedUrl || null;
  if (!photoUrl && member.photo_path) {
    const admin = createAdminClient();
    const signed = admin ? await admin.storage.from("identity-photos").createSignedUrl(member.photo_path, 3600) : null;
    photoUrl = signed?.data?.signedUrl || null;
  }

  const qr = await QRCode.toDataURL(verificationUrl, { width: 260, margin: 1, errorCorrectionLevel: "M", color: { dark: "#07162f", light: "#ffffff" } });
  const rows = (dues.data || []) as { ends_on: string; cycle_status: string; balance: number }[];
  const current = rows.find(row => row.cycle_status === "open") || rows[0] || null;
  const role = normalizeRole(profile.data?.role);

  return {
    member,
    photoUrl,
    qr,
    verificationUrl,
    roleLabel: role === "membre" ? "Membre" : ROLE_LABELS[role],
    position: positions.data?.[0]?.title || null,
    validUntil: current?.ends_on || null,
    duesUpToDate: current ? Number(current.balance || 0) === 0 : false,
  };
}
