// Protected LuCI over the E2E TLS 1.3 channel (LuCI E2E TZ v1.0, level A).
// The page owns the WASM TLS client (pin = router cert SHA-256 from local
// LuCI), relay send/poll loops and the cookie jar in memory. A Service Worker
// maps /ui/luci-e2e/<sid>/... requests here via BroadcastChannel.
// The broker only carries opaque TLS bytes; no HTML/HTTP path is sent there.
const API = "https://api.beamwrt.cc/site/remote";
const PREFIX = "/ui/luci-e2e/";

async function apiCall(action, data) {
  const r = await fetch(API, {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
    signal: AbortSignal.timeout(90000),
  });
  let json = {}; try { json = await r.json(); } catch {}
  return { ...json, status: r.status };
}
const enc = (u8) => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let wasmReady;
function loadWasm() {
  wasmReady ??= (async () => {
    await new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "/ui/luci-go.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
    const go = new globalThis.Go();
    const res = await fetch("/ui/luci.wasm");
    if (!res.ok) throw new Error("luci wasm unavailable");
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), go.importObject);
    void go.run(instance);
  })().catch((e) => { wasmReady = undefined; throw e; });
  return wasmReady;
}

function flatten(h) {
  const out = {};
  for (const [k, v] of Object.entries(h || {})) out[k] = Array.isArray(v) ? v.join(", ") : String(v);
  return out;
}

// Exported for tests: absolute LuCI paths must stay inside the session prefix.
export function rewriteLuciText(s, sid) {
  const p = PREFIX + sid;
  for (const root of ["/luci-static/", "/cgi-bin/", "/ubus/"]) s = s.split(root).join(p + root);
  return s
    .split('"/ubus"').join('"' + p + '/ubus"')
    .split("'/ubus'").join("'" + p + "/ubus'")
    .split("url(/ubus").join("url(" + p + "/ubus");
}

function showLuciNotice(t, message, identityFailure) {
  const dialog = document.createElement("dialog");
  dialog.className = "brm-luci-notice";
  const heading = document.createElement("h2");
  heading.textContent = identityFailure
    ? t("LuCI · Проверка не пройдена", "LuCI · Verification failed", "LuCI · 验证失败")
    : t("LuCI · Соединение закрыто", "LuCI · Connection closed", "LuCI · 连接已关闭");
  dialog.setAttribute("aria-label", heading.textContent);
  const text = document.createElement("p");
  text.textContent = identityFailure
    ? t("Сертификат роутера отсутствует или его отпечаток не совпадает. Подключение остановлено.",
        "The router certificate is missing or its fingerprint does not match. The connection was stopped.",
        "路由器证书缺失或指纹不匹配。连接已停止。")
    : message;
  dialog.append(heading, text);
  if (identityFailure) {
    dialog.setAttribute("role", "alertdialog");
    const hint = document.createElement("p");
    hint.className = "brm-luci-check";
    hint.textContent = t("В локальной LuCI откройте «Система → Удалённое управление». Сверьте отпечаток сертификата LuCI. У SSH отдельный отпечаток.",
      "In local LuCI, open System → Remote access. Check the LuCI certificate fingerprint. SSH has a separate fingerprint.",
      "在本地 LuCI 中打开系统 → 远程管理，核对 LuCI 证书指纹。SSH 使用不同的指纹。");
    dialog.append(hint);
  }
  const close = document.createElement("button");
  close.className = "btn";
  close.type = "button";
  close.textContent = t("Закрыть", "Close", "关闭");
  close.onclick = () => dialog.close();
  dialog.append(close);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

export async function openLuciE2E(t, d) {
  const pin = prompt(t("Введите отпечаток защищённой LuCI из локальной LuCI (Система → Удалённое управление):", "Enter the protected LuCI fingerprint from local LuCI (System → Remote access):", "请输入本地 LuCI（系统 → 远程管理）中的受保护 LuCI 指纹："));
  if (!pin) return;
  const pin2 = pin.trim();
  if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin2)) {
    alert(t("Нужен отпечаток вида SHA256:…", "A SHA256:… fingerprint is required", "需要 SHA256:… 格式的指纹"));
    return;
  }
  // Refuse to create a session until the expected handler is active.
  const unavailable = t("Защищённый режим LuCI недоступен. Откройте LuCI в локальной сети.",
    "Protected LuCI is unavailable. Use local LuCI.", "受保护的 LuCI 不可用，请使用本地 LuCI。");
  const expected = new URL("/ui/luci-e2e-sw.js", location.origin).href;
  const active = reg => reg.active?.scriptURL === expected && reg.active.state === "activated";
  let registration;
  try {
    registration = await navigator.serviceWorker.register(expected, { scope: "/ui/" });
    // First registration may resolve while installation is still in progress.
    const candidate = registration.installing || registration.waiting || registration.active;
    if (!active(registration) && candidate?.scriptURL === expected &&
        ["installing","installed","activating"].includes(candidate.state)) {
      await new Promise(resolve => {
        const finish = () => {
          clearTimeout(timer);
          candidate.removeEventListener("statechange", check);
          resolve();
        };
        const check = () => {
          if (candidate.state === "activated" || candidate.state === "redundant") finish();
        };
        const timer = setTimeout(finish, 8000);
        candidate.addEventListener("statechange", check);
        check();
      });
    }
    if (!active(registration) || typeof BroadcastChannel !== "function") throw Error();
    await loadWasm();
    if (typeof globalThis.beamLuCI !== "function") throw Error();
  } catch {
    alert(unavailable);
    return;
  }
  let r = await apiCall("open", { id: d.id, kind: "luci" });
  if (r.confirm === "required") {
    const {confirmOwner} = await import("./owner-confirm.js");
    r = await confirmOwner(t,r,apiCall);
    if (!r) return null;
  }
  if (!r.sid || r.status !== 200) { alert(t("Не удалось открыть сеанс: ", "Could not open the session: ", "无法打开会话：") + (r.error || r.status)); return; }
  const sid = r.sid, ticket = r.ticket;

  let bc;
  try {
    if (!active(registration)) throw Error();
    bc = new BroadcastChannel("luci-e2e-" + sid);
  } catch {
    apiCall("close", { sid }).catch(() => {});
    alert(unavailable);
    return;
  }
  const overlay = document.createElement("div");
  overlay.className = "brm-console";
  const head = document.createElement("div");
  head.className = "brm-console-head";
  const title = document.createElement("strong");
  title.textContent = t("LuCI · защищённое соединение", "LuCI · protected connection", "LuCI · 受保护连接");
  const status = document.createElement("span");
  status.textContent = t("Проверка устройства…", "Checking the device…", "正在检查设备…");
  const close = document.createElement("button");
  close.className = "btn"; close.type = "button";
  close.textContent = t("Закрыть", "Close", "关闭");
  head.append(title, status, close);
  overlay.append(head);
  document.body.append(overlay);

  let closed = false, cfg = null;
  const jar = new Map();
  const pending = new Map();
  let reqId = 0, chain = Promise.resolve();

  const end = (msg, identityFailure = false) => {
    if (closed) return;
    closed = true;
    overlay.remove();
    try { cfg?.stop?.(); } catch {}
    apiCall("close", { sid }).catch(() => {});
    jar.clear();
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
    bc.close();
    frame?.remove();
    if (msg || identityFailure) showLuciNotice(t, msg, identityFailure);
  };
  close.onclick = () => end();

  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts allow-forms");
  frame.style.cssText = "width:100%;height:75vh;border:0;background:#fff";
  frame.dataset.src = PREFIX + sid + "/cgi-bin/luci/";

  bc.onmessage = async (ev) => {
    const m = ev.data;
    if (!m || m.type !== "req" || closed) return;
    try {
      const hdrs = {};
      for (const [k, v] of Object.entries(m.headers || {})) {
        const lk = k.toLowerCase();
        if (["cookie", "host", "origin", "referer"].includes(lk)) continue;
        hdrs[k] = v;
      }
      if (jar.size) hdrs["Cookie"] = [...jar].map(([k, v]) => k + "=" + v).join("; ");
      if (!cfg.request) { bc.postMessage({ type: "res", id: m.id, status: 303, headers: {}, body: "" }); return; }
      const id = String(++reqId);
      const p = new Promise((resolve) => pending.set(id, resolve));
      const body = m.body ? dec(m.body) : new Uint8Array(0);
      cfg.request(id, m.method, m.path, JSON.stringify(hdrs), body);
      const res = await p;
      if (closed) return;
      bc.postMessage({ type: "res", id: m.id, ...res });
    } catch { bc.postMessage({ type: "res", id: m.id, status: 502, headers: {}, body: "" }); }
  };

  const onResponse = (id, st, headersJson, body) => {
    const resolve = pending.get(id); pending.delete(id);
    if (!resolve) return;
    let h = {}; try { h = JSON.parse(headersJson || "{}"); } catch {}
    for (const sc of h["Set-Cookie"] || []) {
      const kv = String(sc).split(";")[0], i = kv.indexOf("=");
      if (i > 0) jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
    }
    delete h["Set-Cookie"];
    let bytes = body instanceof Uint8Array ? body : new Uint8Array(body || []);
    const ct = String((h["Content-Type"] || [""])[0] || "");
    if (/text\/html|text\/css|javascript|ecmascript|svg|json|xml/i.test(ct))
      bytes = new TextEncoder().encode(rewriteLuciText(new TextDecoder().decode(bytes), sid));
    const loc = h["Location"] || h["location"];
    if (loc && loc[0] && loc[0].startsWith("/") && !loc[0].startsWith(PREFIX))
      h["Location"] = [PREFIX + sid + loc[0]];
    resolve({ status: st, headers: flatten(h), body: enc(bytes) });
  };

  cfg = {
    pin: pin2,
    state(s) {
      if (closed) return;
      if (s === "ready") {
        if (!active(registration)) { end(unavailable); return; }
        status.textContent = t("Защищённое соединение", "Protected connection", "受保护的连接");
        frame.src = frame.dataset.src;
        overlay.append(frame);
      } else if (s === "pin") {
        end(null, true);
      } else {
        end(t("Связь прервана.", "Connection lost.", "连接已中断。"));
      }
    },
    response(id, st, headers, body) { onResponse(id, st, headers, body); },
    packet(u8) {
      const data = enc(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8));
      chain = chain.then(async () => { if (!closed) await apiCall("send", { sid, ticket, data }); }).catch(() => {});
    },
  };
  try { globalThis.beamLuCI(cfg); } catch { end(unavailable); return; }

  (async () => {
    while (!closed) {
      const p = await apiCall("poll", { sid, ticket }).catch(() => null);
      if (closed) break;
      if (!p) { await wait(1500); continue; }
      if (p.status === 403 || p.status === 404 || p.status === 410) { end(t("Сеанс закрыт или недоступен.", "Session closed or unavailable.", "会话已关闭或不可用。")); break; }
      if (p.closed) { end(t("Сеанс завершён.", "Session ended.", "会话已结束。")); break; }
      for (const f of p.frames || []) if (cfg.feed) cfg.feed(dec(f));
    }
  })();
}
