const current="beam-web-513bfcb38a1a18c7", files=["index.html","manifest.webmanifest","stable.json","assets/beam-192.png","assets/beam-512.png","assets/catalog.png","assets/cyrillic.woff2","assets/latin.woff2","assets/login.jpg","assets/logo.svg","assets/luci-bootstrap.jpg","assets/luci-footstrap.jpg","assets/luci-maofan.jpg","assets/luci-material.jpg","assets/luci-openwrt-2020.jpg","assets/luci-openwrt.jpg","assets/moons.jpg","assets/nimbus-dark.webp","assets/nimbus-light.webp","assets/nimbus-oled.webp","assets/nimbus-search.webp","assets/overview.jpg","assets/rc06.svg","assets/share-en.jpg","assets/share-ru.jpg","assets/share-zh.jpg","assets/traveller.jpg","assets/wireless.jpg","ui/academy.css","ui/academy.js","ui/admin.js","ui/alerts.js","ui/app.css","ui/app.js","ui/bb.js","ui/beam.js","ui/bootstrap.css","ui/builder.css","ui/builder.js","ui/classic-demo.css","ui/classic-menu.js","ui/collections.js","ui/community.js","ui/demo.css","ui/demo.js","ui/diag.css","ui/diag.js","ui/editor.js","ui/entry.js","ui/forum-live.js","ui/forum-pages.js","ui/forum-profile.js","ui/forum-read.js","ui/hub.css","ui/hub.js","ui/image-job.js","ui/installs.js","ui/media.js","ui/member.js","ui/model-requests.js","ui/moderation.js","ui/network.js","ui/owner.js","ui/package-labels.js","ui/pages.css","ui/pages.js","ui/paired.js","ui/password.js","ui/polls.js","ui/privacy.js","ui/profile.js","ui/profiles-local.js","ui/profiles-mibib.js","ui/profiles.css","ui/profiles.js","ui/project.js","ui/reader.css","ui/reader.js","ui/ready-images.js","ui/signin.js","ui/site-path.js","ui/social.js","ui/store.css","ui/store.js","ui/support.css","ui/support.js","ui/theme-list.js","ui/theme-preview.js","ui/wizard.css","ui/wizard.js","ui/reader-rc06-ru.json","ui/reader-rc06-en.json","ui/reader-rc06-zh.json"];
const path = (f) => new URL(f, self.registration.scope).href;
const core = new Set(files.map(path));
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(current);
      await cache.addAll(
        files.map((f) => new Request(path(f), { cache: "reload", priority: "low" })),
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
  u.search = "";
  u.hash = "";
  const key = u.href === self.registration.scope ? path("index.html") : u.href;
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
  const { v, lang, reason, kind, topic, rid } = e.data.json();
  if(!["ru","en","zh"].includes(lang))return;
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
