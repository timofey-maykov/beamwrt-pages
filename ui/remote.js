// Beam WRT Remote Access — browser component (beam-remote-web).
//
// Renders the "My routers" remote-access panel and drives sessions through the
// broker at api.beamwrt.cc/site/remote. The browser never talks to the router
// directly; every byte goes through the relay (poll/send), so it works behind
// NAT/CGNAT with nothing installed. Permissions are granted locally on the
// router; the site can open (with confirmation), watch, end and revoke sessions
// but never grant control.
//
// Owner-authorized component (Beam WRT Remote Access).

const API = "https://api.beamwrt.cc/site/remote";
const ORIGIN = "https://api.beamwrt.cc";

const STATE = {
  online: ["Доступен", "Online", "在线", "#2e7d32"],
  busy: ["Идёт сеанс", "Session active", "有活动会话", "#1565c0"],
  connecting: ["Подключение", "Connecting", "连接中", "#995000"],
  reconnecting: ["Восстановление", "Reconnecting", "重连中", "#995000"],
  offline: ["Не в сети", "Offline", "离线", "#486174"],
  disabled: ["Выключено", "Disabled", "已禁用", "#486174"],
  revoked: ["Отозван", "Revoked", "已撤销", "#c62828"],
  error: ["Ошибка", "Error", "错误", "#c62828"],
};

// --- broker client -----------------------------------------------------------

async function call(action, data) {
  const body = JSON.stringify({ action, ...data });
  const r = await fetch(API, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(30000),
  });
  let json = {};
  try { json = await r.json(); } catch {}
  return { ...json, status: r.status };
}

const b64enc = (s) => btoa(String.fromCharCode(...s));
const b64dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Long-poll for down frames (router -> browser) until the session ends.
// onEnd("gone") — closed/revoked/unknown session; onEnd("closed") — ended.
// On network loss require a new session before accepting more input.
async function recv(sid, ticket, onFrame, onEnd, signal) {
  for (;;) {
    if (signal?.aborted) return;
    const r = await call("poll", { sid, ticket }).catch(() => null);
    if (signal?.aborted) return;
    if (!r || !r.status || r.status >= 400) { onEnd?.("gone"); return; }

    if (r.closed) { onEnd?.("closed"); return; }
    for (const f of r.frames || []) onFrame(b64dec(f));
  }
}

function errorText(t, r) {
  const map = {
    permission: t("Нет разрешения на этот вид доступа", "No permission for this access type", "没有此访问类型的权限"),
    disabled: t("Удалённое управление выключено на роутере", "Remote access is disabled on the router", "路由器上远程访问已禁用"),
    revoked: t("Доступ отозван", "Access revoked", "访问已撤销"),
    stale: t("Роутер не подтвердил состояние, попробуйте позже", "Router state unconfirmed, try later", "路由器状态未确认，请稍后重试"),
    "no-state": t("Роутер ещё не подключился", "Router has not connected yet", "路由器尚未连接"),
    limit: t("Слишком много сеансов", "Too many sessions", "会话过多"),
    "luci-disabled": t(
      "Удалённая LuCI временно недоступна: сервер мог бы видеть её содержимое. Откройте LuCI в локальной сети роутера.",
      "Remote LuCI is temporarily unavailable: the server could read its contents. Open LuCI on the router’s local network.",
      "远程 LuCI 暂时不可用：服务器可能读取其内容。请在路由器的本地网络中打开 LuCI。"),
  };
  return map[r.error] || t("Не удалось открыть сеанс", "Could not open session", "无法打开会话");
}

// Open a session, handling the step-up confirmation when the router requires it.
async function openSession(t, id, kind) {
  let r = await call("open", { id, kind });
  if (r.confirm === "required") {
    const {confirmOwner} = await import("./owner-confirm.js");
    r = await confirmOwner(t,r,call);
    if (!r) return null;
  }
  if (!r.sid) { alert(errorText(t, r)); return null; }
  return { sid: r.sid, ticket: r.ticket, kind };
}

// --- consoles ----------------------------------------------------------------

// Keep xterm out of the main site bundle and load it before opening a session.
let terminalAssets;
function loadTerminal(){
  const url="/ui/terminal-bundle.js?v=1";
  return terminalAssets??=(async()=>{
    const css=document.createElement("link");
    css.rel="stylesheet";css.href="/ui/xterm.css?v=6";
    try{
      const [module]=await Promise.all([import(url),new Promise((resolve,reject)=>{
        css.onload=resolve;css.onerror=reject;document.head.append(css);
      })]);
      return module.createTerminal;
    }catch(e){css.remove();terminalAssets=null;throw e;}
  })();
}
function sshConsole(t,device,session,key,createTerminal) {
  const previous=document.activeElement;
  const overlay = document.createElement("div");
  overlay.className = "brm-console";
  const head = document.createElement("div");
  head.className = "brm-console-head";
  const title = document.createElement("strong");
  title.textContent = t("SSH-консоль", "SSH console", "SSH 控制台") + " · " + deviceName(device);
  const close = document.createElement("button");
  close.className = "btn"; close.type = "button";
  close.textContent = t("Закрыть", "Close", "关闭");
  head.append(title);
  const ac=new AbortController();
  let closed=false,stop,write,chain=Promise.resolve();
  const notice=document.createElement("span");
  notice.className="brm-key-state";
  notice.textContent=t("Проверка ключа…","Checking key…","正在检查密钥…");
  head.append(notice);
  const hint=document.createElement("div");
  hint.className="brm-terminal-hint";
  hint.setAttribute("role","status");
  overlay.append(head);
  document.body.append(overlay);
  let terminal;
  try{
    terminal=createTerminal(t,overlay,head,close,hint,data=>{if(!closed)write(data);});
  }catch(e){overlay.remove();call("close",{sid:session.sid}).catch(()=>{});throw e;}
  const end=(reason)=>{
    if(closed)return;
    closed=true;clearTimeout(timer);ac.abort();stop?.();stop=null;
    terminal.stop();
    notice.textContent=t("Отключено","Disconnected","已断开");
    hint.textContent=reason==="host"?t("Отпечаток роутера изменился. Проверьте его локально.","Host key changed. Check locally.","路由器指纹已更改。"):
      reason==="auth"?t("Ключ не принят. Проверьте SSH-ключи в LuCI.","Key rejected. Check LuCI SSH keys.","密钥被拒绝。"):
      t("Сеанс завершён. Для продолжения откройте консоль заново.","Session ended. Reopen the console.","会话已结束。");
    call("close",{sid:session.sid}).catch(()=>{});
  };
  const timer=setTimeout(()=>end("timeout"),60000);
  close.onclick=()=>{end("closed");terminal.dispose();overlay.remove();previous?.focus();};
  window.addEventListener("pagehide",()=>end("closed"),{once:true,signal:ac.signal});
  try{globalThis.beamSSH({...key,rows:terminal.rows,cols:terminal.cols,
    bind(feed,input,cancel){
      if(closed){cancel();return;}
      stop=cancel;write=input;
      recv(session.sid,session.ticket,b=>{if(!closed)feed(b);},()=>end("closed"),ac.signal).catch(()=>end("lost"));
    },
    packet(bytes){
      chain=chain.then(async()=>{
        if(closed)return;
        const r=await call("send",{sid:session.sid,ticket:session.ticket,data:b64enc(bytes)});
        if(r.status!==200)end("lost");
      }).catch(()=>end("lost"));
    },
    ready(resize){
      if(closed)return;
      clearTimeout(timer);notice.textContent=t("✓ Вход по ключу","✓ Key verified","✓ 密钥已验证");
      terminal.ready(resize);
      hint.textContent="";
    },
    output(bytes){
      if(closed)return;
      terminal.output(bytes);
    },
    ended(reason){stop=null;end(reason);}
  });}catch(e){close.click();throw e;}
}

// LuCI: open a session and load the router's LuCI through the broker's relay
// proxy in a new tab. The proxy URL is scoped to the session ticket. The new
// tab is top-level navigation, so the broker's frame-ancestors CSP does not
// apply. Open the CGI directly: the router index redirects without the query.
function luciConsole(t, device, session) {
  const url = ORIGIN + "/site/remote/l/" + session.sid + "/cgi-bin/luci/?t=" + encodeURIComponent(session.ticket);
  // With noopener, even a successful open may return null.
  window.open(url, "_blank", "noopener,noreferrer");
}

function deviceName(d) {
  return d.model === "xiaomi,be7000" ? "Xiaomi BE7000" : (d.model || d.id.slice(0, 6));
}

const EVENT_LABELS = {
  connected: ["Роутер подключился", "Router connected", "路由器已连接"],
  disconnected: ["Роутер отключился", "Router disconnected", "路由器已断开"],
  revoked: ["Доступ отозван", "Access revoked", "访问权限已撤销"],
  opened: ["Сеанс открыт", "Session opened", "会话已开启"],
  ended: ["Сеанс завершён", "Session ended", "会话已结束"],
  closed: ["Сеанс закрыт", "Session closed", "会话已关闭"],
  error: ["Ошибка подключения", "Connection error", "连接错误"],
  "confirm-required": ["Нужно подтверждение", "Confirmation required", "需要确认"],
};
const REASON_LABELS = {
  closed: ["соединение закрыто роутером", "closed by router", "路由器已关闭连接"],
  "connect-error": ["служба не ответила", "service unreachable", "服务无响应"],
  "relay-failed": ["ошибка передачи данных", "relay failed", "数据转发失败"],
  "permission-denied": ["доступ запрещён на роутере", "access denied by router", "路由器拒绝访问"],
  "idle-timeout": ["нет активности", "idle timeout", "空闲超时"],
  "max-session": ["истекло время сеанса", "session time limit", "会话超时"],
  "luci-no-response": ["нет ответа при проверке роутера", "no response during verification", "验证路由器时无响应"],
  "luci-tls": ["ошибка TLS", "TLS handshake failed", "TLS 握手失败"],
  "luci-pin": ["сертификат не прошёл проверку", "certificate verification failed", "证书验证失败"],
  "luci-load": ["страница не загрузилась", "page failed to load", "页面加载失败"],
  "luci-send": ["сбой отправки", "send failed", "发送失败"],
  "luci-poll": ["сбой получения данных", "receive failed", "接收失败"],
  "luci-limit": ["слишком много запросов", "rate limited", "请求过多"],
  "luci-unavailable": ["сеанс недоступен", "session unavailable", "会话不可用"],
  "luci-link": ["соединение прервано", "connection lost", "连接已断开"],
  user: ["по запросу пользователя", "by user", "用户请求"],
  timeout: ["время истекло", "timed out", "超时"],
  "server-restart": ["перезапуск сервера", "server restart", "服务器重启"],
  "luci-disabled": ["LuCI отключена", "LuCI disabled", "LuCI 已禁用"],
  revoked: EVENT_LABELS.revoked,
};

function eventDescription(t, e) {
  const label = (dict, value) => Object.hasOwn(dict, value) ? t(...dict[value]) : value;
  const kind = e.kind === "ssh" ? "SSH" : e.kind === "luci" ? "LuCI" : e.kind;
  const redundant = e.result === e.reason || (e.result === "revoked" && ["revoke","disconnect"].includes(e.reason));
  return [kind, label(EVENT_LABELS, e.result), redundant ? null : label(REASON_LABELS, e.reason)].filter(Boolean).join(" · ");
}

// Sessions & history: active sessions (with per-session end) and connection
// history for one device (TZ 6 card actions).
function showSessions(t, device) {
  const locale = t("ru-RU", "en-GB", "zh-CN");
  const overlay = document.createElement("dialog");
  overlay.className = "brm-history";
  const head = document.createElement("div");
  head.className = "brm-history-head";
  const title = document.createElement("strong");
  title.textContent = t("Сеансы и история", "Sessions & history", "会话与历史") + " · " + deviceName(device);
  const close = document.createElement("button");
  close.className = "btn"; close.type = "button";
  close.textContent = t("Закрыть", "Close", "关闭");
  head.append(title, close);
  const body = document.createElement("div");
  body.className = "brm-sess-body";
  overlay.append(head, body);
  document.body.append(overlay);
  overlay.setAttribute("aria-label", title.textContent);
  overlay.onclose = () => overlay.remove();
  close.onclick = () => { overlay.close(); overlay.remove(); };
  overlay.showModal();

  const line = (text) => {
    const p = document.createElement("div");
    p.className = "brm-sess-line";
    p.textContent = text;
    return p;
  };
  const head3 = (text) => {
    const h = document.createElement("h3");
    h.className = "brm-sess-h";
    h.textContent = text;
    return h;
  };

  function unavailable(message) {
    const error = line(message);
    error.setAttribute("role", "alert");
    const retry = document.createElement("button");
    retry.className = "btn";
    retry.type = "button";
    retry.textContent = t("Повторить", "Retry", "重试");
    retry.onclick = load;
    error.append(" ", retry);
    body.append(error);
  }

  async function load() {
    body.replaceChildren(line(t("Загрузка…", "Loading…", "加载中…")));
    const [s, h] = await Promise.all([
      call("sessions", { id: device.id }).catch(() => null),
      call("history", { id: device.id }).catch(() => null),
    ]);
    if (!overlay.isConnected) return;
    body.replaceChildren();
    body.append(head3(t("Активные сеансы", "Active sessions", "活动会话")));
    const list = s?.status === 200 && Array.isArray(s.sessions) ? s.sessions : null;
    if (!list) unavailable(t("Не удалось загрузить сеансы.", "Could not load sessions.", "会话加载失败。"));
    else if (!list.length) body.append(line(t("Нет активных сеансов", "No active sessions", "无活动会话")));
    for (const sess of list || []) {
      const row = document.createElement("div");
      row.className = "brm-sess-row";
      const label = document.createElement("span");
      label.textContent =
        (sess.kind === "ssh" ? "SSH" : "LuCI") + " · " +
        t("открыт ", "opened ", "开启时间 ") + new Date(sess.opened * 1000).toLocaleString(locale) +
        " · " + t("до ", "until ", "至 ") + new Date(sess.expires * 1000).toLocaleTimeString(locale);
      const killBtn = document.createElement("button");
      killBtn.className = "btn"; killBtn.type = "button";
      killBtn.textContent = t("Завершить", "End", "终止");
      killBtn.onclick = async () => {
        killBtn.disabled = true;
        const result = await call("close", { sid: sess.id }).catch(() => null);
        if (!row.isConnected) return;
        if (result?.status === 200 && result.ok === true) return load();
        killBtn.disabled = false;
        label.textContent = t("Завершение сеанса не подтверждено", "Session closure not confirmed", "未确认会话终止");
      };
      row.append(label, killBtn);
      body.append(row);
    }
    body.append(head3(t("История подключений", "Connection history", "连接历史")));
    const events = h?.status === 200 && Array.isArray(h.events) ? h.events : null;
    if (!events) unavailable(t("Не удалось загрузить историю.", "Could not load history.", "历史记录加载失败。"));
    else if (!events.length) body.append(line(t("История пуста", "No history", "无历史")));
    for (const e of (events || []).slice(0, 30)) {
      const row = line("");
      row.classList.add("brm-event");
      const stamp = document.createElement("time");
      stamp.textContent = new Date(e.ts * 1000).toLocaleString(locale);
      const description = document.createElement("span");
      description.textContent = eventDescription(t, e);
      row.append(description, stamp);
      body.append(row);
    }
  }
  load();
}

// --- panel -------------------------------------------------------------------

export function remotePanel(slots, t) {
  if (location.hostname !== "beamwrt.cc") return;
  const mounted = () => [...slots.values()].some(slot => slot.isConnected);
  let generation = 0;
  function button(parent, label, fn, danger) {
    const b = document.createElement("button");
    b.className = "btn" + (danger ? " danger" : "");
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    parent.append(b);
    return b;
  }

  function badge(state) {
    const s = STATE[state] || STATE.offline;
    const el = document.createElement("span");
    el.className = "brm-badge";
    el.style.background = s[3];
    el.textContent = t(s[0], s[1], s[2]);
    return el;
  }

  async function refresh() {
    const current = ++generation;
    const r = await call("status", {}).catch(() => null);
    if (!mounted() || current !== generation) return;
    const devices = new Map();
    if (r?.status === 200 && Array.isArray(r.devices))
      for (const d of r.devices) if (d.id) devices.set(d.id, d);
    for (const [id, slot] of slots) {
      const device = devices.get(id);
      const snapshot = JSON.stringify(device);
      if (slot.snapshot === snapshot) continue;
      slot.snapshot = snapshot;
      slot.replaceChildren();
      if (device) slot.append(card(device));
    }
  }

  function card(d) {
    const el = document.createElement("div");
    el.className = "brm-card";
    const head = document.createElement("div");
    head.className = "brm-card-head";
    const name = document.createElement("strong");
    name.textContent = t("Удалённое управление", "Remote access", "远程管理");
    const state = d.enabled === false && d.state !== "revoked" ? "disabled" : d.state;
    const ready = d.enabled === true && !d.stale && ["online", "busy"].includes(state);
    head.append(name, badge(state));
    const perm = [];
    if (d.permissions?.luci) perm.push(d.luci_available ? "LuCI" : t("LuCI (недоступна)", "LuCI (unavailable)", "LuCI（不可用）"));
    if (d.permissions?.ssh) perm.push("SSH");
    const sub = document.createElement("div");
    sub.className = "brm-sub";
    sub.textContent =
      t("Разрешения в LuCI · ", "LuCI permissions · ", "允许：") + (perm.length ? perm.join(", ") : t("нет", "none", "无")) + " · " +
      t("сеансов: ", "sessions: ", "会话：") + (d.active_sessions || 0);
    const meta = document.createElement("div");
    meta.className = "brm-sub";
    meta.textContent = t("Последнее подключение: ", "Last connected: ", "最后连接：") +
      (d.last_connected ? new Date(d.last_connected * 1000).toLocaleString(t("ru-RU","en-GB","zh-CN")) : t("никогда", "never", "从未")) +
      (d.last_error ? " · " + t("ошибка: ", "error: ", "错误：") + d.last_error : "");
    if (d.stale)
      meta.textContent += " · " + t(
        "Связь с роутером не подтверждена — показано время последней связи.",
        "Link to the router is not confirmed — showing the last contact time.",
        "与路由器的连接未确认——显示最后联系时间。");
    const actions = document.createElement("div");
    actions.className = "brm-actions";
    if (ready && d.permissions?.luci && d.luci_available)
      button(actions, "Beam Home", () => import("./luci-e2e.js").then((m) => m.openLuciE2E(t, d, "home")));
    if (ready && d.permissions?.luci && d.luci_available)
      button(actions, t("Открыть LuCI (защищённо)", "Open LuCI (protected)", "打开 LuCI（受保护）"), () => import("./luci-e2e.js").then((m) => m.openLuciE2E(t, d)));
    if (d.permissions?.luci && d.luci_available)
      button(actions,t("Отпечаток LuCI","LuCI fingerprint","LuCI 指纹"),()=>import("./luci-e2e.js").then(m=>m.manageLuciPin(t,d)));
    if (ready && d.permissions?.ssh) button(actions, t("Открыть SSH-консоль", "Open SSH console", "打开 SSH 控制台"), () => start(d, "ssh"));
    button(actions,t("SSH-ключ браузера","Browser SSH key","浏览器 SSH 密钥"),()=>configure(d));
    button(actions,d.otp?t("Отключить код роутера","Disable router code","关闭路由器验证码"):
      t("Настроить код роутера","Set up router code","设置路由器验证码"),async()=>{
        const {configureOtp}=await import("./otp.js");
        await configureOtp(t,d.id,!!d.otp);
        refresh();
      });
    button(actions, t("Сеансы и история", "Sessions & history", "会话与历史"), () => showSessions(t, d));
    if (d.active_sessions > 0) button(actions, t("Завершить все сеансы", "End all sessions", "终止所有会话"), () => endAll(d), true);
    if (d.enabled && !["disabled","revoked"].includes(state)) button(actions, t("Отключить удалённый доступ", "Disconnect remote access", "断开远程访问"), () => disconnect(d), true);
    el.append(head, sub, meta, actions);
    if (!ready || !d.luci_available || !d.permissions?.luci) {
      const hint = document.createElement("div");
      hint.className = "brm-sub brm-note";
      hint.textContent = !ready
        ? t("Удалённое подключение недоступно. Проверьте состояние роутера в локальной LuCI.",
            "Remote connection unavailable. Check the router in local LuCI.", "无法远程连接。请在本地 LuCI 检查路由器状态。")
        : t("LuCI доступна только в локальной сети роутера.", "Use LuCI on the router’s local network.", "请在路由器的本地网络中使用 LuCI。");
      el.append(hint);
    }
    return el;
  }

  const keyModule=()=>import("./ssh-device.js");
  function unsupported(){alert(t("Не удалось загрузить SSH. Нужен современный браузер с Ed25519 и локальным хранилищем.","SSH needs Ed25519 and local storage.","需要 Ed25519 和本地存储。"));}
  async function configure(d){try{await (await keyModule()).pairing(t,d.id);}catch{unsupported();}}
  async function start(d, kind) {
    if (kind === "luci") {
      alert(errorText(t, { error: "luci-disabled" }));
      return;
    }
    let key,createTerminal;
    if(kind==="ssh"){
      try{key=await (await keyModule()).sshDevice(d.id);}catch{return unsupported();}
      if(!key)return configure(d);
      try{createTerminal=await loadTerminal();}catch{return unsupported();}
    }
    const session = await openSession(t, d.id, kind);
    if (!session) return;
    if (kind === "ssh") {try{sshConsole(t,d,session,key,createTerminal);}catch{unsupported();}}
    else luciConsole(t, d, session);
    refresh();
  }

  async function endAll(d) {
    const s = await call("sessions", { id: d.id });
    for (const sess of s.sessions || []) await call("close", { sid: sess.id });
    refresh();
  }

  async function disconnect(d) {
    if (!confirm(t("Отключить удалённое управление для этого роутера? Активные сеансы будут завершены.",
      "Disable remote access for this router? Active sessions will end.",
      "断开此路由器的远程访问？活动会话将终止。"))) return;
    await call("revoke", { id: d.id });
    refresh();
  }

  async function poll() {
    if (!mounted()) return;
    await refresh();
    if (mounted()) setTimeout(poll, 15000);
  }
  poll();
}
