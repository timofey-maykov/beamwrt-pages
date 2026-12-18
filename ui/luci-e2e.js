import {luciPinDialog,rememberPin} from "./fingerprints.js";
// TLS and the cookie jar stay in the profile. LuCI renders on a dedicated origin.
const API = "https://api.beamwrt.cc/site/remote";
const VIEW = "https://beamwrt-luci-view.pages.dev";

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

async function prepareView(overlay) {
  if (VIEW === location.origin || !navigator.serviceWorker) throw Error();
  const frame = document.createElement("iframe");
  frame.title = "LuCI";
  frame.referrerPolicy = "no-referrer";
  // The separate origin permits worker interception without sharing the profile origin.
  frame.sandbox = "allow-scripts allow-forms allow-same-origin";
  frame.style.cssText = "width:100%;height:100%;border:0;background:#101319";
  const {port1,port2} = new MessageChannel();
  try {
    await new Promise((resolve,reject) => {
      const timer = setTimeout(reject,15000);
      port1.onmessage = e => {
        clearTimeout(timer);
        if (e.data?.type === "ready") resolve();
        else reject();
      };
      frame.onload = () => {
        frame.onload = null;
        frame.contentWindow.postMessage("view-v1",VIEW,[port2]);
      };
      frame.src = VIEW + "/";
      overlay.append(frame);
      document.body.append(overlay);
    });
    return port1;
  } catch {
    port1.close();
    overlay.remove();
    throw Error();
  }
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
  const choice=await luciPinDialog(t,d.id);
  if(choice)return connectLuci(t,d,choice);
}
async function connectLuci(t,d,choice){
  const pin2=choice.pin;
  // Refuse to create a session until the expected handler is active.
  const unavailable = t("Защищённый режим LuCI недоступен. Откройте LuCI в локальной сети.",
    "Protected LuCI is unavailable. Use local LuCI.", "受保护的 LuCI 不可用，请使用本地 LuCI。");
  const overlay = document.createElement("div");
  overlay.className = "brm-console";
  overlay.style.display = "none";
  let bc, r;
  try {
    bc = await prepareView(overlay);
    await loadWasm();
    if (typeof globalThis.beamLuCI !== "function") throw Error();
    r = await apiCall("open", { id: d.id, kind: "luci" });
    if (r.confirm === "required") {
      const {confirmOwner} = await import("./owner-confirm.js");
      r = await confirmOwner(t,r,apiCall);
      if (!r) return null;
    }
    if (!r.sid || r.status !== 200) {
      alert(t("Не удалось открыть сеанс: ", "Could not open the session: ", "无法打开会话：") + (r.error || r.status));
      return;
    }
  } catch {
    r = null;
    alert(unavailable);
    return;
  } finally {
    if (!r?.sid || r.status !== 200) {
      bc?.close();
      overlay.remove();
    }
  }
  const {sid,ticket} = r;
  const frame = overlay.querySelector("iframe");
  frame.style.visibility = "hidden";
  const failed = t("Страница LuCI не загрузилась. Откройте LuCI в локальной сети.",
    "LuCI failed to load. Open LuCI on your local network.", "LuCI 加载失败，请在本地网络中打开。");
  let timer;
  const head = document.createElement("div");
  head.className = "brm-console-head";
  const title = document.createElement("strong");
  title.textContent = "LuCI";
  const status = document.createElement("span");
  status.textContent = t("Проверка устройства…", "Checking the device…", "正在检查设备…");
  const close = document.createElement("button");
  close.className = "btn"; close.type = "button";
  close.textContent = t("Закрыть", "Close", "关闭");
  head.append(title, status, close);
  overlay.prepend(head);
  overlay.style.display = "";

  let closed = false, cfg = null;
  const language = t("ru", "en", "zh-CN");
  const jar = new Map();
  const pending = new Map();
  let reqId = 0, chain = Promise.resolve();

  const end = (msg, identityFailure = false) => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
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

  bc.onmessage = async (ev) => {
    const m = ev.data;
    if (!m || closed) return;
    if (m.type === "failed") return end(failed);
    if (m.type === "loaded") {
      clearTimeout(timer);
      frame.style.visibility = "visible";
      status.textContent = t("Защищённое соединение", "Protected connection", "受保护的连接");
      return;
    }
    if (m.type !== "req" || !cfg.request) return;
    try {
      const hdrs = {};
      for (const [k, v] of Object.entries(m.headers || {})) {
        const lk = k.toLowerCase();
        if (["cookie", "host", "origin", "referer", "accept-language"].includes(lk)) continue;
        hdrs[k] = v;
      }
      hdrs["Accept-Language"] = language;
      if (jar.size) hdrs["Cookie"] = [...jar].map(([k, v]) => k + "=" + v).join("; ");

      const id = String(++reqId);
      const p = new Promise((resolve) => pending.set(id, resolve));
      const body = new Uint8Array(m.body);
      cfg.request(id, m.method, m.path, JSON.stringify(hdrs), body);
      const res = await p;
      if (closed || !res) return;
      bc.postMessage({ type: "res", id: m.id, ...res }, [res.body.buffer]);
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
    // Keep cookie-bearing responses out of the viewer cache after stripping the header.
    if (h["Set-Cookie"]) h["Cache-Control"] = ["no-store"];
    delete h["Set-Cookie"];
    const bytes = body instanceof Uint8Array && body.byteOffset === 0 && body.byteLength === body.buffer.byteLength
      ? body : new Uint8Array(body || []);
    resolve({ status: st, headers: flatten(h), body: bytes });
  };

  cfg = {
    pin: pin2,
    state(s) {
      if (closed) return;
      if (s === "ready") {
        if(choice.remember&&!rememberPin(d.id,pin2)){
          alert(t("Не удалось запомнить отпечаток на устройстве.","Could not remember this fingerprint on the device.","无法在设备上保存指纹。"));
        }
        status.textContent = t("Загрузка LuCI…", "Loading LuCI…", "正在加载 LuCI…");
        timer = setTimeout(() => end(failed), 65000);
        bc.postMessage({type:"start"});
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

export async function manageLuciPin(t,d){
  const choice=await luciPinDialog(t,d.id,true);
  if(choice)await connectLuci(t,d,choice);
}
