import Link from "next/link";
import { login } from "./actions";
import { PasswordInput } from "@/components/password-input";
import { SubmitButton } from "@/components/submit-button";
import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Connexion" };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; password?: string; verified?: string; next?: string }> }) {
  const query = await searchParams;
  return (
    <AuthShell title="Connexion" intro={<p>Accès réservé aux membres de l’association.</p>}
      foot={<div className="auth-x-foot"><Link className="button" href="/join">Demander l’adhésion</Link>Pas encore membre ? L’accès est ouvert après validation par le Bureau, avec le mot de passe choisi lors de la demande.</div>}>
      {query.password==="updated"&&<div className="success-box">Mot de passe enregistré. Vous pouvez vous connecter.</div>}
      {query.verified==="1"&&<div className="success-box">Adresse email confirmée. L’accès sera ouvert après l’approbation de votre demande.</div>}
      {query.error==="config"?<div className="error-box" role="alert">La connexion est momentanément indisponible. Réessayez plus tard.</div>:query.error==="pending"?<div className="notice" role="status">Votre demande d’adhésion n’a pas encore été approuvée. <Link href="/application-status">Suivre la demande</Link></div>:query.error==="inactif"?<div className="notice" role="status">Votre compte n’est pas actif pour le moment : soit votre adhésion attend encore la validation du Bureau (<Link href="/application-status">suivre la demande</Link>), soit l’accès a été suspendu. Dans ce cas, contactez le Bureau.</div>:query.error&&<div className="error-box" role="alert">Email ou mot de passe incorrect.</div>}
      {query.next&&!query.error&&<div className="notice" role="status">Connectez-vous pour continuer.</div>}
      <form action={login} className="form-stack auth-x-form">
        {query.next&&<input type="hidden" name="next" value={query.next.slice(0,300)}/>}
        <label htmlFor="login-email">Email<input id="login-email" required name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="prenom.nom@exemple.com"/></label>
        <div className="password-label" style={{display:"grid",gap:6}}>
          <div className="signin-row"><label htmlFor="login-password" style={{fontSize:13,fontWeight:500}}>Mot de passe</label><Link href="/forgot-password">Mot de passe oublié ?</Link></div>
          <PasswordInput id="login-password" required name="password" autoComplete="current-password"/>
        </div>
        <SubmitButton>Se connecter</SubmitButton>
      </form>
    </AuthShell>
  );
}
