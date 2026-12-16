import {sessionChanged} from "./social.js";
const endpoint = "https://api.beamwrt.cc/site/member";
export async function post(payload) {
  const r = await fetch(endpoint, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
export function memberPanel(el, t, handle) {
  if (!el) return;
  el.innerHTML = handle
    ? `<div class="fr-line"><strong></strong><a href="#community/profile" class="btn">${t("Мой профиль", "My profile", "个人资料")}</a><button type="button" data-signout>${t("Выйти из профиля", "Sign out", "退出登录")}</button></div>`
    : `<div class="fr-line"><button class="btn" data-enter>${t("Войти с ключом доступа", "Sign in with passkey", "使用通行密钥登录")}</button><button data-register>${t("Создать профиль с ключом", "Register with passkey", "使用通行密钥注册")}</button></div>
 <form hidden><label>${t("Публичный ник", "Public username", "公开用户名")}<input required pattern="[a-zA-Z][a-zA-Z0-9_]{2,23}" maxlength="24" autocomplete="username" placeholder="router_fan"></label>
 <small>${t("От 3 до 24 символов, первая буква латинская, дальше латиница, цифры или подчёркивание", "3 to 24 letters, numbers or underscores, starting with a Latin letter", "3 至 24 个英文字母、数字或下划线，以字母开头")}</small>
 <p>${t("Сохраните ключ доступа, он понадобится для входа на других устройствах, без него восстановить профиль нельзя. Гостевые сообщения останутся в истории этого браузера.", "Keep your passkey for other devices. Lost keys cannot be recovered. Guest posts remain in browser history.", "请保存通行密钥以便跨设备登录，丢失后无法恢复。访客帖子保留在此浏览器中。")}</p>
 <button class="btn">${t("Сохранить ключ и войти", "Create passkey and sign in", "创建通行密钥并登录")}</button></form>`;
  if (handle) el.querySelector("strong").textContent = "@" + handle;
  const note = document.createElement("small");
  note.setAttribute("role", "status");
  el.append(note);
  const form = el.querySelector("form");
  async function run(action) {
    for (const b of el.querySelectorAll("button")) b.disabled = true;
    note.textContent = t("Подождите…", "Please wait…", "请稍候…");
    try {
      if (action === "logout") await post({ action });
      else {
        const register = action === "register",
          pk = window.PublicKeyCredential;
        if (
          !pk?.parseCreationOptionsFromJSON ||
          !pk.parseRequestOptionsFromJSON ||
          !pk.prototype.toJSON
        )
          throw Error("unsupported");
        const opt = await post({
          action: "start",
          register,
          handle: register
            ? form.querySelector("input").value.trim()
            : undefined,
        });
        const response = register
          ? await navigator.credentials.create({
              publicKey: pk.parseCreationOptionsFromJSON(opt),
            })
          : await navigator.credentials.get({
              publicKey: pk.parseRequestOptionsFromJSON(opt),
            });
        await post({ action: "finish", response: response.toJSON() });
      }
      sessionChanged();
    } catch (e) {
      note.textContent =
        e.message === "409"
          ? t("Этот ник занят", "Username taken", "用户名已被使用")
          : e.message === "400"
            ? t(
                "Выберите другой ник",
                "Choose a different username",
                "请更换用户名",
              )
            : e.message === "unsupported"
              ? t(
                  "Для ключа доступа обновите браузер",
                  "Update your browser for passkeys",
                  "请更新浏览器以使用通行密钥",
                )
              : e.name === "NotAllowedError"
                ? t(
                    "Подтверждение отменено или ключ недоступен",
                    "Cancelled or no passkey available",
                    "已取消或密钥不可用",
                  )
                : t(
                    "Не удалось завершить, попробуйте ещё раз",
                    "Could not finish, try again",
                    "操作失败，请重试",
                  );
      for (const b of el.querySelectorAll("button")) b.disabled = false;
    }
  }
  if (handle) el.querySelector("[data-signout]").onclick = () => run("logout");
  else {
    el.querySelector("[data-enter]").onclick = () => run("login");
    el.querySelector("[data-register]").onclick = () => {
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector("input").focus();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      run("register");
    };
  }
}
