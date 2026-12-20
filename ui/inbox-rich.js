import { format } from "./bb.js";

const types = ".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.json,.zip";
const sizes = (n) =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB";
function el(tag, cls = "", value = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = value;
  return node;
}
function action(label, title, fn, cls = "") {
  const b = el("button", cls, label);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.onclick = fn;
  return b;
}
function bb(node, text, t) {
  node.innerHTML = format(text, t("Спойлер", "Spoiler", "折叠"));
}
function encode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(Error("file"));
    reader.onload = () =>
      resolve({ name: file.name, data: reader.result.split(",")[1] });
    reader.readAsDataURL(file);
  });
}
export function richComposer({ form, box, t, state, error, editing = false }) {
  const toolbar = el("div", "ib-tools"),
    input = el("input"),
    tray = el("div", "ib-tray"),
    preview = el("div", "ib-preview ib-bb");
  const title = t("Прикрепить файлы", "Attach files", "添加文件");
  const info =
    t(
      "До 5 файлов, всего 5 МБ",
      "Up to 5 files, 5 MB total",
      "最多5个文件，合计5 MB",
    ) + " · PNG, JPG, WebP, PDF, ZIP, TXT, LOG, JSON";
  input.type = "file";
  input.multiple = true;
  input.accept = types;
  input.hidden = true;
  const attach = action("", title, () => input.click(), "ib-clip");
  attach.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m20 11-9 9a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L9 18a2 2 0 1 1-3-3l10-10"/></svg>';
  attach.title = title + " · " + info;
  if (!editing) toolbar.append(attach);
  const palette = el("div", "ib-emojis");
  const emojiLabel = t("Смайлики", "Emoji", "表情");
  palette.setAttribute("role", "group");
  palette.setAttribute("aria-label", emojiLabel);
  function toggleEmoji(open) {
    const log = form.parentElement.querySelector(".ib-log");
    const pinned =
      log && log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    palette.hidden = !open;
    if (pinned) log.scrollTop = log.scrollHeight;
    emoji.setAttribute("aria-expanded", String(open));
  }
  const emoji = action(
    "",
    emojiLabel,
    () => toggleEmoji(palette.hidden),
    "ib-emoji",
  );
  emoji.innerHTML =
    '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9 10v.5m6-.5v.5m-7 3Q12 19 16 14"/></svg>';
  emoji.onmousedown = (e) => e.preventDefault();
  toolbar.append(emoji);
  toggleEmoji(false);
  for (const face of "😀 😃 😊 🙂 😉 😂 🤣 😅 😍 😎 🥳 😇 😁 😋 🤗 🤔 🧐 😮 😳 😬 😢 😭 😡 🙃 😴 🤯 🫡 🤝 👍 👎 👏 🙏 💪 👌 👋 ❤️ 🔥 🎉 🚀 💡 ⚡ ✅ ❌ ⚠️ 🛠️ 🐛 💻 📱".split(
    " ",
  )) {
    const b = action(face, face, () => {
      if (
        box.readOnly ||
        box.value.length - box.selectionEnd + box.selectionStart + face.length >
          box.maxLength
      )
        return;
      box.setRangeText(face, box.selectionStart, box.selectionEnd, "end");
      box.dispatchEvent(new Event("input", { bubbles: true }));
      toggleEmoji(false);
      box.focus();
    });
    b.onmousedown = (e) => e.preventDefault();
    palette.append(b);
  }
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !palette.hidden) {
      e.preventDefault();
      toggleEmoji(false);
      emoji.focus();
    }
  });
  box.addEventListener("pointerdown", () => toggleEmoji(false));
  const tags = [
    ["b", "B", t("Жирный", "Bold", "粗体")],
    ["i", "I", t("Курсив", "Italic", "斜体")],
    ["u", "U", t("Подчёркнутый", "Underline", "下划线")],
    ["s", "S", t("Зачёркнутый", "Strike", "删除线")],
    ["code", "</>", t("Код", "Code", "代码")],
    ["quote", "❞", t("Цитата", "Quote", "引用")],
    ["url", "↗", t("Ссылка", "Link", "链接")],
    ["list", "☷", t("Список", "List", "列表")],
    ["spoiler", "◉", t("Спойлер", "Spoiler", "折叠")],
  ];
  function insert(tag) {
    if (box.readOnly) return;
    const a = box.selectionStart,
      b = box.selectionEnd;
    let open = "[" + tag + "]",
      text = box.value.slice(a, b),
      close = "[/" + tag + "]";
    if (tag === "list")
      text = text
        .split("\n")
        .map((s) => "[*]" + s)
        .join("\n");
    if (tag === "url" && text && !/^https?:\/\//.test(text))
      open = "[url=https://]";
    if (
      box.value.length - (b - a) + open.length + text.length + close.length >
      box.maxLength
    )
      return;
    box.setRangeText(open + text + close, a, b, "end");
    box.focus();
    if (open === "[url=https://]") box.setSelectionRange(a + 5, a + 13);
    else
      box.setSelectionRange(
        a + open.length + (tag === "list" ? 3 : 0),
        a + open.length + text.length,
      );
    box.dispatchEvent(new Event("input"));
  }
  for (const [tag, label, name] of tags) {
    const tool = action(label, name, () => insert(tag), "ib-" + tag + "-tool");
    tool.onmousedown = (e) => e.preventDefault();
    toolbar.append(tool);
  }
  box.addEventListener("keydown", (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      ["b", "i", "u"].includes(e.key.toLowerCase())
    ) {
      e.preventDefault();
      insert(e.key.toLowerCase());
    }
  });
  const see = action(
    "",
    t("Предпросмотр", "Preview", "预览"),
    () => {
      preview.hidden = !preview.hidden;
      see.setAttribute("aria-pressed", String(!preview.hidden));
      renderPreview();
    },
    "ib-eye",
  );
  see.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  toolbar.append(see);
  preview.hidden = true;
  function renderPreview() {
    if (!preview.hidden) bb(preview, box.value || box.placeholder, t);
  }
  box.addEventListener("input", renderPreview);
  function paint() {
    tray.replaceChildren();
    if (state.ref) {
      const r = el("div", "ib-reference");
      r.append(
        el("span", "", state.ref.text),
        action("×", t("Отменить ответ", "Cancel reply", "取消回复"), () => {
          state.ref = null;
          paint();
        }),
      );
      tray.append(r);
    }
    for (const file of state.files) {
      const item = el("div", "ib-chip");
      item.append(
        el("span", "", file.name + " · " + sizes(file.size)),
        action("×", t("Убрать", "Remove", "移除") + " " + file.name, () => {
          if (box.readOnly) return;
          state.files = state.files.filter((f) => f !== file);
          paint();
        }),
      );
      tray.append(item);
    }
  }
  function add(files) {
    if (editing) return;
    if (box.readOnly) return;
    const all = [...state.files, ...files];
    if (
      all.length > 5 ||
      all.reduce((n, f) => n + f.size, 0) > 5242880 ||
      all.some(
        (f) =>
          !f.size ||
          !/^([\p{L}\p{N}_+() .-]{1,110})\.(png|jpe?g|webp|pdf|zip|txt|log|json)$/iu.test(
            f.name,
          ),
      )
    ) {
      error.textContent = info;
      return;
    }
    error.textContent = "";
    state.files = all;
    paint();
  }
  input.onchange = () => {
    add(input.files);
    input.value = "";
  };
  box.onpaste = (e) => {
    if (e.clipboardData?.files.length) {
      e.preventDefault();
      add(e.clipboardData.files);
    }
  };
  const pane = form.parentNode;
  pane.ondragover = (e) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      form.classList.add("ib-dropping");
    }
  };
  pane.ondragleave = () => form.classList.remove("ib-dropping");
  pane.ondrop = (e) => {
    e.preventDefault();
    form.classList.remove("ib-dropping");
    if (form.isConnected) add(e.dataTransfer.files);
  };
  box.before(input, tray, toolbar, palette, preview);
  paint();
  form.reply = (m, text, excerpt) => {
    if (box.readOnly) return;
    state.ref = { reply: m.id, excerpt, text };
    paint();
    box.focus();
    box.scrollIntoView({ block: "nearest" });
  };
  return {
    async payload() {
      const data = {};
      if (state.ref)
        Object.assign(data, {
          reply: state.ref.reply,
          excerpt: state.ref.excerpt,
        });
      if (state.files.length) {
        data.files = [];
        for (const f of state.files) data.files.push(await encode(f));
      }
      return data;
    },
    reset() {
      toggleEmoji(false);
      state.files = [];
      state.ref = null;
      paint();
      preview.hidden = true;
      see.setAttribute("aria-pressed", "false");
    },
  };
}
async function loadFile(file, request) {
  const r = await request("file", { file: file.id });
  const bytes = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: file.mime }));
}
export function fileButton(file, { request, problem, signal, t }) {
  const image = ["image/png", "image/jpeg", "image/webp"].includes(file.mime);
  const label = file.name + " · " + sizes(file.bytes);
  const b = action(
    (image ? "▧ " : "↓ ") + label,
    label,
    async () => {
      b.disabled = true;
      try {
        const url = await loadFile(file, request);
        if (!b.isConnected || signal.aborted) {
          URL.revokeObjectURL(url);
          return;
        }
        const link = el("a", "", t("Скачать", "Download", "下载"));
        link.download = file.name;
        link.href = url;
        if (!image) {
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
          return;
        }
        const modal = el("dialog", "ib-picture"),
          img = el("img");
        img.alt = file.name;
        img.src = url;
        modal.append(
          img,
          el("div", "", label),
          link,
          action("×", t("Закрыть", "Close", "关闭"), () => modal.close()),
        );
        const dismiss = () => modal.close();
        signal.addEventListener("abort", dismiss, { once: true });
        modal.onclose = () => {
          signal.removeEventListener("abort", dismiss);
          URL.revokeObjectURL(url);
          modal.remove();
        };
        document.body.append(modal);
        modal.showModal();
      } catch (e) {
        problem(e);
      } finally {
        b.disabled = false;
      }
    },
    "ib-file",
  );
  return b;
}
export function decorate(line, m, ctx) {
  const { t, pane, jump, error } = ctx;
  if (m.reply) {
    const r = action(
      m.reply.excerpt || t("Вложение", "Attachment", "附件"),
      t("Перейти к оригиналу", "Go to original", "跳转至原消息"),
      () => jump(m.reply.original),
      "ib-original",
    );
    line.append(r);
  }
  const body = el("div", "ib-bb");
  bb(body, m.body, t);
  line.append(body);
  for (const f of m.files || []) line.append(fileButton(f, ctx));
  if (!pane.querySelector(".ib-compose")) return;
  const reply = t("Ответить", "Reply", "回复"),
    quote = t("Цитировать", "Quote", "引用");
  const trigger = action(
    "↩",
    reply,
    () => {
      const selected = trigger.excerpt || "";
      if (selected.length > 800) {
        error.textContent = t(
          "Выделите до 800 символов",
          "Select up to 800 characters",
          "最多选择800个字符",
        );
        return;
      }
      const text =
        selected || body.innerText.slice(0, 180) || m.files?.[0]?.name;
      pane.querySelector(".ib-compose")?.reply(m, text, selected);
      document.getSelection()?.removeAllRanges();
    },
    "ib-answer",
  );
  trigger.onmousedown = (e) => e.preventDefault();
  trigger.toggleQuote = (s) => {
    trigger.excerpt = s;
    trigger.title = s ? quote : reply;
    trigger.textContent = s ? "❞ " + quote : "↩";
    trigger.setAttribute("aria-label", s ? quote : reply);
  };
  line.append(trigger);
  if (m.mine) {
    const label = t("Изменить", "Edit", "编辑");
    line.append(action("✎", label, () => editMessage(m, ctx), "ib-edit"));
  }
}
export function watchSelection(pane, signal) {
  let active;
  document.addEventListener(
    "selectionchange",
    () => {
      const s = document.getSelection();
      active?.toggleQuote("");
      active = null;
      if (!s?.rangeCount || s.isCollapsed) return;
      const node = s.getRangeAt(0).commonAncestorContainer;
      const body = (node.nodeType === 1 ? node : node.parentElement)?.closest(
        ".ib-log .ib-bb",
      );
      if (!body || !pane.contains(body)) return;
      active = body.parentElement.querySelector(".ib-answer");
      active?.toggleQuote(s.toString().trim());
    },
    { signal },
  );
}

function editMessage(m, { t, pane, request, thread, updated }) {
  const modal = el("dialog", "ib-editor"),
    form = el("form", "ib-compose"),
    box = el("textarea"),
    error = el("div", "ib-error"),
    row = el("div", "ib-row");
  const label = t("Изменить сообщение", "Edit message", "编辑消息");
  modal.setAttribute("aria-label", label);
  box.setAttribute("aria-label", label);
  box.value = m.body;
  box.maxLength = 4000;
  box.rows = 5;
  error.setAttribute("role", "alert");
  const cancel = action(
    t("Отмена", "Cancel", "取消"),
    t("Отмена", "Cancel", "取消"),
    () => modal.close(),
  );
  const save = el("button", "ib-primary", t("Сохранить", "Save", "保存"));
  save.type = "submit";
  row.append(cancel, save);
  form.append(el("strong", "", label), box, error, row);
  modal.append(form);
  pane.closest("dialog").append(modal);
  richComposer({ form, box, t, state: { files: [] }, error, editing: true });
  modal.onclose = () => modal.remove();
  modal.oncancel = (e) => {
    if (save.disabled) e.preventDefault();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    if (box.value === m.body) return modal.close();
    if (
      (!box.value.trim() && !m.files?.length) ||
      /\b[0-9a-f]{32}\b/i.test(box.value)
    ) {
      error.textContent = t(
        "Проверьте текст, не отправляйте коды доступа",
        "Check message and remove access codes",
        "请检查消息并删除访问代码",
      );
      return;
    }
    save.disabled = cancel.disabled = box.readOnly = true;
    try {
      await request("edit", {
        id: thread,
        message: m.id,
        revision: m.revision,
        body: box.value,
      });
      modal.close();
      await updated();
    } catch (e) {
      error.textContent =
        e.message === "409"
          ? t(
              "Сообщение изменено или недоступно. Скопируйте правку и откройте его заново.",
              "Message changed or unavailable. Copy your edit and reopen.",
              "消息已更改或不可用，请复制修改并重新打开。",
            )
          : t(
              "Не удалось сохранить, попробуйте снова",
              "Could not save, try again",
              "保存失败，请重试",
            );
    } finally {
      save.disabled = cancel.disabled = box.readOnly = false;
    }
  };
  modal.showModal();
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}
