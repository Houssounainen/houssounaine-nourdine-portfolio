"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BREACHED_PASSWORD_MESSAGE, isPasswordBreached } from "@/lib/password-breach";

export type ApplicationFormValues={
  full_name:string;
  village:string;
  phone:string;
  email:string;
  program:string;
  study_level:string;
  motivation:string;
  consent:boolean;
};

export type MembershipApplicationState={
  ok:boolean;
  error?:string;
  reference?:string;
  token?:string;
  /** Saisie renvoyée en cas d’erreur, pour que le candidat n’ait pas à tout retaper (jamais le mot de passe). */
  values?:ApplicationFormValues;
};

export async function submitMembershipApplication(
  previousState:MembershipApplicationState,
  formData:FormData
):Promise<MembershipApplicationState>{
  const result=await submitApplication(previousState,formData);
  if(result.ok) return result;
  const field=(name:string,max:number)=>String(formData.get(name)||"").slice(0,max);
  return {...result,values:{
    full_name:field("full_name",120),
    village:field("village",60),
    phone:field("phone",40),
    email:field("email",180),
    program:field("program",120),
    study_level:field("study_level",80),
    motivation:field("motivation",1200),
    consent:formData.get("consent")==="on",
  }};
}

async function submitApplication(
  _previousState:MembershipApplicationState,
  formData:FormData
):Promise<MembershipApplicationState>{
  const honeypot=String(formData.get("website")||"").trim();
  if(honeypot) return {ok:true};

  const startedAt=Number(formData.get("started_at")||0);
  const elapsed=Date.now()-startedAt;
  // L’heure vient du téléphone : on ne bloque que les envois quasi immédiats (robots), sans exiger
  // que l’horloge du téléphone soit juste.
  if(!startedAt||(elapsed>=0&&elapsed<1500)){
    return {ok:false,error:"Le formulaire a expiré. Rechargez la page puis réessayez."};
  }

  const fullName=String(formData.get("full_name")||"").trim();
  const village=String(formData.get("village")||"");
  const program=String(formData.get("program")||"").trim();
  const studyLevel=String(formData.get("study_level")||"").trim();
  const phone=String(formData.get("phone")||"").trim();
  const email=String(formData.get("email")||"").trim().toLowerCase();
  const motivation=String(formData.get("motivation")||"").trim();
  const password=String(formData.get("password")||"");
  const confirmPassword=String(formData.get("confirm_password")||"");
  const consent=formData.get("consent")==="on";

  if(fullName.length<3||fullName.length>120) return {ok:false,error:"Vérifiez votre nom complet."};
  if(!["Darsalama","Bandrani-Vouani"].includes(village)) return {ok:false,error:"Sélectionnez votre village."};
  if(phone.length<6||phone.length>40) return {ok:false,error:"Vérifiez votre numéro de téléphone."};
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>180) return {ok:false,error:"Adresse email invalide."};
  if(program.length>120||studyLevel.length>80||motivation.length>1200) return {ok:false,error:"Un des champs dépasse la longueur autorisée."};
  if(password.length<10) return {ok:false,error:"Choisissez un mot de passe d’au moins 10 caractères."};
  if(password!==confirmPassword) return {ok:false,error:"Les deux mots de passe ne correspondent pas."};
  if(!consent) return {ok:false,error:"Votre consentement est requis pour déposer la candidature."};
  if(await isPasswordBreached(password)) return {ok:false,error:BREACHED_PASSWORD_MESSAGE};

  if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY){
    return {ok:false,error:"Le dépôt de candidature est temporairement indisponible pendant la configuration du service sécurisé."};
  }

  const admin=createAdminClient();
  if(!admin){
    return {ok:false,error:"Le service de création de compte est temporairement indisponible."};
  }

  const supabase=await createClient();
  const {data,error}=await supabase.rpc("submit_membership_application",{
    p_full_name:fullName,
    p_village:village,
    p_program:program,
    p_study_level:studyLevel,
    p_phone:phone,
    p_email:email,
    p_motivation:motivation,
    p_consent:consent,
  });

  if(error){
    const message=error.message||"";
    if(message.includes("numéro de téléphone")) return {ok:false,error:"Une candidature est déjà en cours avec ce numéro de téléphone."};
    if(message.includes("déjà en cours")) return {ok:false,error:"Une candidature est déjà en cours avec cette adresse email."};
    if(message.includes("adhésion active")) return {ok:false,error:"Cette adresse email est déjà liée à une adhésion active."};
    return {ok:false,error:"La candidature n’a pas pu être enregistrée. Vérifiez les informations puis réessayez."};
  }

  const result=data?.[0];
  if(!result?.reference||!result?.public_token){
    return {ok:false,error:"La candidature n’a pas pu être finalisée."};
  }

  const {data:authData,error:authError}=await admin.auth.admin.createUser({
    email,
    password,
    email_confirm:false,
    user_metadata:{
      full_name:fullName,
      application_pending:true,
      application_reference:result.reference,
    },
  });

  if(authError||!authData.user){
    await admin.from("membership_applications").delete().eq("reference",result.reference); // au mieux : ne bloque pas l’action principale

    const code=(authError as {code?:string}|null)?.code||"";
    const message=authError?.message?.toLowerCase()||"";

    if(code==="email_exists"||code==="user_already_exists"||message.includes("already")||message.includes("registered")||message.includes("exists")){
      return {ok:false,error:"Un compte existe déjà avec cette adresse email. Utilisez la connexion ou « Mot de passe oublié »."};
    }
    if(code==="weak_password"){
      return {ok:false,error:"Le mot de passe ne respecte pas les exigences de sécurité. Choisissez un mot de passe plus fort."};
    }
    if(code==="email_address_invalid"||message.includes("invalid email")){
      return {ok:false,error:"Le format de l’adresse email n’est pas reconnu. Vérifiez uniquement les espaces ou caractères saisis."};
    }

    return {ok:false,error:"Le compte de connexion n’a pas pu être préparé. Réessayez dans quelques instants."};
  }

  await admin.from("profiles")
    .update({active:false,full_name:fullName})
    .eq("id",authData.user.id);

  return {
    ok:true,
    reference:result.reference,
    token:result.public_token,
  };
}
