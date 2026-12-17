// This origin hosts only the emulator. Never forward LuCI or RPC traffic off-device.
self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// The browser may suspend the service worker between clicks. Store only
// temporary routing IDs, never VM contents, cookies, or individual requests.
const registry = caches.open("lab-routing-v1");
async function bind(key, value) {
  const store = await registry;
  await store.put("/_routes/" + key, new Response(JSON.stringify(value)));
}
async function lookup(key) {
  if (!key) return;
  const entry = await (await registry).match("/_routes/" + key);
  return entry?.json();
}
async function clean(owner) {
  const store = await registry;
  const alive = new Set((await clients.matchAll()).map((c) => c.id));
  for (const key of await store.keys()) {
    const entry = await store.match(key);
    if (!entry) continue;
    const route = await entry.json();
    if (!alive.has(route.owner) || route.owner === owner)
      await store.delete(key);
  }
}
self.onmessage = (e) => {
  if (e.source.frameType !== "top-level") return;
  const owner = e.source.id;
  if (e.data.init)
    e.waitUntil(
      (async () => {
        await clean(owner);
        await bind(e.data.init, { owner, session: e.data.init });
        e.ports[0].postMessage(true);
      })(),
    );
  if (e.data.stop) e.waitUntil(clean(owner));
};
self.onfetch = (e) => {
  const req = e.request,
    u = new URL(req.url);
  if (u.origin !== location.origin) return e.respondWith(Response.error());
  if (!/^\/(cgi-bin|luci-static|ubus|luci)(\/|$)/.test(u.pathname)) return;
  e.respondWith(
    serve(e, u).catch(
      () => new Response("Session unavailable", { status: 503 }),
    ),
  );
};
async function serve(e, u) {
  const req = e.request;
  const id = u.searchParams.get("vm");
  const route =
    (await lookup(e.clientId)) ||
    (await lookup(e.replacesClientId)) ||
    (await lookup(id));
  if (!route)
    return new Response("Open the router from the lab", { status: 410 });
  if (id) u.searchParams.delete("vm");
  const client = await clients.get(route.owner);
  if (!client) return new Response("Stopped", { status: 410 });
  if (e.resultingClientId) await bind(e.resultingClientId, route);
  const ch = new MessageChannel();
  const body = await req.arrayBuffer();
  const reply = new Promise((resolve, reject) => {
    const timer = setTimeout(reject, 35000);
    ch.port1.onmessage = (m) => {
      clearTimeout(timer);
      resolve(m.data);
    };
  });
  client.postMessage(
    {
      session: route.session,
      url: u.pathname + u.search,
      body,
      method: req.method,
      type: req.headers.get("Content-Type") || "",
    },
    [ch.port2, body],
  );
  const r = await reply;
  const headers = new Headers(r.headers);
  headers.set("Cache-Control", "no-store");
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; form-action 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'",
  );
  return new Response([204, 304].includes(r.status) ? null : r.body, {
    status: r.status,
    headers,
  });
}
