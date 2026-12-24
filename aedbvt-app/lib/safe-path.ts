/**
 * Garde uniquement un chemin interne à l’application (jamais un autre site).
 * Le navigateur lit « /\evil.com » ou « /<tab>/evil.com » comme « //evil.com » : on analyse donc
 * l’adresse comme le ferait le navigateur et on refuse tout ce qui change de site.
 */
export function safeInternalPath(value:unknown,fallback:string){
  const raw=String(value??"");
  if(!raw||raw.length>300||!raw.startsWith("/")) return fallback;
  if(/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  try{
    const base="https://interne.invalid";
    const url=new URL(raw,base);
    if(url.origin!==base) return fallback;
    return url.pathname+url.search+url.hash;
  }catch{
    return fallback;
  }
}
