type Client = { from: (table: string) => any; rpc: (fn: string, args?: Record<string, unknown>) => any };

export type PollView = {
  id: string; question: string; details: string | null; multiple: boolean; closes_at: string | null; closed_at: string | null; created_at: string;
  open: boolean; voters: number; myChoices: string[];
  options: { id: string; label: string; votes: number; pct: number }[];
};

/** Sondages avec totaux (vote secret : les noms des votants ne sont jamais lus). */
export async function getPolls(supabase: Client, userId: string, limit = 30): Promise<{ polls: PollView[]; ready: boolean }> {
  const { data: polls, error } = await supabase.from("polls").select("id,question,details,multiple,closes_at,closed_at,created_at").order("created_at", { ascending: false }).limit(limit);
  if (error) return { polls: [], ready: false };
  const ids = (polls || []).map((p: { id: string }) => p.id);
  if (!ids.length) return { polls: [], ready: true };
  const [{ data: options }, { data: results }, { data: mine }] = await Promise.all([
    supabase.from("poll_options").select("id,poll_id,label,position").in("poll_id", ids).order("position"),
    supabase.rpc("poll_results"),
    supabase.from("poll_votes").select("poll_id,option_id").eq("voter_id", userId).in("poll_id", ids),
  ]);
  const votes = new Map<string, number>();
  const voters = new Map<string, number>();
  for (const r of results || []) { votes.set(r.option_id, Number(r.votes)); voters.set(r.poll_id, Number(r.voters)); }
  const now = Date.now();
  return {
    ready: true,
    polls: (polls || []).map((p: any) => {
      const own = (options || []).filter((o: any) => o.poll_id === p.id);
      // Choix multiples : le pourcentage se lit « part des votants ayant coché ce choix ».
      const total = p.multiple ? (voters.get(p.id) || 0) : own.reduce((sum: number, o: any) => sum + (votes.get(o.id) || 0), 0);
      return {
        ...p,
        open: !p.closed_at && (!p.closes_at || new Date(p.closes_at).getTime() > now),
        voters: voters.get(p.id) || 0,
        myChoices: (mine || []).filter((v: any) => v.poll_id === p.id).map((v: any) => v.option_id),
        options: own.map((o: any) => ({ id: o.id, label: o.label, votes: votes.get(o.id) || 0, pct: total ? Math.round((votes.get(o.id) || 0) / total * 100) : 0 })),
      };
    }),
  };
}
