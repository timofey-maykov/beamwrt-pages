import {sessionChanged} from "./social.js";
export function passwordPanel(
  parent,
  t,
  post,
  member = false,
  existing = false,
) {
  const area = document.createElement("section");
  area.className = "password-box";
  parent.append(area);
  const enter = t("Войти", "Sign in", "登录"),
    signup = t("Создать профиль", "Create profile", "注册"),
    back = t("Назад", "Back", "返回");
  const actions = {
    login: t("Войти с паролем", "Use a password", "密码登录"),
    signup,
    reset: t("Забыли пароль?", "Forgot password?", "忘记密码？"),
    link: t(
      "Добавить почту и пароль",
      "Add email and password",
      "添加邮箱与密码",
    ),
  };
  function button(label, handler, primary = false) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = handler;
    if (primary) b.className = "pw-main";
    area.append(b);
    return b;
  }
  function menu() {
    area.replaceChildren();
    parent.classList.remove("pw-active");
    if (member) {
      if (existing) {
        area.textContent = t(
          "Вход по паролю подключён, для смены пароля выйдите и выберите «Забыли пароль?»",
          "Password enabled. Sign out and choose Forgot password to change it.",
          "密码已启用，退出后可通过忘记密码重置。",
        );
        return;
      }
      button(actions.link, () => screen("link"), true);
      return;
    }
    button(actions.login, () => screen("login"), true).dataset.pwLogin = "";
    button(signup, () => screen("signup")).dataset.pwSignup = "";
  }
  function screen(mode, verify = false, message = "") {
    const login = mode === "login",
      create = mode === "signup";
    if (!member) parent.classList.add("pw-active");
    area.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = verify
      ? t("Проверьте почту", "Check your email", "查看邮箱")
      : actions[mode];
    area.append(title);
    const f = document.createElement("form");
    f.method = "post";
    area.append(f);
    function input(label, name, type, autocomplete, attrs = {}) {
      const l = document.createElement("label");
      l.textContent = label;
      const i = document.createElement("input");
      Object.assign(
        i,
        {
          name,
          type,
          autocomplete,
          required: true,
          autocapitalize: "none",
          spellcheck: false,
        },
        attrs,
      );
      l.append(i);
      f.append(l);
      return i;
    }
    function help(text) {
      const h = document.createElement("small");
      h.textContent = text;
      f.append(h);
    }
    if (verify) {
      help(
        t(
          "Код действует 10 минут, введите его в этом окне",
          "Enter the code here within 10 minutes",
          "请在此窗口中输入验证码，10分钟内有效",
        ),
      );
      input(
        t("Код из письма", "Email code", "邮箱验证码"),
        "code",
        "text",
        "one-time-code",
        { inputMode: "numeric", pattern: "[0-9]{8}", maxLength: 8 },
      );
    } else {
      if (create) {
        input(
          t("Публичный ник", "Public username", "公开用户名"),
          "handle",
          "text",
          "username",
          { pattern: "[a-zA-Z][a-zA-Z0-9_]{2,23}", maxLength: 24 },
        );
        help(
          t(
            "От 3 до 24 знаков, начните с латинской буквы, можно цифры и подчёркивание",
            "3 to 24 letters, digits or underscores, start with a Latin letter",
            "3至24个英文字母、数字或下划线，以字母开头",
          ),
        );
      }
      if (login)
        input(
          t("Ник или почта", "Username or email", "用户名或邮箱"),
          "handle",
          "text",
          "username",
          { maxLength: 254 },
        );
      else
        input(
          t("Электронная почта", "Email", "邮箱"),
          "email",
          "email",
          "email",
          { maxLength: 254 },
        );
    }
    if (login || verify) {
      input(
        login
          ? t("Пароль", "Password", "密码")
          : t("Новый пароль", "New password", "新密码"),
        "password",
        "password",
        login ? "current-password" : "new-password",
        { minLength: login ? 1 : 15, maxLength: 256 },
      );
      if (verify) {
        help(
          t(
            "Минимум 15 символов, можно использовать фразу",
            "At least 15 characters, try a passphrase",
            "至少15个字符，可使用短语",
          ),
        );
        input(
          t("Повторите пароль", "Repeat password", "确认密码"),
          "repeat",
          "password",
          "new-password",
          { maxLength: 256 },
        );
      }
    }
    const note = document.createElement("small");
    note.setAttribute("role", "status");
    note.textContent = message;
    f.append(note);
    const submit = document.createElement("button");
    submit.className = "pw-main";
    submit.textContent = login
      ? enter
      : verify
        ? create
          ? signup
          : t("Сохранить пароль", "Save password", "保存密码")
        : t("Получить код", "Send code", "发送验证码");
    f.append(submit);
    if (login) button(actions.reset, () => screen("reset"));
    button(back, () => (verify ? screen(mode) : menu()));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f));
      delete data.repeat;
      if (verify && data.password !== f.elements.repeat.value) {
        note.textContent = t(
          "Пароли не совпадают",
          "Passwords do not match",
          "密码不一致",
        );
        return;
      }
      area.querySelectorAll("button").forEach((b) => (b.disabled = true));
      note.textContent = t("Подождите…", "Please wait…", "请稍候…");
      try {
        const result = await post({
          ...data,
          action: login
            ? "password-login"
            : verify
              ? "password-confirm"
              : "password-send",
          purpose: mode,
          lang: document.documentElement.lang.split("-")[0],
        });
        if (result.reset)
          return screen(
            "login",
            false,
            t(
              "Пароль изменён, войдите с новым паролем",
              "Password changed, sign in again",
              "密码已修改，请重新登录",
            ),
          );
        if (result.handle) {
          sessionChanged();
          return;
        }
        if (result.ok) return screen(mode, true);
        throw Error("503");
      } catch (err) {
        note.textContent =
          err.message === "429"
            ? t(
                "Слишком много попыток, попробуйте позже",
                "Too many attempts, try later",
                "操作频繁，请稍后再试",
              )
            : err.message === "409"
              ? t(
                  "Ник или почта уже заняты",
                  "Username or email already in use",
                  "用户名或邮箱已使用",
                )
              : err.message === "404"
                ? t(
                    "Для этой почты пароль не настроен",
                    "No password for this email",
                    "此邮箱未设置密码",
                  )
                : err.message === "403"
                  ? login
                    ? t(
                        "Проверьте логин и пароль",
                        "Check your login and password",
                        "检查用户名和密码",
                      )
                    : t(
                        "Код неверный или устарел, запросите новый",
                        "Invalid or expired code, request another",
                        "验证码错误或已过期",
                      )
                  : err.message === "400"
                    ? t(
                        "Проверьте введённые данные",
                        "Check your input",
                        "请检查输入",
                      )
                    : t(
                        "Нет ответа от сервиса, попробуйте позже",
                        "Service unavailable, try again later",
                        "服务不可用，请稍后重试",
                      );
        area.querySelectorAll("button").forEach((b) => (b.disabled = false));
      }
    };
    f.querySelector("input").focus();
  }
  menu();
}
