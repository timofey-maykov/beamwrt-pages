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
  return r.json();
}
let googleLoad;
async function loadGoogle() {
  if (window.google?.accounts?.id) return window.google.accounts.id;
  if (!googleLoad)
    googleLoad = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      const timeout = setTimeout(() => reject(Error("timeout")), 12000);
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = () => {
        clearTimeout(timeout);
        resolve(window.google?.accounts?.id);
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
  if (owner)
    title.textContent =
      t(
        "Управление сайтом только через GitHub",
        "Administration requires GitHub",
        "管理网站仍需 GitHub",
      );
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
        " → @" +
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
  async function start(provider) {
    stage.replaceChildren();
    const options = await send("start", { provider, handle });
    if (provider === "yandex") {
      location.assign(options.url);
      return;
    }
    const g = await loadGoogle();
    if (!panel.isConnected) return;
    g.initialize({
      client_id: options.client_id,
      nonce: options.nonce,
      auto_select: false,
      callback: ({ credential }) =>
        run(async () => {
          await send("google", { credential });
          await finish();
        }),
    });
    const hint = document.createElement("small");
    hint.textContent = t(
      "Подтвердите вход кнопкой Google ниже",
      "Continue with the Google button below",
      "请点击下方 Google 按钮继续",
    );
    const place = document.createElement("div");
    stage.append(hint, place);
    g.renderButton(place, {
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "continue_with",
      width: Math.min(280, Math.max(200, panel.clientWidth - 8)),
    });
  }
  function render({ linked = [], canRemove = false } = {}) {
    for (const [p, name] of Object.entries(names)) {
      if (!linked.includes(p)) {
        const b = btn(
          line,
          (handle ? t("Привязать ", "Link ", "绑定 ") : "") + name,
          () => start(p),
        );
        b.dataset.provider = p;
      } else if (canRemove)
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
