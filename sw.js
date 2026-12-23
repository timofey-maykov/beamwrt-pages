const current="beam-web-0669e7ce2268371e", files=["index.html","manifest.webmanifest","stable.json","assets/beam-192.png","assets/beam-512.png","assets/cyrillic.woff2","assets/latin.woff2","assets/login.jpg","assets/logo.svg","assets/luci-bootstrap.jpg","assets/luci-footstrap.jpg","assets/luci-maofan.jpg","assets/luci-material.jpg","assets/luci-openwrt-2020.jpg","assets/luci-openwrt.jpg","assets/luci-volna-dark.jpg","assets/luci-volna-logout.jpg","assets/luci-volna-wireless.jpg","assets/luci-volna.jpg","assets/moons.jpg","assets/murka-bowl.webp","assets/murka-reach.webp","assets/murka.webp","assets/nimbus-dark.webp","assets/nimbus-light.webp","assets/nimbus-oled.webp","assets/nimbus-search.webp","assets/overview.jpg","assets/rc06.svg","assets/router-archerax55.svg","assets/router-ax3.svg","assets/router-ax3000t.svg","assets/router-ax3pro.svg","assets/router-be3600.svg","assets/router-be6500.svg","assets/traveller.jpg","assets/vantage.jpg","assets/wireless.jpg","home/index.html","ui/app.css?v=6c646edc4c4db2be","ui/app.js?v=41592acef00d0706","ui/luci-go.js","ui/luci.wasm","home/58e1f87cc501f4b5/home.css","home/58e1f87cc501f4b5/logo.svg","home/58e1f87cc501f4b5/panel.js","home/58e1f87cc501f4b5/rc06.svg","ui/reader-rc06-ru.json","ui/reader-rc06-en.json","ui/reader-rc06-zh.json"];
const path = (f) => new URL(f, self.registration.scope).href;
const core = new Set(files.map(path));
// The SOS guide and local profile reader are compiled into the app bundle.
const essential = files.filter(f => f === "index.html" || f.startsWith("ui/app.") || f.startsWith("home/"));
let filling;
async function warmExtras() {
  const cache = await caches.open(current);
  const saved = new Set((await cache.keys()).map(r => r.url));
  const queue = files.filter(f => !saved.has(path(f)) && !essential.includes(f));
  queue.sort((a,b) => Number(b.startsWith("ui/reader-")) - Number(a.startsWith("ui/reader-")));
  async function next() {
    while (queue.length) {
      const url = path(queue.shift());
      // Failure is local to one file. Retry missing entries on the next visit.
      try {
        await cache.add(new Request(url,{cache:"no-cache", priority:"low",signal:AbortSignal.timeout(12000)}));
      } catch {}
    }
  }
  await Promise.all([next(),next()]);
}
self.addEventListener("message", e => {
  if (e.data !== "warm-offline") return;
  filling ??= warmExtras().finally(()=>{filling=null;});
  e.waitUntil(filling);
});
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(current);
      await cache.addAll(
        essential.map((f) => new Request(path(f), { cache: f.includes("?v=") ? "default" : "reload", priority: "low" })),
      );
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("beam-web-") && key !== current)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin !== location.origin) return;
  // Only serve immutable, matching revisions directly. Release and profile
  // data always go to the network first. Never mix scripts across builds.
  if ((u.search.startsWith("?v=") || u.href.startsWith(path("home/")) && u.href !== path("home/index.html")) && core.has(u.href)) {
    e.respondWith(caches.open(current).then(async cache =>
      (await cache.match(req)) || fetch(req)));
    return;
  }
  u.search = "";
  u.hash = "";
  const key = u.href === self.registration.scope ? path("index.html") : u.href===path("home/")?path("home/index.html"):u.href;
  if (!core.has(key)) return;
  e.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        if (res.ok || res.status < 500) return res;
      } catch {}
      return (
        (await (await caches.open(current)).match(key)) || Response.error()
      );
    })(),
  );
});
self.addEventListener("push", (e) => {
  const { v, lang, reason, kind, topic, rid, thread, from, preview } = e.data.json();
  if(!["ru","en","zh"].includes(lang))return;
  if(reason==="inbox"){
    const sender=from==="support"?{ru:"Поддержка",en:"Support",zh:"支持"}[lang]:from==="guest"?{ru:"Гость",en:"Guest",zh:"访客"}[lang]:typeof from==="string"?from.replace(/^@/,""):from;
    const detailed=typeof sender==="string" && typeof preview==="string" && preview.length>0;
    const body=detailed?preview:{ru:"У вас новые сообщения",en:"You have new messages",zh:"您有新消息"}[lang];
    e.waitUntil(self.registration.showNotification(detailed?sender+" · Beam WRT":"Beam WRT",{tag:"beam-inbox",icon:path("assets/beam-192.png"),body,data:{lang,reason,thread}}));
    return;
  }
  if(reason==="fixes"){
    const body={ru:"Для вашего роутера доступны исправления",en:"Fixes are available for your router",zh:"您的路由器有可用修复"}[lang];
    e.waitUntil(self.registration.showNotification("Beam WRT",{tag:"beam-fixes",icon:path("assets/beam-192.png"),body,data:{lang,reason}}));
    return;
  }
  if (["mentions","replies","followed"].includes(reason) && ["talk","idea"].includes(kind) &&
      Number.isSafeInteger(topic) && topic>0 && Number.isSafeInteger(rid) && rid>=0) {
    const body=(reason==="mentions" ?
      {ru:"Вас упомянули или процитировали",en:"Someone mentioned or quoted you",zh:"有人提及或引用了你"} :
      {ru:"Новый ответ в теме",en:"New reply in a topic",zh:"主题有新回复"})[lang];
    e.waitUntil(self.registration.showNotification("Beam WRT",{
      tag:"beam-topic-"+topic,icon:path("assets/beam-192.png"),body,data:{lang,kind,topic,rid}
    }));
    return;
  }
  if (!/^\d+\.\d+\.\d+$/.test(v)) return;
  e.waitUntil(
    self.registration.showNotification("Beam WRT " + v, {
      tag: "beam-release",
      icon: path("assets/beam-192.png"),
      body:
        lang === "ru"
          ? "Вышла стабильная версия. Посмотреть изменения"
          : lang === "zh"
            ? "新稳定版已发布，查看更新内容"
            : "Stable release available. See changes",
      data: lang,
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const d=e.notification.data;
  if(d?.reason==="inbox" && ["ru","en","zh"].includes(d.lang)){
    e.waitUntil(self.clients.openWindow(path("./?lang="+d.lang+"#inbox"+(/^[a-f0-9-]{36}$/.test(d.thread)?"/"+d.thread:""))));
    return;
  }
  if(d?.reason==="fixes" && ["ru","en","zh"].includes(d.lang)){
    e.waitUntil(self.clients.openWindow(path("./?lang="+d.lang+"#fixes")));
    return;
  }
  if(d && typeof d==="object" && ["talk","idea"].includes(d.kind) && Number.isSafeInteger(d.topic) && Number.isSafeInteger(d.rid)){
    e.waitUntil(self.clients.openWindow(path("./?lang="+encodeURIComponent(d.lang)+"#community/"+d.kind+"/"+d.topic+"/0/"+d.rid)));
    return;
  }
  e.waitUntil(
    self.clients.openWindow(
      path("./?lang=" + encodeURIComponent(e.notification.data) + "#releases"),
    ),
  );
});
