import {watchHomeLAN,waitHomeLAN,claimHomeRelay,afterHomeLoss} from "./home-recovery.js";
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

async function prepareView(overlay,standalone) {
  if (!navigator.serviceWorker) throw Error("luci-worker");
  const origins=standalone?[...VIEW_ORIGINS].reverse():VIEW_ORIGINS;
  for (const origin of origins) {
    if (origin === location.origin) continue;
    try {
      return await mountView(overlay, origin, origin === origins[0] ? 5000 : 15000);
    } catch (err) {
      if (origin === origins.at(-1)) throw err;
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

export async function openLuciE2E(t, d, page) {
  const choice=await luciPinDialog(t,d.id);
  if(choice)return connectLuci(t,d,choice,page==="home");
}
export async function openHomeAuto(t,id,address,carrier,relay,paired,waiting){
  const choice=await luciPinDialog(t,id);
  if(choice)return connectLuci(t,{id},choice,true,{address,carrier,relay,paired,waiting});
}
async function connectLuci(t,d,choice,home,route,session){
  // One open panel, one device and pin. Never persist state across panel opens.
  session ??= {id:d.id, pin:choice.pin, jar:new Map()};
  const {jar}=session;
  if(route){
    session.lang??=t("ru","en","zh");
    t=(ru,en,zh)=>session.lang==="ru"?ru:session.lang==="zh"?zh:en;
  }
  if(session.id!==d.id || session.pin!==choice.pin) return jar.clear();
  const forget=()=>jar.clear();
  window.addEventListener("pagehide",forget,{once:true});
  const pin2=choice.pin;
  // Refuse to create a session until the expected handler is active.
  const unavailable = t("Защищённый режим LuCI недоступен. Откройте LuCI в локальной сети.",
    "Protected LuCI is unavailable. Use local LuCI.", "受保护的 LuCI 不可用，请使用本地 LuCI。");
  let resume=session.view;
  const overlay = resume?.overlay || document.createElement("div");
  overlay.className = "brm-console";
  if(!resume)overlay.style.display = "none";
  let bc,r,local,releaseRelay,opening=false;
  function unlock(){
    window.removeEventListener("pagehide",unlock);
    releaseRelay?.();
    releaseRelay=null;
  }
  try {
    bc = resume?.bc || await prepareView(overlay,!!route);
    await loadWasm();
    if (typeof globalThis.beamLuCI !== "function") throw Error();
    if(route?.address&&route.remoteOnly&&(!navigator.onLine||!route.relay)){
      local=await waitHomeLAN(route);
      if(!local)return route.waiting?.();
    }
    if(route?.address&&!route.remoteOnly){
      try { local=await route.carrier(route.address); }
      catch {
        if(!navigator.onLine && route.waiting && !resume)return route.waiting();
        if(route.localOnly || !route.relay || !navigator.onLine) {
          alert(t("Нет связи с локальным каналом Beam Home. Проверьте Wi-Fi и разрешение на доступ к локальной сети.",
            "Beam Home LAN unavailable. Check Wi-Fi and local network permission.","本地连接不可用，请检查 Wi-Fi 和本地网络权限。"));
          return;
        }
      }
    }
    if(!local && route?.address && (route.remoteOnly || route.waiting)){
      releaseRelay=await claimHomeRelay(d.id);
      if(releaseRelay)window.addEventListener("pagehide",unlock,{once:true});
      const next=!releaseRelay ? await waitHomeLAN(route) : await afterHomeLoss(route,async signal=>{
        const result=await apiCall("status",{id:d.id},AbortSignal.any([signal,AbortSignal.timeout(5000)]));
        return result.devices?.find(device=>device.id===d.id);
      });
      if(!next)return route.waiting?.();
      if(next!=="remote")local=next;
    }
    if(!local){
      opening = true;
      const recovering=route?.address && (route.remoteOnly || route.waiting);
      try {
        r = await apiCall("open", { id: d.id, kind: "luci" },recovering?AbortSignal.timeout(8000):undefined);
      } catch(err) {
        if(!recovering || !resume)throw err;
        local=await waitHomeLAN(route);
        if(!local)throw err;
      }
      if (r?.confirm === "required") {
        const {confirmOwner} = await import("./owner-confirm.js");
        r = await confirmOwner(t,r,apiCall, recovering ? claim =>
          watchHomeLAN(route,candidate=>claim(()=>{local=candidate;})) : undefined);
        if (!local && !r) return null;
      }
      if(!local && resume && recovering && [502,503,504].includes(r.status)){
        local=await waitHomeLAN(route);
      }
      if (!local && (!r.sid || !r.ticket || r.status !== 200)) {
        const denied = r.error === "permission" || r.error === "disabled";
        const message = denied
          ? t("Проверьте разрешение на LuCI в разделе Удалённое управление на роутере.", "Check LuCI permissions in Remote access on your router.", "请在路由器的远程管理中检查 LuCI 权限。")
          : t("Не удалось открыть LuCI. Проверьте, доступен ли роутер в профиле.", "Could not open LuCI. Check the router status in your profile.", "无法打开 LuCI，请检查个人资料中的路由器状态。");
        showLuciNotice(t, message, false, "luci-open · HTTP " + r.status);
        return;
    }
    }
  } catch (err) {
    r = null;
    if(route?.waiting && !resume && (opening || !navigator.onLine))return route.waiting();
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
    if(local || !r?.ticket || !r.sid || r.status!==200)unlock();
    if (!local && (!r?.sid || !r.ticket || r.status !== 200)) {
      window.removeEventListener("pagehide",forget);
      forget();
      bc?.close();
      overlay.remove();
    }
  }
  const {sid,ticket} = r || {};
  const frame = overlay.querySelector("iframe");
  if(!resume)frame.style.visibility = "hidden";
  const failed = t("Страница LuCI не загрузилась. Откройте LuCI в локальной сети.",
    "LuCI failed to load. Open LuCI on your local network.", "LuCI 加载失败，请在本地网络中打开。");
  let timer,watch;
  const head = document.createElement("div");
  head.className = "brm-console-head";
  const title = document.createElement("strong");
  title.textContent = home ? "Beam Home" : "LuCI";
  const status = document.createElement("span");
  status.textContent = t("Проверка устройства…", "Checking the device…", "正在检查设备…");
  const close = document.createElement("button");
  close.className = "btn"; close.type = "button";
  close.textContent = t("Закрыть", "Close", "关闭");
  head.append(title, status, close);
  overlay.prepend(head);
  if(route){
    head.classList.add("home-login-status");
    head.hidden=!!resume;
    title.hidden=true;
    close.hidden=true;
    const trigger=document.createElement("button");
    trigger.type="button";
    trigger.onclick=()=>controls();
    trigger.textContent=local?t("Локально","Local","本地"):t("Удалённо","Remote","远程");
    trigger.setAttribute("aria-haspopup","dialog");
    status.hidden=true;
    head.append(trigger);
  }
  const controls=()=>{
    if(overlay.querySelector("dialog"))return;
    const menu=document.createElement("dialog");
    const caption=document.createElement("strong");
    caption.textContent=local?t("Локально · TLS","Local · TLS","本地 · TLS"):t("Удалённо · TLS","Remote · TLS","远程 · TLS");
    const exit=document.createElement("button"),back=document.createElement("button");
    exit.textContent=t("Отключиться","Disconnect","断开连接");
    back.textContent=t("Назад","Back","返回");
    back.onclick=()=>menu.close();
    exit.onclick=()=>end();
    menu.onclose=()=>menu.remove();
    menu.append(caption);
    if(session.view){
      const label=document.createElement("label");
      label.textContent=t("Язык панели","Panel language","界面语言");
      const select=document.createElement("select");
      for(const [id,name] of [["ru","Русский"],["en","English"],["zh","简体中文"]]){
        select.add(new Option(name,id,false,session.lang===id));
      }
      select.onchange=()=>{
        if(!["ru","en","zh"].includes(select.value))return;
        bc.postMessage({type:"translate",lang:select.value});
        menu.close();
      };
      label.append(select);
      menu.append(label);
    }
    menu.append(back,exit);
    overlay.append(menu);
    menu.showModal();
  };
  overlay.style.display = "";

  let closed = false, cfg = null;
  const language = ()=>t("ru", "en", "zh-CN");
  const pending = new Map();
  let reqId = 0, chain = Promise.resolve();

  const requests = new AbortController();
  const started = performance.now();
  let phase = "tls", received = false;
  const rejectRequest=id=>bc.postMessage({type:"res",id,status:503,headers:{"cache-control":"no-store"},body:new ArrayBuffer(0)});
  const end = (msg, reason, switching=false) => {
    if (closed) return;
    closed = true;
    unlock();
    clearInterval(watch);
    window.removeEventListener("online",probe);
    clearTimeout(timer);
    requests.abort();
    if(switching && session.view){
      frame.inert=true;
      bc.postMessage({type:"pause"});
      overlay.querySelector("dialog")?.remove();
      head.remove();
      overlay.dataset.switching=t("Переключение…","Switching…","正在切换…");
      bc.onmessage=({data})=>{if(data?.type==="req")rejectRequest(data.id);};
    }else overlay.remove();
    try { cfg?.stop?.(); } catch {}
    if(local)local.close();else apiCall("close", { sid, reason }).catch(() => {});
    window.removeEventListener("pagehide",forget);
    if(!switching) forget();
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
    if(!switching||!session.view){bc.close();frame?.remove();}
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
    if(closed)return;
    if(route&&verified&&(!code||code>=500))return lost();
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
  let verified=false,probing=false,loaded=false;
  const switchRoute=(remoteOnly)=>{
    const now=Date.now();
    const changes=(route.changes||[]).filter(time=>now-time<60000);
    if(changes.length>=4)return end(t("Сеть нестабильна, подключитесь заново.","Unstable network. Reconnect.","网络不稳定，请重新连接。"),"luci-disconnect");
    if(closed||!verified)return;
    end(undefined,undefined,true);
    void connectLuci(t,d,choice,true,{...route,remoteOnly,localOnly:!remoteOnly,changes:[...changes,now]},session);
  };
  async function probe(){
    if(closed||!loaded||!verified||local||!route?.address||probing||document.hidden||pending.size)return;
    probing=true;
    try{
      const test=await route.carrier(route.address);
      test.close();
      if(!closed&&!pending.size&&!document.hidden)bc.postMessage({type:"check-idle"});
    }catch{}finally{probing=false;}
  }
  function lost(){
    if(closed)return;
    // Recheck the pin on each transport. Never replay pending HTTP requests.
    if(verified&&route&&route.address)switchRoute(!!local);
    else end(t("Связь прервана.", "Connection lost.", "连接已中断。"),"luci-disconnect");
  }
  close.onclick = () => end();
  if(route){clearTimeout(timer);timer=setTimeout(lost,15000);}
  bc.onmessage = async (ev) => {
    const m = ev.data;
    if (!m || closed) return;
    if (m.type === "failed") return end(failed, "luci-load");
    if(route&&verified){
      if(m.type==="mounted"){
        session.view={overlay,bc};
        head.hidden=true;
        return;
      }
      if(m.type==="controls" && loaded)return controls();
      if(m.type==="language" && ["ru","en","zh"].includes(m.lang)){
        session.lang=m.lang;
        try{localStorage.setItem("beam-home-lang",m.lang);}catch{}
        return;
      }
    }
    if(m.type==="idle"&&route&&!local&&loaded&&verified&&!pending.size&&!document.hidden)return switchRoute(false);
    if (m.type === (resume?"applied":"loaded") && verified && phase === "load") {
      phase = "active";
      loaded=true;
      if(route&&!local&&!watch){
        watch=setInterval(probe,30000);
        window.addEventListener("online",probe);
      }
      clearTimeout(timer);
      frame.style.visibility = "visible";
      frame.inert=false;
      delete overlay.dataset.switching;
      status.textContent = local?t("Локально · TLS","Local · TLS","本地 · TLS"):route?t("Удалённо · TLS","Remote · TLS","远程 · TLS"):t("Защищённое соединение", "Protected connection", "受保护的连接");
      return;
    }
    if (m.type !== "req") return;
    if (!verified || !cfg.request || (resume&&!loaded)) return rejectRequest(m.id);
    try {
      const hdrs = {};
      for (const [k, v] of Object.entries(m.headers || {})) {
        const lk = k.toLowerCase();
        if (["cookie", "host", "origin", "referer", "accept-language"].includes(lk)) continue;
        hdrs[k] = v;
      }
      hdrs["Accept-Language"] = language();
      if (jar.size) hdrs["Cookie"] = [...jar].map(([k, v]) => k + "=" + v).join("; ");

      const id = String(++reqId);
      const p = new Promise((resolve) => pending.set(id, resolve));
      const body = new Uint8Array(m.body);
      cfg.request(id, m.method, m.path, JSON.stringify(hdrs), body);
      const res = await p;
      if (closed || !res) {if(session.view)rejectRequest(m.id);return;}
      bc.postMessage({ type: "res", id: m.id, ...res }, [res.body.buffer]);
    } catch { bc.postMessage({ type: "res", id: m.id, status: 502, headers: {}, body: "" }); }
  };

  const onResponse = (id, st, headersJson, body) => {
    const resolve = pending.get(id); pending.delete(id);
    if (!resolve) return;
    let h = {}; try { h = JSON.parse(headersJson || "{}"); } catch {}
    for (const sc of h["Set-Cookie"] || []) {
      const kv = String(sc).split(";")[0], i = kv.indexOf("=");
      if (i > 0) {
        const key=kv.slice(0,i).trim(), value=kv.slice(i+1).trim();
        if (!value || /;\s*max-age=-?0+(?:;|$)/i.test(sc)) jar.delete(key);
        else jar.set(key,value);
      }
    }
    // Keep cookie-bearing responses out of the viewer cache after stripping the header.
    if (h["Set-Cookie"]) h["Cache-Control"] = ["no-store"];
    delete h["Set-Cookie"];
    const bytes = body instanceof Uint8Array && body.byteOffset === 0 && body.byteLength === body.buffer.byteLength
      ? body : new Uint8Array(body || []);
    resolve({ status: st, headers: flatten(h), body: bytes });
  };

  async function activateView(){
    if(resume && local){
      // A reboot invalidates LuCI sessions. Only probe with a fresh read,
      // never repeat the interrupted request or store the user's password.
      const id=String(++reqId);
      const reply=new Promise(resolve=>pending.set(id,resolve));
      const headers={"Accept-Language":language()};
      if(jar.size)headers.Cookie=[...jar].map(([k,v])=>k+"="+v).join("; ");
      cfg.request(id,"GET","/cgi-bin/luci/admin/status/beam-home",JSON.stringify(headers),new Uint8Array());
      const res=await reply;
      if(closed||!res)return;
      if(res.status===403 && new Headers(res.headers).get("x-luci-login-required")==="yes"){
        jar.clear();
        resume=session.view=null;
        head.hidden=false;
        bc.postMessage({type:"login",lan:true});
        return;
      }
      if(res.status!==200)return end(failed,"luci-load");
    }
    bc.postMessage(home?{type:resume?"route":"start",home:true,live:!!route,lan:!!local,lang:session.lang}:{type:"start"});
  }

  cfg = {
    pin: pin2,
    state(s) {
      if (closed) return;
      if (s === "ready") {
        verified=true; clearTimeout(timer);
        phase = "load";
        if(choice.remember&&!rememberPin(d.id,pin2)){
          alert(t("Не удалось запомнить отпечаток на устройстве.","Could not remember this fingerprint on the device.","无法在设备上保存指纹。"));
        }
        route?.paired?.(!!local);
        status.textContent = t("Загрузка LuCI…", "Loading LuCI…", "正在加载 LuCI…");
        timer = setTimeout(() => end(failed, "luci-load"), 65000);
        void activateView().catch(()=>end(failed,"luci-load"));
      } else if (s === "pin") {
        end(null, "luci-pin");
      } else {
        if(route&&verified)return lost();
        if (phase === "tls") tlsError();
        else sessionEnded();
      }
    },
    response(id, st, headers, body) { onResponse(id, st, headers, body); },
    packet(u8) {
      if(local){
        const bytes=new Uint8Array(u8);
        chain=chain.then(()=>{if(!closed)return local.send(bytes);}).catch(lost);
        return;
      }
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
      if(local){
        try{
          const bytes=await local.poll();
          if(!closed && bytes.length)cfg.feed(bytes);
        }catch{lost();return;}
        continue;
      }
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
