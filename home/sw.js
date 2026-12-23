const {prefix,version,files}={"prefix":"beam-panel-","version":"874d5e96d40fd297c7f8","files":["/home/","/home/manifest.webmanifest","/home/beam-home-180.png","/home/beam-home-192.png","/home/beam-home-512.png","/ui/luci-go.js","/ui/luci.wasm","/home/58e1f87cc501f4b5/panel.js","/home/58e1f87cc501f4b5/home.css","/home/58e1f87cc501f4b5/logo.svg","/home/58e1f87cc501f4b5/rc06.svg"]};
// Only the exact public build assets. Never intercept API, device or viewer requests.
const name=prefix+version;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(name);
 await cache.addAll(files.map(path=>new Request(path,{credentials:'omit',redirect:'error',cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==name)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(u.origin!==location.origin||u.search||e.request.method!=='GET'||!files.includes(u.pathname))return;
 e.respondWith(caches.open(name).then(async c=>(await c.match(u.pathname))||fetch(e.request)));
});
