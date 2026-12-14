"use client";

import { useMemo, useState } from "react";

type ImportRow={
  member_number?:string;
  full_name:string;
  village:string;
  program?:string;
  study_level?:string;
  phone?:string;
  email?:string;
  joined_at?:string;
  status?:string;
};

type ParsedRow=ImportRow&{_line:number;_errors:string[]};

const aliases:Record<string,keyof ImportRow>={
  "numero":"member_number",
  "n°":"member_number",
  "numéro":"member_number",
  "member_number":"member_number",
  "nom":"full_name",
  "nom complet":"full_name",
  "full_name":"full_name",
  "village":"village",
  "filiere":"program",
  "filière":"program",
  "program":"program",
  "niveau":"study_level",
  "study_level":"study_level",
  "telephone":"phone",
  "téléphone":"phone",
  "phone":"phone",
  "email":"email",
  "e-mail":"email",
  "date adhesion":"joined_at",
  "date adhésion":"joined_at",
  "joined_at":"joined_at",
  "statut":"status",
  "status":"status",
};

function normalizeHeader(value:string){
  return value.trim().toLocaleLowerCase("fr").split(" ").filter(Boolean).join(" ");
}

function parseCsv(text:string){
  const newlineIndex=text.indexOf("\n");
  const firstLine=(newlineIndex>=0?text.slice(0,newlineIndex):text).replace(/\r$/,"");
  const delimiters=[";",",","\t"];
  const delimiter=delimiters
    .map((candidate)=>({candidate,count:firstLine.split(candidate).length-1}))
    .sort((a,b)=>b.count-a.count)[0]?.candidate||";";

  const rows:string[][]=[];
  let row:string[]=[];
  let cell="";
  let quoted=false;

  for(let i=0;i<text.length;i++){
    const char=text[i];

    if(char==='"'){
      if(quoted&&text[i+1]==='"'){
        cell+='"';
        i++;
      }else{
        quoted=!quoted;
      }
      continue;
    }

    if(char===delimiter&&!quoted){
      row.push(cell);
      cell="";
      continue;
    }

    if((char==="\n"||char==="\r")&&!quoted){
      if(char==="\r"&&text[i+1]==="\n") i++;
      row.push(cell);
      cell="";
      if(row.some((value)=>value.trim()!=="")) rows.push(row);
      row=[];
      continue;
    }

    cell+=char;
  }

  row.push(cell);
  if(row.some((value)=>value.trim()!=="")) rows.push(row);
  return rows;
}

function validEmail(value:string){
  const at=value.indexOf("@");
  const dot=value.lastIndexOf(".");
  return at>0&&dot>at+1&&dot<value.length-1&&!value.includes(" ");
}

function validIsoDate(value:string){
  const parts=value.split("-");
  if(parts.length!==3) return false;
  const [year,month,day]=parts.map(Number);
  if(!Number.isInteger(year)||!Number.isInteger(month)||!Number.isInteger(day)) return false;
  if(year<1900||month<1||month>12||day<1||day>31) return false;
  const date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
}

function validateRow(row:ImportRow,line:number):ParsedRow{
  const errors:string[]=[];
  const village=row.village?.trim()||"";
  const status=(row.status||"active").trim().toLowerCase();

  if(!row.full_name?.trim()) errors.push("Nom complet requis");
  if(!["Darsalama","Bandrani-Vouani"].includes(village)) errors.push("Village invalide");
  if(!["pending","active","inactive"].includes(status)) errors.push("Statut invalide");
  if(row.email&&!validEmail(row.email.trim())) errors.push("Email invalide");
  if(row.joined_at&&!validIsoDate(row.joined_at.trim())) errors.push("Date attendue : YYYY-MM-DD");

  return {
    ...row,
    full_name:row.full_name?.trim()||"",
    village,
    email:row.email?.trim().toLowerCase()||"",
    status,
    _line:line,
    _errors:errors,
  };
}

export function MemberImportWizard(){
  const [rows,setRows]=useState<ParsedRow[]>([]);
  const [fileName,setFileName]=useState("");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<{inserted:number;skipped:number;invalid:number;details?:string[]}|null>(null);
  const [error,setError]=useState("");

  const valid=useMemo(()=>rows.filter((row)=>row._errors.length===0),[rows]);
  const invalid=rows.length-valid.length;

  async function readFile(file:File){
    setResult(null);
    setError("");
    setFileName(file.name);

    const text=(await file.text()).replace(/^\uFEFF/,"");
    const matrix=parseCsv(text);
    if(matrix.length<2){
      setRows([]);
      setError("Le fichier doit contenir une ligne d’en-têtes et au moins un membre.");
      return;
    }

    const keys=matrix[0].map((header)=>aliases[normalizeHeader(header)]||null);
    if(!keys.includes("full_name")||!keys.includes("village")){
      setRows([]);
      setError("Colonnes obligatoires absentes : nom complet et village.");
      return;
    }

    const parsed=matrix.slice(1).map((values,index)=>{
      const row:Partial<ImportRow>={};
      keys.forEach((key,i)=>{
        if(key) row[key]=values[i]?.trim()||"";
      });
      return validateRow(row as ImportRow,index+2);
    });
    setRows(parsed);
  }

  function downloadTemplate(){
    const content="\uFEFFnumero;nom complet;village;filière;niveau;téléphone;email;date adhésion;statut\n;Exemple Membre;Darsalama;Licence Gestion;L3;0320000000;exemple@email.com;2026-09-01;active\n";
    const blob=new Blob([content],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url;
    anchor.download="modele-import-membres-aedbvt.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function submit(){
    if(!valid.length||invalid>0) return;

    setBusy(true);
    setError("");
    setResult(null);

    try{
      const response=await fetch("/api/import/members",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({rows:valid.map(({_line,_errors,...row})=>row)}),
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Import impossible");
      setResult(data);
    }catch(err:any){
      setError(err?.message||"Import impossible");
    }finally{
      setBusy(false);
    }
  }

  return <div className="import-wizard">
    <div className="panel import-controls">
      <div>
        <span className="eyebrow">Étape 1</span>
        <h2>Choisir un fichier CSV</h2>
        <p>Les colonnes obligatoires sont <b>nom complet</b> et <b>village</b>. Aucun membre existant ne sera écrasé.</p>
      </div>

      <div className="import-actions">
        <label className="button primary import-file">
          Choisir un CSV
          <input type="file" accept=".csv,text/csv" onChange={(event)=>event.target.files?.[0]&&readFile(event.target.files[0])}/>
        </label>
        <button className="button secondary" type="button" onClick={downloadTemplate}>Télécharger le modèle</button>
      </div>

      {fileName&&<small>Fichier : {fileName}</small>}
      {error&&<div className="import-error">{error}</div>}
    </div>

    {rows.length>0&&<div className="panel">
      <div className="panel-head">
        <div><span className="eyebrow">Étape 2</span><h2>Prévisualisation</h2></div>
        <span className="status-pill">{valid.length} {Number(valid.length)>1?"valides":"valide"} · {invalid} {Number(invalid)>1?"erreurs":"erreur"}</span>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Ligne</th><th>Nom</th><th>Village</th><th>Filière</th><th>Email</th><th>Statut</th><th>Validation</th></tr></thead>
          <tbody>
            {rows.slice(0,100).map((row)=><tr key={row._line}>
              <td>{row._line}</td>
              <td><b>{row.full_name||"—"}</b></td>
              <td>{row.village||"—"}</td>
              <td>{row.program||"—"}</td>
              <td>{row.email||"—"}</td>
              <td>{row.status||"active"}</td>
              <td>{row._errors.length
                ?<span className="badge import-invalid">{row._errors.join(" · ")}</span>
                :<span className="badge ok">Valide</span>}</td>
            </tr>)}
          </tbody>
        </table>
      </div>

      {rows.length>100&&<p className="form-hint">Aperçu limité aux 100 premières lignes. {rows.length} lignes seront traitées.</p>}

      <div className="import-submit">
        <button className="button primary" disabled={busy||invalid>0||!valid.length} onClick={submit}>
          {busy?"Import en cours…":"Importer "+valid.length+(valid.length>1?" membres":" membre")}
        </button>
        {invalid>0&&<small>Corrigez les lignes invalides avant l’import.</small>}
      </div>
    </div>}

    {result&&<div className="panel import-result">
      <span className="eyebrow">Résultat</span>
      <h2>Import terminé</h2>
      <div className="import-result-stats">
        <span><b>{result.inserted}</b><small>{Number(result.inserted)>1?"ajoutés":"ajouté"}</small></span>
        <span><b>{result.skipped}</b><small>{Number(result.skipped)>1?"doublons ignorés":"doublon ignoré"}</small></span>
        <span><b>{result.invalid}</b><small>{Number(result.invalid)>1?"invalides":"invalide"}</small></span>
      </div>
      {result.details?.length?<details><summary>Voir les détails</summary><ul>{result.details.map((detail,index)=><li key={index}>{detail}</li>)}</ul></details>:null}
      <a className="button secondary" href="/members">Retour au registre</a>
    </div>}
  </div>;
}
