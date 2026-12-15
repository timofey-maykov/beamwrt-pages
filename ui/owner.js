const key = "beam-community-owner-v1";
const hex = (data) =>
  Array.from(new Uint8Array(data), (x) => x.toString(16).padStart(2, "0")).join(
    "",
  );

export function token() {
  try {
    const value = localStorage.getItem(key);
    return value && /^[a-f0-9]{64}$/.test(value) ? value : "";
  } catch {
    return "";
  }
}

export function panel(el, t, reload) {
  const details = document.createElement("details");
  el.append(details);
  const add = (tag, text, parent = details) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add("summary", t("Для владельца сайта", "Site owner", "网站管理员"));
  add(
    "p",
    t(
      "Подтверждай только код из своего браузера, доступ действует 30 дней, новый вход отключит предыдущий браузер",
      "Only approve the code from your own browser. Access lasts 30 days and replaces the previous browser.",
      "请仅确认自己浏览器中的代码，授权有效期为 30 天，新的授权会替换旧的授权。",
    ),
  );
  const field = add("input", "");
  field.readOnly = true;
  field.style.cssText =
    "width:100%;min-width:0;background:transparent;border:1px solid var(--line);padding:12px;border-radius:10px;font-family:monospace";
  field.setAttribute(
    "aria-label",
    t("Код браузера", "Browser code", "浏览器代码"),
  );
  field.onclick = () => field.select();
  const buttons = add("div", "");
  buttons.className = "acts";
  const copy = add(
    "button",
    t("Скопировать код", "Copy code", "复制代码"),
    buttons,
  );
  copy.type = "button";
  copy.disabled = true;
  copy.className = "btn";
  const link = add(
    "a",
    t("Открыть GitHub", "Open GitHub", "打开 GitHub"),
    buttons,
  );
  link.href =
    "https://github.com/timofey-maykov/beamwrt-site/actions/workflows/owner.yml";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className = "btn";
  const check = add(
    "button",
    t("Проверить вход", "Check access", "检查权限"),
    buttons,
  );
  check.type = "button";
  check.className = "btn primary";
  check.onclick = () => reload();
  add(
    "p",
    t(
      "В GitHub нажми Run workflow, оставь main, вставь код и запусти, после зелёной галочки вернись сюда и проверь вход",
      "On GitHub choose Run workflow on main, paste the code and start the run. When it succeeds, return here to check access.",
      "在 GitHub 上选择 main 分支，点击 Run workflow，粘贴代码并运行，成功后返回此处检查权限。",
    ),
  );
  add(
    "p",
    t(
      "Чтобы отозвать доступ, запусти тот же процесс со словом revoke вместо кода",
      "To revoke access, run the workflow with revoke instead of the code.",
      "如需撤销权限，请用 revoke 替换代码后运行工作流。",
    ),
  );
  const note = add("p", "");
  note.setAttribute("role", "status");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      note.textContent = t("Код скопирован", "Code copied", "已复制");
    } catch {
      field.select();
      note.textContent = t(
        "Скопируй выделенный код",
        "Copy the selected code",
        "请复制所选代码",
      );
    }
  };
  details.ontoggle = async () => {
    if (!details.open) return;
    try {
      if (!token())
        localStorage.setItem(
          key,
          hex(crypto.getRandomValues(new Uint8Array(32))),
        );
      const value = token();
      if (!value) throw Error();
      field.value = hex(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
      );
      copy.disabled = false;
    } catch {
      note.textContent = t(
        "Разреши хранение данных сайта и открой страницу по HTTPS",
        "Enable site storage and open via HTTPS",
        "请启用网站存储并使用 HTTPS",
      );
    }
  };
}
