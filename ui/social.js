import { siteRoot } from "./site-path.js";
async function send(action, data = {}) {
  const r = await fetch("https://api.beamwrt.cc/site/auth", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, action }),
    signal: AbortSignal.timeout(action === "methods" ? 4500 : 15000),
  });
  if (!r.ok) throw Error(String(r.status));
  const dataOut=await r.json();
  if(r.status===202 && dataOut.otpRequired)return (await import("./otp.js")).loginOtp();
  return dataOut;
}
let googleLoad;
async function loadGoogle() {
  if (window.google?.accounts?.id) return window.google.accounts.id;
  if (!googleLoad)
    googleLoad = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      const timeout = setTimeout(() => { s.remove(); reject(Error("timeout")); }, 9000);
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = () => {
        clearTimeout(timeout);
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else reject(Error("google"));
      };
      s.onerror = () => {
        clearTimeout(timeout);
        reject(Error("google"));
      };
      document.head.append(s);
    }).catch((e) => {
      googleLoad = null;
      throw e;
    });
  return googleLoad;
}
// Both providers use the same short-lived flow cookie, serialize starts.
let pendingStart = Promise.resolve();
function begin(provider, handle, current) {
  const request = pendingStart.then(() => current() ? send("start", {provider, handle}) : null);
  pendingStart = request.catch(() => null);
  return request;
}
let snapshot,
  expires = 0;
export function sessionChanged() {
  expires=0;
  snapshot=null;
  window.dispatchEvent(new Event("beam-session"));
}
export function methods() {
  if (!snapshot || Date.now() >= expires) {
    expires = Date.now() + 30000;
    snapshot = send("methods")
      .catch(() => send("methods"))
      .catch(() => {
        expires = 0;
        return null;
      });
  }
  return snapshot;
}
export function socialPanel(el, t, handle = "", owner = false, info = null) {
  handle = handle || "";
  if (
    !el ||
    location.hostname !== "beamwrt.cc" ||
    (handle === "itnitro" && !owner)
  )
    return;
  const page = location.hash.split("/").slice(0,2).join("/") === "#community/profile";
  if (handle && !page) return;
  const panel = document.createElement("section");
  panel.className = "login-methods";
  if (el.matches(".account-settings")) el.append(panel);
  else el.prepend(panel);
  const names = {
    google: "Google",
    yandex: t("Яндекс ID", "Yandex ID", "Yandex ID"),
  };
  const title = document.createElement("strong"),
    line = document.createElement("div"),
    stage = document.createElement("div"),
    note = document.createElement("small"),
    privacy = document.createElement("a");
  title.textContent = handle
    ? t("Способы входа", "Sign-in methods", "登录方式")
    : t("Войти или создать профиль", "Sign in or sign up", "登录或注册");
  line.className = "fr-line";
  note.setAttribute("role", "status");
  privacy.href = siteRoot+"privacy.html"+t("","#english","#chinese");
  privacy.textContent = t(
    "Какие данные сохраняются",
    "Privacy details",
    "隐私说明",
  );
  panel.append(title, line, stage, note, privacy);
  if (handle && el.matches(".account-settings")) title.hidden = !owner;
  const btn = (parent, label, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.textContent = label;
    parent.append(b);
    b.onclick = () => run(fn);
    return b;
  };
  let busy = false;
  async function run(fn) {
    if (busy || !panel.isConnected) return;
    busy = true;
    note.textContent = t("Подождите…", "Please wait…", "请稍候…");
    try {
      await fn();
      note.textContent = "";
    } catch (e) {
      note.textContent =
        e.message === "409"
          ? t(
              "Ник занят или аккаунт уже привязан, проверьте выбранный профиль",
              "Username taken or account already linked",
              "用户名已占用或账号已绑定",
            )
          : e.message === "400"
            ? t(
                "Выберите другой ник",
                "Choose a different name",
                "请更换用户名",
              )
            : t(
                "Не удалось завершить вход, попробуйте ещё раз",
                "Could not complete sign-in, try again",
                "登录失败，请重试",
              );
    } finally {
      busy = false;
    }
  }
  const finish = async () => {
    const data = await send("finish");
    if (!data.needs) {
      sessionChanged();
      return;
    }
    line.hidden = true;
    stage.replaceChildren();
    const input = document.createElement("input");
    const label = document.createElement("p");
    if (data.needs === "name") {
      label.textContent = t(
        "Новый профиль, выберите ник от 3 до 24 символов, начните с латинской буквы, дальше можно цифры и подчёркивание. Уже есть профиль? Отмените и привяжите аккаунт после входа в него.",
        "Choose a username of 3–24 letters, digits or underscores, starting with a Latin letter. Already a member? Cancel, sign in first and link this account.",
        "请输入 3 至 24 位用户名，英文字母开头，可含数字或下划线。已有账号请先取消并登录，再绑定。",
      );
      input.placeholder = "router_fan";
      input.maxLength = 24;
      input.setAttribute(
        "aria-label",
        t("Публичный ник", "Username", "用户名"),
      );
      stage.append(label, input);
      input.focus();
    } else {
      label.textContent =
        t("Привязать", "Link", "绑定") +
        " " +
        names[data.provider] +
        " → " +
        data.handle +
        "?";
      stage.append(label);
    }
    btn(
      stage,
      data.needs === "name"
        ? t("Создать профиль", "Create profile", "创建个人资料")
        : t("Привязать", "Link", "绑定"),
      async () => {
        await send("confirm", { name: input.value.trim().toLowerCase() });
        sessionChanged();
      },
    );
    btn(stage, t("Отмена", "Cancel", "取消"), async () => {
      await send("cancel");
      sessionChanged();
    });
  };
  let attempt = 0, resetGoogle;
  function googleButton() {
    const slot = document.createElement("div");
    slot.dataset.provider = "google";
    slot.className = "google-slot";
    line.append(slot);
    const current = id => id === attempt && slot.isConnected && !line.hidden &&
      (!el.closest("dialog") || el.closest("dialog").open);
    function retry(expired) {
      slot.replaceChildren();
      const b = btn(slot, expired
        ? t("Начать вход Google заново","Restart Google sign-in","重新使用 Google 登录")
        : t("Повторить загрузку Google","Retry Google","重新加载 Google"), prepare);
      b.dataset.retry = "google";
    }
    async function prepare() {
      const id = ++attempt;
      slot.textContent = t("Загрузка Google…","Loading Google…","正在加载 Google…");
      try {
        const g = await loadGoogle();
        if (!current(id)) return;
        const options = await begin("google", handle, () => current(id));
        if (!current(id)) return;
        if (!options?.nonce || !options.client_id) throw Error("google");
        g.initialize({
          client_id: options.client_id, nonce: options.nonce, auto_select: false,
          callback: result => {
            if (!current(id) || busy || !result?.credential) return;
            ++attempt;
            slot.inert = true;
            run(async () => {
              try {
                await send("google", {credential:result.credential});
                await finish();
              } catch (error) {
                slot.inert = false;
                retry(true);
                throw error;
              }
            });
          }
        });
        const place = document.createElement("div");
        slot.replaceChildren(place);
        const paint = () => {
          const width = Math.min(400, slot.clientWidth);
          if (!current(id) || width < 1 || Number(place.dataset.width) === width) return;
          place.dataset.width = width;
          place.replaceChildren();
          g.renderButton(place, {theme:"outline",size:"large",shape:"rectangular",
            text:"signin_with", locale:document.documentElement.lang, width});
        };
        paint();
        const resize = new ResizeObserver(paint);
        resize.observe(slot);
        const timer = setTimeout(() => {
          if (current(id)) { ++attempt; retry(true); }
        }, 295000);
        const cleanup = new MutationObserver(() => {
          if (!place.isConnected || line.hidden) {
            clearTimeout(timer);
            resize.disconnect();
            cleanup.disconnect();
          }
        });
        cleanup.observe(document.body,{childList:true,subtree:true});
      } catch {
        if (current(id)) retry(false);
      }
    }
    resetGoogle = () => retry(false);
    if (handle) btn(slot,t("Привязать Google","Link Google","绑定 Google"),prepare);
    else requestAnimationFrame(prepare);
  }
  async function start(provider) {
    ++attempt;
    stage.replaceChildren();
    try {
      const options = await begin(provider, handle, () => panel.isConnected);
      if (panel.isConnected && options) location.assign(options.url);
    } catch (error) {
      resetGoogle?.();
      throw error;
    }
  }
  function render({ linked = [], canRemove = false } = {}) {
    for (const [p, name] of Object.entries(names)) {
      if (!linked.includes(p)) {
        if (p === "google" && !status) {
          Promise.resolve(info || methods()).then(state => {
            if (state?.googleAllowed === true && panel.isConnected) googleButton();
          });
          continue;
        }
        if (p === "google") continue;
        const b = btn(
          line,
          (handle ? t("Привязать ", "Link ", "绑定 ") : "") + name,
          () => start(p),
        );
        b.dataset.provider = p;
      } else if (canRemove || (p === "google" && linked.includes("yandex")))
        btn(line, t("Отвязать ", "Unlink ", "解绑 ") + name, async () => {
          if (confirm(t("Отвязать ", "Unlink ", "解绑 ") + name + "?")) {
            await send("unlink", { provider: p, handle });
            sessionChanged();
          }
        });
      else line.append(name + " ✓");
    }
  }
  const u = new URL(location.href),
    status = u.searchParams.get("identity");
  if (status) {
    u.searchParams.delete("identity");
    history.replaceState(history.state, "", u);
  }
  if (!handle) {
    render();
    const hint = document.createElement("small");
    hint.textContent = t(
      "При первом входе выберите ник, в следующий раз войдите тем же способом",
      "Choose a username on your first visit, then use the same sign-in method",
      "首次登录请选择昵称，下次请用相同方式登录",
    );
    line.after(hint);
  }
  if (handle || status)
    run(async () => {
      if (handle) render(info || (await send("methods")));
      if (status === "return") await finish();
      else if (status) throw Error("cancelled");
    });
}
