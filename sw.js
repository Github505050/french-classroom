// French Classroom PWA: cache the app shell, fetch updated lessons first.
const CACHE_NAME = 'mon-francais-shell-v86';
const CORE = ['./', './index.html', './learning-core.js', './foundations.js', './teacher-dashboard.js', './teacher-test-submissions.js', './classroom-tests.js', './classroom-results.js', './classroom-notifications.js', './classroom-notifications.css', './teacher-announcements.js', './classroom-results.css', './test-uploads.js', './tests.json', './supabase-config.json', './teacher-dashboard.css', './classroom-polish.css', './app-mobile.css', './vocabulary-library.css', './assets/french-student.svg', './assets/paris-sky.svg', './config.json', './weeks/week1.json', './weeks/week2.json', './weeks/week3.json', './weeks/week4.json', './weeks/week5.json', './listening.json', './stories.json', './announcements.json', './audio/manifest.json', './firebase-auth.js', './firebase-config.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
const VERSIONED = ["./teacher-dashboard.css?v=20261204-console","./classroom-results.css?v=20261116-file-clear-v1","./classroom-polish.css?v=20261023-home-v16","./app-mobile.css?v=20261115-fixed-nav-v33","./vocabulary-library.css?v=20261023-vocab-design-v2","./classroom-notifications.css?v=20261115-details-v5","./classroom-tests.js?v=20261215-official-only-v1","./classroom-results.js?v=20261116-corrected-v2","./classroom-notifications.js?v=20261116-push-diagnostics-v1","./teacher-announcements.js?v=20261118-results-template","./teacher-test-submissions.js?v=20261204-console","./test-uploads.js?v=20261116-push-diagnostics-v1","./teacher-dashboard.js?v=20261225-methodology-v2","./firebase-auth.js?v=20261205-reliability","./learning-core.js?v=20261205-reliability","./foundations.js"];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(async cache => {
    // Required shell files must be present before the new worker takes over.
    const configResponse=await fetch('./config.json',{cache:'reload'});
    if(!configResponse.ok)throw Error('Cannot prepare classroom configuration');
    const config=await configResponse.json();
    const weeks=Array.isArray(config.weeks)?config.weeks.filter(x=>typeof x==='string'&&/^weeks\/week\d+\.json$/.test(x)).map(x=>'./'+x):[];
    const required=[...new Set([...CORE.filter(x=>!/^\.\/weeks\/week\d+\.json$/.test(x)),...VERSIONED,...weeks])];
    await Promise.all(required.map(url=>cache.add(new Request(url,{cache:'reload'}))));
    // Activate the updated shell promptly so stale CSS cannot persist after publishing.
    await self.skipWaiting();
  }));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mon-francais-shell-') && k !== CACHE_NAME).map(k => caches.delete(k)))), self.clients.claim()]));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.status === 200 && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        try{await cache.put(request, response.clone())}catch{} // Storage pressure must not break a successful network response.
      }
      return response;
    } catch (error) {
      const cache=await caches.open(CACHE_NAME);
      const cached=await cache.match(request,{ignoreSearch:request.mode==='navigate'});
      if (cached) return cached;
      if (request.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});

/* Phone push: a real visible notification, not silent background processing. */
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let msg={};
  try{msg=event.data?event.data.json():{}}catch{msg={}}
  const allowed=['home','tests','myresults'];
  const section=allowed.includes(msg.destination)?msg.destination:'home';
  const notice=String(msg.tag||'').slice(0,140);
  const url=new URL('./?notice='+encodeURIComponent(notice)+'#classroom=section='+section,self.registration.scope).href;
  const title=String(msg.title||'Mon Espace Français').slice(0,110);
  const body=String(msg.body||'You have a new classroom update.').slice(0,200);
  await self.registration.showNotification(title,{
   body,icon:new URL('./icons/icon-192.png',self.registration.scope).href,
   badge:new URL('./icons/icon-192.png',self.registration.scope).href,
   tag:String(msg.tag||'classroom-update').slice(0,140),
   renotify:true, silent:false, vibrate:[160,80,160],
   data:{url},timestamp:Date.now()
  });
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clients)client.postMessage({type:'classroom-push-received'});
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const target=event.notification.data?.url||new URL('./',self.registration.scope).href;
  const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const page=list.find(c=>c.url.startsWith(self.registration.scope))||list[0];
  if(page){try{await page.navigate(target)}catch{}await page.focus();return}
  await self.clients.openWindow(target);
 })());
});
