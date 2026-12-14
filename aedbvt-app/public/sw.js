const STATIC_CACHE="aedbvt-static-v3";
const PAGES_CACHE="aedbvt-pages-v1";
const OFFLINE_URL="/offline";
const OFFLINE_FLAG="/__aedbvt-offline-pages";
const PRECACHE=[OFFLINE_URL,"/aedbvt-logo.webp","/icons/icon-192.png","/icons/icon-96.png"];
const KEEP=[STATIC_CACHE,PAGES_CACHE];

// Pages publiques : toujours gardées pour le hors connexion.
const PUBLIC_PAGES=[/^\/$/,/^\/association$/,/^\/news(\/[^/]+)?$/,/^\/events$/,/^\/soutiens$/];
// Pages membres : seulement si le membre l'a choisi dans Mon espace. Jamais finances, membres, admin.
const MEMBER_PAGES=[/^\/dashboard$/,/^\/agenda$/,/^\/announcements$/,/^\/me\/card$/,/^\/polls$/,/^\/entraide$/];

self.addEventListener("install",(event)=>{
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache)=>cache.addAll(PRECACHE)).then(()=>self.skipWaiting())
  );
});

self.addEventListener("activate",(event)=>{
  event.waitUntil(
    caches.keys().then((keys)=>Promise.all(keys.filter((key)=>!KEEP.includes(key)).map((key)=>caches.delete(key))))
      .then(()=>self.clients.claim())
  );
});

async function memberPagesAllowed(){
  const cache=await caches.open(PAGES_CACHE);
  return Boolean(await cache.match(OFFLINE_FLAG));
}

async function navigate(request,url){
  const isPublic=PUBLIC_PAGES.some((re)=>re.test(url.pathname));
  const isMember=!isPublic&&MEMBER_PAGES.some((re)=>re.test(url.pathname));
  const cacheKey=url.origin+url.pathname;
  try{
    const response=await fetch(request);
    // On ne garde que les vraies pages (pas les redirections vers la connexion).
    if(response.ok&&!response.redirected&&(isPublic||(isMember&&await memberPagesAllowed()))){
      const copy=response.clone();
      caches.open(PAGES_CACHE).then((cache)=>cache.put(cacheKey,copy));
    }
    return response;
  }catch{
    if(isPublic||isMember){
      const cache=await caches.open(PAGES_CACHE);
      const saved=await cache.match(cacheKey);
      if(saved&&(isPublic||await memberPagesAllowed())) return saved;
    }
    return (await caches.match(OFFLINE_URL))||Response.error();
  }
}

self.addEventListener("fetch",(event)=>{
  const request=event.request;
  if(request.method!=="GET") return;

  const url=new URL(request.url);
  if(url.origin!==self.location.origin) return;

  if(request.mode==="navigate"){
    event.respondWith(navigate(request,url));
    return;
  }

  const safeStatic=
    url.pathname.startsWith("/_next/static/") ||
    url.pathname==="/aedbvt-logo.webp" ||
    url.pathname.startsWith("/icons/");

  if(safeStatic){
    event.respondWith(
      caches.match(request).then((cached)=>{
        if(cached) return cached;
        return fetch(request).then((response)=>{
          if(response.ok){
            const copy=response.clone();
            caches.open(STATIC_CACHE).then((cache)=>cache.put(request,copy));
          }
          return response;
        });
      })
    );
  }
});

self.addEventListener("push",(event)=>{
  let data={};
  try{ data=event.data?event.data.json():{}; }catch{ data={body:event.data?.text()||""}; }

  const title=data.title||"AEDBVT";
  const options={
    body:data.body||"Nouvelle notification",
    icon:data.icon||"/icons/icon-192.png",
    badge:data.badge||"/aedbvt-logo.webp",
    tag:data.tag||"aedbvt",
    data:{url:data.url||"/notifications"},
    renotify:true,
  };

  event.waitUntil(self.registration.showNotification(title,options));
});

self.addEventListener("notificationclick",(event)=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||"/notifications",self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({type:"window",includeUncontrolled:true}).then((clients)=>{
      for(const client of clients){
        if(client.url===target&&"focus" in client) return client.focus();
      }
      return self.clients.openWindow?self.clients.openWindow(target):undefined;
    })
  );
});
