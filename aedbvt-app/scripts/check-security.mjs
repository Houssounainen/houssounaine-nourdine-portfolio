// Garde-fous issus de la revue de sécurité du 24 décembre 2026 : ce script échoue si l’un d’eux disparaît.
import fs from "node:fs";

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

const migration=read("supabase/migrations/036_revue_securite.sql");
expect(migration.includes("and p.active"),"036 : current_member_id doit exclure les comptes suspendus.");
expect(migration.includes("drop policy if exists assembly_proxies_self_insert"),"036 : les procurations passent uniquement par set_my_proxy.");
expect(migration.includes("for update;"),"036 : verrou sur la cotisation pendant la validation d’un paiement.");
expect(!/revoke execute on function public\.refresh_member_due/.test(migration),"036 : refresh_member_due doit rester exécutable par les triggers de paiement.");

if(errors.length){
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("Security checks passed.");
