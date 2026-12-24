// Garde-fous issus de la revue de sécurité du 24 décembre 2026 : ce script échoue si l’un d’eux disparaît.
import fs from "node:fs";
import path from "node:path";

const read=(file)=>fs.readFileSync(file,"utf8");
const errors=[];
const expect=(condition,message)=>{ if(!condition) errors.push(message); };

const onboarding=read("lib/member-onboarding.ts");
expect(onboarding.includes("profile.role!==\"membre\""),"member-onboarding : un compte du Bureau ne doit jamais être rattaché à une fiche.");
expect(onboarding.includes("last_sign_in_at"),"member-onboarding : pas de lien de mot de passe pour un compte déjà utilisé.");
expect(!/update\(\{\s*full_name:input\.fullName,\s*active:true,\s*\}\)/.test(onboarding),"member-onboarding : un compte suspendu ne doit pas être réactivé.");

const cron=read("app/api/cron/daily/route.ts");
expect(cron.includes("if (!secret ||"),"cron/daily : la tâche doit refuser tout appel si CRON_SECRET manque.");

const push=read("app/api/push/subscription/route.ts");
expect(push.includes("isPushServiceEndpoint(endpoint)"),"push/subscription : l’adresse d’abonnement doit être un service push connu.");

const imports=read("app/api/import/members/route.ts");
expect(!imports.includes("[^\\\\s@]"),"import/members : expressions régulières doublement échappées.");

for(const file of ["app/login/actions.ts","app/auth/complete/page.tsx"]){
  expect(read(file).includes("safeInternalPath"),file+" : la redirection après connexion doit passer par safeInternalPath.");
}
const safePath=read("lib/safe-path.ts");
expect(safePath.includes("url.origin!==base"),"safe-path : l’origine doit être comparée.");

for(const file of ["app/join/actions.ts","app/update-password/actions.ts"]){
  expect(read(file).includes("isPasswordBreached"),file+" : les mots de passe présents dans des fuites doivent être refusés.");
}

const governance=read("app/(protected)/governance/actions.ts");
expect((governance.match(/redirect\(back\+"\?vote="/g)||[]).length>=2,"governance : chaque vote doit renvoyer un résultat au membre.");

const migration=read("supabase/migrations/037_revue_securite.sql");
expect(migration.includes("and p.active"),"037 : current_member_id doit exclure les comptes suspendus.");
expect(migration.includes("drop policy if exists assembly_proxies_self_insert"),"037 : les procurations passent uniquement par set_my_proxy.");
expect(migration.includes("for update;"),"037 : verrou sur la cotisation pendant la validation d’un paiement.");
expect(!/revoke execute on function public\.refresh_member_due/.test(migration),"037 : refresh_member_due doit rester exécutable par les triggers de paiement.");

// Suite de la revue : erreurs visibles, heure de Madagascar, MVola, votes et procurations.
const walk=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  const full=path.join(dir,entry.name);
  if(entry.isDirectory()) return entry.name==="node_modules"||entry.name.startsWith(".")?[]:walk(full);
  return /\.(ts|tsx)$/.test(entry.name)?[full]:[];
});
const code=[...walk("app"),...walk("components"),...walk("lib")];

const sheet=read("components/sheet.tsx");
expect(!/setTimeout\(\(\) => \{ setOpen\(false\); if \(successMessage\)/.test(sheet),"sheet : le panneau ne doit plus annoncer « Enregistré » avant la réponse du serveur.");
expect(sheet.includes("onReset"),"sheet : la réussite se lit sur la remise à zéro du formulaire par React.");
expect(read("components/toaster.tsx").includes("params.get(\"echec\")"),"toaster : les messages ?echec= doivent s’afficher en rouge.");
expect(read("lib/action-feedback.ts").includes("export async function must"),"action-feedback : must() doit exister.");

for(const file of code.filter(f=>f.endsWith("actions.ts"))){
  const text=read(file);
  // Seules restent permises les écritures « au mieux » (journal, notification), marquées sur leur ligne.
  const unchecked=(text.match(/^\s*await (?:supabase|admin|db)\.(?:from\([^)]*\)\.(?:insert|update|upsert|delete)|rpc)\b.*$/gm)||[]).filter(line=>!line.includes("au mieux"));
  if(unchecked.length) errors.push(file+" : écriture dont l’échec n’est pas vérifié ("+unchecked.length+"). Utilisez must(…).");
}

for(const file of code){
  const text=read(file);
  if(/new Date\(\)\.toISOString\(\)\.slice\(0, ?10\)/.test(text)&&!file.endsWith("lib/format.ts")&&!file.includes("games")) errors.push(file+" : date du jour en UTC, utilisez todayIso().");
  for(const m of text.matchAll(/new Date\((?:[^()]|\([^()]*\))*\)\.toLocale(?:Date|Time)?String\("fr-FR"\)/g)) errors.push(file+" : date affichée sans fuseau de Madagascar : "+m[0].slice(0,60));
}

const pay=read("app/(protected)/pay/actions.ts");
expect(pay.includes("MVOLA_REQUEST_4"),"pay : un délai dépassé chez MVola ne doit pas marquer le paiement comme échoué.");

const live=read("components/live-refresh.tsx");
expect(live.includes("maxWait")&&live.includes("jitter"),"live-refresh : regroupement des mises à jour avec attente maximale et délai au hasard.");

const m038=read("supabase/migrations/038_votes_procurations_jeux.sql");
expect(m038.includes("create trigger guard_candidate_change"),"038 : candidatures figées pendant le vote.");
expect(m038.includes("max_held"),"038 : nombre de procurations par mandataire limité.");
expect(m038.includes("z_guard_game_score"),"038 : scores de jeux limités par jour.");

if(errors.length){
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("Security checks passed.");
