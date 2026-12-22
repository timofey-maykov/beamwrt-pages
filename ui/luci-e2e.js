import {luciPinDialog,rememberPin} from "./fingerprints.js";
// TLS and the cookie jar stay in the profile. LuCI renders on a dedicated origin.
const API = "https://api.beamwrt.cc/site/remote";
// Both origins must serve only luci-view/, never the profile or the API.
const VIEW_ORIGINS = ["https://beamwrt-luci-view.pages.dev", "https://luci-view.beamwrt.cc"];

async function apiCall(action, data, signal) {
  const r = await fetch(API, {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
    signal: signal || AbortSignal.timeout(90000),
  });
  let json = {}; try { json = await r.json(); } catch {}
  return { ...json, status: r.status };
}
const enc = (u8) => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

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
  if (!navigator.serviceWorker) throw Error("luci-worker");
  for (const origin of VIEW_ORIGINS) {
    if (origin === location.origin) continue;
    try {
      return await mountView(overlay, origin, origin === VIEW_ORIGINS[0] ? 5000 : 15000);
    } catch (err) {
      if (origin === VIEW_ORIGINS.at(-1)) throw err;
    }
  }
  throw Error("luci-view");
}

async function mountView(overlay, origin, timeout) {
  const frame = document.createElement("iframe");
  frame.title = "LuCI";
  frame.referrerPolicy = "no-referrer";
  // The separate origin permits worker interception without sharing the profile origin.
  frame.sandbox = "allow-scripts allow-forms allow-same-origin";
  frame.style.cssText = "width:100%;height:100%;border:0;background:#101319";
  const {port1,port2} = new MessageChannel();
  let timer;
  try {
    await new Promise((resolve,reject) => {
      timer = setTimeout(() => reject(Error("luci-view-timeout")), timeout);
      port1.onmessage = e => {
        if (e.data?.type === "ready") resolve();
        else reject(Error("luci-view-worker"));
      };
      frame.onload = () => {
        frame.onload = null;
        frame.contentWindow.postMessage("view-v1",origin,[port2]);
      };
      frame.src = origin + "/";
      overlay.append(frame);
      document.body.append(overlay);
    });
    return port1;
  } catch (err) {
    port1.close();
    port2.close();
    frame.remove();
    overlay.remove();
    throw err;
  } finally {
    frame.onload = null;
    clearTimeout(timer);
  }
}

function showLuciNotice(t, message, identityFailure, diagnostic) {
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
  if (diagnostic) {
    const detail = document.createElement("p");
    detail.className = "brm-luci-check";
    detail.textContent = diagnostic;
    dialog.append(detail);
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
  let bc, r, opening = false;
  try {
    bc = await prepareView(overlay);
    await loadWasm();
    if (typeof globalThis.beamLuCI !== "function") throw Error();
    opening = true;
    r = await apiCall("open", { id: d.id, kind: "luci" });
    if (r.confirm === "required") {
      const {confirmOwner} = await import("./owner-confirm.js");
      r = await confirmOwner(t,r,apiCall);
      if (!r) return null;
    }
    if (!r.sid || !r.ticket || r.status !== 200) {
      const denied = r.error === "permission" || r.error === "disabled";
      const message = denied
        ? t("Проверьте разрешение на LuCI в разделе Удалённое управление на роутере.", "Check LuCI permissions in Remote access on your router.", "请在路由器的远程管理中检查 LuCI 权限。")
        : t("Не удалось открыть LuCI. Проверьте, доступен ли роутер в профиле.", "Could not open LuCI. Check the router status in your profile.", "无法打开 LuCI，请检查个人资料中的路由器状态。");
      showLuciNotice(t, message, false, "luci-open · HTTP " + r.status);
      return;
    }
  } catch (err) {
    r = null;
    if (opening) showLuciNotice(t, t("Не удалось связаться с сервером. Проверьте подключение к интернету.", "Could not reach the server. Check your internet connection.", "无法连接服务器，请检查网络连接。"), false, "luci-open");
    else if (bc) showLuciNotice(t, t("Не загрузился модуль защищённого соединения. Обновите страницу и попробуйте снова.",
      "The secure connection module failed to load. Reload the page and retry.", "安全连接模块加载失败，请刷新页面后重试。"), false, "luci-wasm");
    else {
      const code = ["luci-worker","luci-view-worker","luci-view-timeout"].includes(err?.message) ? err.message : "luci-view";
      const message = code.endsWith("worker")
        ? t("Браузер не запустил Service Worker для LuCI. Проверьте разрешения сайта и настройки приватности.",
            "The LuCI service worker did not start. Check site permissions and privacy settings.", "LuCI 的 Service Worker 无法启动，请检查网站权限和隐私设置。")
        : t("Не удалось загрузить изолированное окно LuCI. Проверьте доступность адресов ниже. Сеанс на роутере не открывался.",
            "The isolated LuCI window could not load. Check connectivity to the addresses below. No router session was opened.",
            "无法加载隔离的 LuCI 窗口，请检查下列地址的连接。尚未创建路由器会话。");
      showLuciNotice(t, message, false, code === "luci-worker" ? code : [code,...VIEW_ORIGINS.map(v=>new URL(v).hostname)].join(" · "));
    }
    return;
  } finally {
    if (!r?.sid || !r.ticket || r.status !== 200) {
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

  const requests = new AbortController();
  const started = performance.now();
  let phase = "tls", received = false;
  const end = (msg, reason) => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    requests.abort();
    overlay.remove();
    try { cfg?.stop?.(); } catch {}
    apiCall("close", { sid, reason }).catch(() => {});
    jar.clear();
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
    bc.close();
    frame?.remove();
    if (reason) {
      const elapsed = Math.round((performance.now() - started) / 1000);
      const stage = phase === "tls" ? t("Проверка устройства","Device verification","设备验证")
        : phase === "load" ? t("Загрузка LuCI","Loading LuCI","加载 LuCI") : t("Работа в LuCI","LuCI session","LuCI 会话");
      showLuciNotice(t, msg, reason === "luci-pin", stage + " · " + elapsed + t(" с"," s"," 秒") + " · " + reason);
    }
  };
  const noResponse = t(
    "Роутер не ответил при проверке LuCI. В локальной LuCI откройте Система → Beam WRT → Исправления и проверьте обновления beam-remote. Включать SSH не нужно.",
    "No reply from LuCI. In local LuCI, check System → Beam WRT → Fixes for beam-remote updates. SSH can stay disabled.",
    "LuCI 未响应。请在本地 LuCI 的系统 → Beam WRT → 修复中检查 beam-remote 更新。无需启用 SSH。");
  const transportError = (action, code) => {
    if (code === 429) return end(t("Слишком много запросов. Подождите и подключитесь снова.", "Too many requests. Wait and reconnect.", "请求过多，请稍后重试。"), "luci-limit");
    if ([401,403,404,409,410].includes(code)) return end(t("Сеанс недоступен. Проверьте доступ в профиле и на роутере.", "Session unavailable. Check access in your profile and on the router.", "会话不可用，请检查个人资料和路由器的访问设置。"), "luci-unavailable");
    if (action === "send") return end(t("Не удалось отправить данные LuCI. Проверьте соединение и подключитесь снова.", "Could not send LuCI data. Check your connection and reconnect.", "无法发送 LuCI 数据，请检查网络并重新连接。"), "luci-send");
    end(t("Не удалось получить данные LuCI. Проверьте соединение и подключитесь снова.", "Could not receive LuCI data. Check your connection and reconnect.", "无法接收 LuCI 数据，请检查网络并重新连接。"), "luci-poll");
  };
  const sessionEnded = reason => {
    if (reason === "permission-denied" || reason === "luci-disabled")
      return end(t("Доступ к LuCI отключён. Проверьте разрешение в разделе Удалённое управление.", "LuCI access is disabled. Check Remote access settings.", "LuCI 访问已禁用，请检查远程管理设置。"), reason);
    if (reason === "connect-error")
      return end(t("На роутере не отвечает служба LuCI. Проверьте её в локальной сети.", "The router's LuCI service did not respond. Check it locally.", "路由器的 LuCI 服务未响应，请在本地检查。"), reason);
    if (reason === "relay-failed")
      return end(t("Роутер не смог передать данные LuCI.", "The router could not relay LuCI data.", "路由器无法转发 LuCI 数据。"), reason);
    if (["timeout","idle-timeout","max-session"].includes(reason))
      return end(t("Время сеанса истекло. Подключитесь снова.", "Session timed out. Reconnect.", "会话已超时，请重新连接。"), reason);
    if (reason === "revoked" || reason === "user" || reason === "server-restart")
      return end(t("Сеанс завершён.", "Session ended.", "会话已结束。"), reason);
    // r1 reports only "closed" when no TLS bytes reached uhttpd.
    if (reason === "luci-no-response" || phase === "tls" && !received)
      return end(noResponse, "luci-no-response");
    end(t("Соединение с LuCI прервано. Подключитесь снова.", "LuCI connection lost. Reconnect.", "LuCI 连接已断开，请重新连接。"), "luci-link");
  };
  const stream = (action, data) => apiCall(action, {sid, ticket, ...data},
    AbortSignal.any([requests.signal, AbortSignal.timeout(action === "send" ? 30000 : 90000)]));
  const tlsError = () => end(t("Не удалось установить защищённое соединение с LuCI.", "Could not establish a secure LuCI connection.", "无法建立安全的 LuCI 连接。"), "luci-tls");
  timer = setTimeout(() => received ? tlsError() : end(noResponse, "luci-no-response"), 40000);
  close.onclick = () => end();

  bc.onmessage = async (ev) => {
    const m = ev.data;
    if (!m || closed) return;
    if (m.type === "failed") return end(failed, "luci-load");
    if (m.type === "loaded" && phase === "load") {
      phase = "active";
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
        clearTimeout(timer);
        phase = "load";
        if(choice.remember&&!rememberPin(d.id,pin2)){
          alert(t("Не удалось запомнить отпечаток на устройстве.","Could not remember this fingerprint on the device.","无法在设备上保存指纹。"));
        }
        status.textContent = t("Загрузка LuCI…", "Loading LuCI…", "正在加载 LuCI…");
        timer = setTimeout(() => end(failed, "luci-load"), 65000);
        bc.postMessage({type:"start"});
      } else if (s === "pin") {
        end(null, "luci-pin");
      } else {
        if (phase === "tls") tlsError();
        else sessionEnded();
      }
    },
    response(id, st, headers, body) { onResponse(id, st, headers, body); },
    packet(u8) {
      const data = enc(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8));
      // TLS frames are ordered. Never replay a frame after ambiguous delivery.
      chain = chain.then(async () => {
        if (closed) return;
        const sent = await stream("send", {data});
        if (sent.status !== 200 || sent.ok !== true) transportError("send", sent.status);
      }).catch(() => transportError("send"));
    },
  };
  try { globalThis.beamLuCI(cfg); } catch { end(unavailable, "luci-unavailable"); return; }

  (async () => {
    while (!closed) {
      const p = await stream("poll");
      if (closed) break;
      if (p.status !== 200 || !Array.isArray(p.frames)) return transportError("poll", p.status);
      if (p.closed) return sessionEnded(p.reason);
      for (const frame of p.frames) {
        if (closed) break;
        received = true;
        cfg.feed(dec(frame));
      }
    }
  })().catch(() => transportError("poll"));
}

export async function manageLuciPin(t,d){
  const choice=await luciPinDialog(t,d.id,true);
  if(choice)await connectLuci(t,d,choice);
}
