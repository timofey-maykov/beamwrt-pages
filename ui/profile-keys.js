import { ceremony } from "./key-login.js";
export function keyPanel(parent, t, handle, post) {
  const box = document.createElement("section");
  box.className = "beam-keys";
  box.innerHTML = `<strong>${t("Ключи доступа", "Passkeys", "通行密钥")}</strong>
 <small>${t("Входите через Touch ID, Face ID, отпечаток пальца или PIN устройства. Сайт не получает ваши биометрические данные.", "Use Touch ID, Face ID, fingerprint or your device PIN. The site does not receive biometrics.", "可使用触控 ID、面容 ID、指纹或设备 PIN 码。网站不会收到您的生物识别数据。")}</small>
 <div data-key-list></div>
 <form><label>${t("Название ключа", "Passkey name", "密钥名称")}<input maxlength="48" required autocomplete="off" data-key-name></label>
 <button type="submit" class="btn" data-add-key>${t("Добавить ключ на этом устройстве", "Add a passkey on this device", "在此设备上添加通行密钥")}</button></form>
 <small>${t("Ключ может синхронизироваться между устройствами через ваш менеджер паролей.", "Your password manager may sync the key to other devices.", "密码管理器可在不同设备间同步密钥。")}</small>
 <small role="status"></small>`;
  parent.append(box);
  const field = box.querySelector("input"),
    note = box.querySelector("[role=status]"),
    form = box.querySelector("form"),
    list = box.querySelector("[data-key-list]");
  const ua = navigator.userAgent;
  field.value = /Android/i.test(ua)
    ? "Android"
    : /iPhone/i.test(ua)
      ? "iPhone"
      : /iPad/i.test(ua) ||
          (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
        ? "iPad"
        : /Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : t("Моё устройство", "My device", "我的设备");
  let loaded = false,
    busy = false;
  async function run(action, id) {
    if (busy) return;
    busy = true;
    const disable = (v) =>
      box.querySelectorAll("button,input").forEach((x) => (x.disabled = v));
    disable(true);
    note.textContent = t("Подождите…", "Please wait…", "请稍候…");
    try {
      let result;
      if (action === "add") {
        if (!field.value.trim()) throw Error("400");
        if (!window.PublicKeyCredential || !navigator.credentials)
          throw Error("unsupported");
        const opts = await post({
          action: "key-start",
          handle,
          label: field.value.trim(),
        });
        const response = await ceremony(opts, true);
        result = await post({ action: "key-finish", response, handle });
      } else result = await post({ action, handle, id });
      if (!box.isConnected) return;
      list.replaceChildren();
      for (const key of result.keys) {
        const row = document.createElement("div"),
          text = document.createElement("span"),
          remove = document.createElement("button");
        text.textContent =
          (key.label ||
            t("Ключ при регистрации", "Registration key", "注册密钥")) +
          " · " +
          new Date(key.created * 1000).toLocaleDateString();
        remove.type = "button";
        remove.textContent = t("Отключить", "Revoke", "停用");
        remove.onclick = () => {
          if (
            confirm(
              t(
                "Отключить этот ключ для входа на сайт? Копия в менеджере паролей останется.",
                "Revoke this passkey on the site? The password manager copy will remain.",
                "停用此密钥？密码管理器中的副本会保留。",
              ),
            )
          )
            run("key-remove", key.id);
        };
        row.append(text, remove);
        list.append(row);
      }
      loaded = true;
      note.textContent =
        action === "add"
          ? t(
              "Ключ добавлен. При входе выберите «Войти с ключом доступа».",
              "Passkey added. Choose Sign in with passkey.",
              "密钥已添加，可使用通行密钥登录。",
            )
          : action === "key-remove"
            ? t("Ключ отключён", "Key revoked", "密钥已停用")
            : "";
    } catch (e) {
      note.textContent =
        e.message === "428"
          ? t(
              "Для изменения ключей выйдите и войдите заново. Повторите действие в течение 10 минут.",
              "Sign out, sign in again and retry within 10 minutes.",
              "请重新登录并在十分钟内重试。",
            )
          : e.message === "409"
            ? action === "key-remove"
              ? t(
                  "Сначала добавьте другой способ входа",
                  "Add another sign-in method first",
                  "请先添加其他登录方式",
                )
              : t(
                  "Ключ уже добавлен или достигнут лимит",
                  "Key already added or limit reached",
                  "密钥已添加或已达上限",
                )
            : e.name === "InvalidStateError"
              ? t(
                  "Этот ключ уже добавлен",
                  "Passkey already registered",
                  "密钥已添加",
                )
              : e.name === "NotAllowedError"
                ? t(
                    "Подтверждение отменено или недоступно",
                    "Verification cancelled or unavailable",
                    "验证已取消或不可用",
                  )
                : e.message === "unsupported"
                  ? t(
                      "В этом браузере ключи недоступны",
                      "Passkeys unavailable in this browser",
                      "浏览器不支持通行密钥",
                    )
                  : t(
                      "Не удалось выполнить действие, попробуйте снова",
                      "Could not complete the action, retry",
                      "操作失败，请重试",
                    );
    } finally {
      busy = false;
      disable(false);
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    run("add");
  };
  const load = () => {
    if (parent.open && !loaded) run("key-list");
  };
  parent.addEventListener("toggle", load);
  load();
}
