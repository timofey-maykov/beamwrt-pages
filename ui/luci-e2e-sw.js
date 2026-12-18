// Protected LuCI (E2E TZ v1.0, level A): Service Worker maps requests under
// /ui/luci-e2e/<sid>/... to the page that owns the TLS 1.3 channel. The SW
// only carries request/response objects over BroadcastChannel; the TLS work,
// cookie jar and auth all happen in the page. The SW never stores content.
const PREFIX = "/ui/luci-e2e/";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const enc = (u8) => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (u.origin !== self.location.origin || !u.pathname.startsWith(PREFIX)) return; // normal network
  event.respondWith(handle(event.request, u));
});

async function handle(req, u) {
  const rest = u.pathname.slice(PREFIX.length);
  const i = rest.indexOf("/");
  if (i < 0) return new Response("bad session", { status: 400 });
  const sid = rest.slice(0, i);
  if (!/^[a-f0-9]{32}$/.test(sid)) return new Response("bad session", { status: 400 });
  const path = "/" + rest.slice(i + 1) + u.search;
  const reqHeaders = {};
  req.headers.forEach((v, k) => { reqHeaders[k] = v; });
  let body = "";
  if (!["GET", "HEAD"].includes(req.method)) body = enc(new Uint8Array(await req.arrayBuffer()));
  const bc = new BroadcastChannel("luci-e2e-" + sid);
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()) + Date.now());
  const reply = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 60000);
    bc.onmessage = (m) => {
      if (m.data && m.data.type === "res" && m.data.id === id) { clearTimeout(timer); resolve(m.data); }
    };
    bc.postMessage({ type: "req", id, method: req.method, path, headers: reqHeaders, body });
  });
  bc.close();
  if (!reply) return new Response("luci channel timeout", { status: 504 });
  const headers = new Headers(reply.headers || {});
  headers.set("referrer-policy", "no-referrer");
  headers.set("cache-control", "no-store");
  const bytes = reply.body ? dec(reply.body) : null;
  return new Response([204, 304].includes(reply.status) ? null : bytes, { status: reply.status || 502, headers });
}
