// These preferences apply only to this browser. No names, bodies or conversation IDs in storage.
const pref = "beam.inbox.sound.v1";
let audio,
  localLast = 0;
function enabled() {
  try {
    return localStorage.getItem(pref) === "on";
  } catch {
    return false;
  }
}
async function unlock() {
  try {
    if (!audio || audio.state === "closed") audio = new AudioContext();
    if (audio.state !== "running") await audio.resume();
    return audio.state === "running";
  } catch {
    return false;
  }
}
function tone() {
  if (audio?.state !== "running") return false;
  const time = audio.currentTime;
  for (const [frequency, offset, peak] of [
    [659.25, 0, 0.048],
    [880, 0.083, 0.034],
  ]) {
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      start = time + offset;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.29);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  }
  return true;
}
export function setupSound(panel, t, signal) {
  const input = panel.querySelector("[data-inbox-sound]"),
    demo = panel.querySelector("[data-inbox-demo]"),
    note = panel.querySelector("[data-inbox-status]");
  input.checked = enabled();
  window.addEventListener(
    "storage",
    () => {
      input.checked = enabled();
    },
    { signal },
  );
  input.onchange = (e) => {
    e.stopPropagation();
    try {
      localStorage.setItem(pref, input.checked ? "on" : "off");
      if (input.checked) void unlock();
      note.textContent = "";
    } catch {
      input.checked = enabled();
      note.textContent = t(
        "Не удалось сохранить настройку",
        "Could not save setting",
        "无法保存设置",
      );
    }
  };
  demo.onclick = async () => {
    demo.disabled = true;
    try {
      note.textContent =
        (await unlock()) && tone()
          ? ""
          : t(
              "Браузер заблокировал звук",
              "Sound blocked by browser",
              "浏览器已阻止声音",
            );
    } finally {
      setTimeout(() => (demo.disabled = false), 450);
    }
  };
}
export function prepareAudio(signal) {
  function gesture() {
    if (enabled() && audio?.state !== "running") void unlock();
  }
  for (const event of ["pointerdown", "keydown", "click"])
    document.addEventListener(event, gesture, { signal, capture: true });
}
async function chime(id) {
  if (!enabled() || document.hidden || audio?.state !== "running") return;
  const key = "beam.inbox.ring.v1";
  function ring() {
    if (!enabled() || document.hidden) return;
    const now = Date.now();
    try {
      const [last, at] = JSON.parse(localStorage.getItem(key) || "[0,0]");
      if (last >= id || now - at < 5000 || now - localLast < 5000) return;
      if (tone()) {
        localLast = now;
        localStorage.setItem(key, JSON.stringify([id, now]));
      }
    } catch {}
  }
  if (navigator.locks) await navigator.locks.request(key, ring);
  else if (document.hasFocus()) ring();
}
let active, highest, account, timeout;
function hide() {
  clearTimeout(timeout);
  active?.remove();
  active = null;
}
export function dismissNotice() {
  hide();
}
export function received(data, t, open, current = "") {
  if (!Array.isArray(data.incoming)) return;
  const latest = data.incoming[0]?.id || 0;
  if (account !== data.me || highest === undefined) {
    account = data.me;
    highest = latest;
    hide();
    return;
  }
  const incoming = data.incoming.filter(
    (m) => m.id > highest && m.thread !== current,
  );
  highest = Math.max(highest, latest);
  if (active && !data.incoming.some((m) => m.thread === active.thread)) hide();
  if (!incoming.length || document.hidden) return;
  const modal = document.querySelector("#beam-inbox");
  if (document.querySelector("dialog[open]:not(#beam-inbox)")) return;
  const newest = incoming[0];
  const merged = !!active || incoming.length > 1;
  if (!active) {
    const card = document.createElement("aside"),
      button = document.createElement("button"),
      close = document.createElement("button");
    card.className = "ib-toast";
    card.setAttribute("aria-live", "polite");
    button.type = close.type = "button";
    button.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 4h16v13H9l-5 4Z"/><path d="M8 9h8m-8 4h5"/></svg><span><strong></strong><small></small></span>';
    close.textContent = "×";
    close.setAttribute("aria-label", t("Закрыть", "Dismiss", "关闭"));
    close.onclick = hide;
    card.append(button, close);
    (modal || document.body).append(card);
    active = card;
  }
  const card = active;
  card.thread = newest.thread;
  const label =
    newest.from === "support"
      ? t("Поддержка", "Support", "支持")
      : newest.from === "guest"
        ? t("Гость", "Guest", "访客")
        : newest.from?.replace(/^@/, "");
  card.querySelector("strong").textContent = [
    label,
    merged ? t("Новые сообщения", "New messages", "新消息") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  card.querySelector("small").textContent =
    newest.preview || t("Новое сообщение", "New message", "新消息");
  card.firstChild.onclick = () => {
    hide();
    open(newest.thread);
  };
  clearTimeout(timeout);
  timeout = setTimeout(hide, 5000);
  void chime(newest.id).catch(() => {});
}
