import { accessories } from "./media.js";
import { format, serialize, webURL } from "./bb.js";
export function attach(
  form,
  { t, icon, onBodyChange },
  draftKey,
  people = [],
  allowed = false,
) {
  if (
    !form ||
    form.dataset.editor === "publish" ||
    form.querySelector(".bb-box")
  )
    return;
  const src = form.elements.body,
    label = src.parentElement,
    box = document.createElement("div");
  const caption = label.textContent.trim(),
    min = src.minLength,
    max = src.maxLength;
  const spoiler = t("Спойлер", "Spoiler", "剧透");
  const modes = {
    visual: t("Текст", "Visual", "可视化"),
    source: "BBCode",
    preview: t("Просмотр", "Preview", "预览"),
  };
  if (onBodyChange) delete modes.preview;
  const tools = [
    ["b", "bold", t("Жирный", "Bold", "粗体")],
    ["i", "italic", t("Курсив", "Italic", "斜体")],
    ["u", "underline", t("Подчёркнутый", "Underline", "下划线")],
    ["s", "strikethrough", t("Зачёркнутый", "Strikethrough", "删除线")],
    ["url", "link", t("Ссылка", "Link", "链接")],
    ["list", "list", t("Список", "List", "列表")],
    ["quote", "quote", t("Цитата", "Quote", "引用")],
    ["code", "code", t("Код", "Code", "代码")],
    ["spoiler", "eye-off", spoiler],
    [
      "clear",
      "remove-formatting",
      t("Убрать форматирование", "Clear formatting", "清除格式"),
    ],
    ["undo", "undo-2", t("Отменить действие", "Undo", "撤销")],
    ["redo", "redo-2", t("Повторить действие", "Redo", "重做")],
  ];
  box.className = "bb-box";
  box.innerHTML = `<div class="bb-head"><b>${caption}</b><div>${Object.entries(
    modes,
  )
    .map(([k, v]) => `<button type="button" data-mode="${k}">${v}</button>`)
    .join("")}</div></div>
 <div class="bb-tools" role="group" aria-label="${t("Форматирование", "Formatting", "格式")}">${tools.map(([k, i, h]) => `<button type="button" data-tool="${k}" title="${h}" aria-label="${h}">${icon(i)}</button>`).join("")}</div>
 <div class="bb-link" hidden><input aria-label="URL" placeholder="https://" type="url"><button type="button" data-add>${t("Вставить", "Insert", "插入")}</button><button type="button" data-dismiss aria-label="${t("Закрыть", "Close", "关闭")}">×</button></div>
 <div class="bb-write bb-text" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${caption}" data-hint="${t("Введите сообщение…", "Write a message…", "输入消息…")}"></div>
 <div class="bb-view bb-text" hidden></div><div class="bb-foot"><small role="alert"></small><small data-count></small></div>`;
  label.replaceWith(box);
  const $ = (q) => box.querySelector(q),
    edit = $(".bb-write"),
    preview = $(".bb-view"),
    bar = $(".bb-tools"),
    link = $(".bb-link"),
    url = $("input"),
    note = $("[role=alert]"),
    count = $("[data-count]");
  const linkLabel = document.createElement("input");
  if (onBodyChange) {
    edit.dataset.hint = t("Введите описание…","Enter a description…","输入介绍…");
    linkLabel.placeholder = t("Текст ссылки","Link text","链接文字");
    linkLabel.setAttribute("aria-label", linkLabel.placeholder);
    link.prepend(linkLabel);
  }
  src.setAttribute("aria-label", "BBCode");
  src.required = false;
  src.removeAttribute("minlength");
  src.removeAttribute("maxlength");
  edit.after(src);
  const store = (value) => {
    if (onBodyChange) return onBodyChange(value);
    try {
      if (value) sessionStorage.setItem(draftKey, value);
      else sessionStorage.removeItem(draftKey);
    } catch {}
  };
  try {
    if (!onBodyChange && !src.value) src.value = sessionStorage.getItem(draftKey) || "";
  } catch {}
  const title = onBodyChange ? null : form.elements.title;
  if (title) {
    try {
      title.value = sessionStorage.getItem(draftKey + "-title") || "";
    } catch {}
    title.oninput = () => {
      try {
        sessionStorage.setItem(draftKey + "-title", title.value);
      } catch {}
    };
  }
  let mode = "",
    saved = null;
  const active = () => {
    for (const [key, cmd] of Object.entries({
      b: "bold",
      i: "italic",
      u: "underline",
      s: "strikeThrough",
      list: "insertUnorderedList",
    }))
      $('[data-tool="' + key + '"]').setAttribute(
        "aria-pressed",
        String(
          mode === "visual" &&
            edit.contains(getSelection().anchorNode) &&
            document.queryCommandState(cmd),
        ),
      );
  };
  const sync = () => {
    if (mode === "visual") src.value = serialize(edit);
    count.textContent = src.value.length + " / " + max;
    count.classList.toggle("over", src.value.length > max);
    note.textContent =
      src.value.length > max
        ? t("Сократите сообщение", "Shorten the message", "请缩短消息")
        : "";
    store(src.value);
  };
  function show(next) {
    if (next === mode) return;
    picker.hidden = true;
    link.hidden = true;
    url.disabled = true;
    if (src.value.length > max && next !== "source" && mode === "source") {
      note.textContent = t(
        "Сократите сообщение",
        "Shorten the message",
        "请缩短消息",
      );
      return;
    }
    if (next === "visual") {
      edit.innerHTML = format(src.value, spoiler, true);
      saved = null;
    }
    if (next === "preview")
      preview.innerHTML =
        format(src.value, spoiler) ||
        t(
          "Здесь появится сообщение",
          "Your preview will appear here",
          "预览将显示在这里",
        );
    edit.hidden = next !== "visual";
    src.hidden = next !== "source";
    preview.hidden = next !== "preview";
    bar.hidden = !preview.hidden;
    for (const b of box.querySelectorAll("[data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === next));
    mode = next;
    active();
    count.textContent = src.value.length + " / " + max;
  }
  const picker = document.createElement("div");
  picker.className = "bb-picker";
  picker.hidden = true;
  bar.after(picker);
  function suggest() {
    const s = getSelection();
    const before =
      mode === "source"
        ? src.value.slice(0, src.selectionStart)
        : s.anchorNode?.nodeType === 3
          ? s.anchorNode.data.slice(0, s.anchorOffset)
          : "";
    const match = before.match(/(?:^|\s)@([a-z0-9_]{0,24})$/i);
    const found = match
      ? people.filter((x) => x.startsWith(match[1].toLowerCase())).slice(0, 8)
      : [];
    picker.hidden = !found.length;
    picker.replaceChildren();
    for (const handle of found) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "@" + handle;
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => mention(handle, match[1].length + 1);
      picker.append(b);
    }
  }
  function mention(handle, replace = 0) {
    if (mode === "preview") show("visual");
    const text = "@" + handle + ", ";
    if (mode === "source") {
      src.focus();
      if (replace)
        src.setSelectionRange(src.selectionStart - replace, src.selectionStart);
    } else {
      restore();
      if (replace && saved.startContainer.nodeType === 3)
        saved.setStart(
          saved.startContainer,
          Math.max(0, saved.startOffset - replace),
        );
    }
    document.execCommand("insertText", false, text);
    picker.hidden = true;
    remember();
    sync();
    box.scrollIntoView({ block: "center" });
  }
  show("visual");
  const media = onBodyChange ? null : accessories(box, t, allowed, (text) => {
    if (mode === "preview") show("visual");
    if (mode === "source") {
      src.setRangeText(text, src.selectionStart, src.selectionEnd, "end");
      src.focus();
    } else {
      restore();
      document.execCommand("insertText", false, text);
      remember();
    }
    sync();
  });
  function remember() {
    const s = getSelection();
    if (
      s.rangeCount &&
      edit.contains(s.getRangeAt(0).commonAncestorContainer)
    ) {
      saved = s.getRangeAt(0).cloneRange();
      active();
    }
  }
  function restore() {
    edit.focus();
    const s = getSelection();
    if (!saved || !edit.contains(saved.commonAncestorContainer)) {
      saved = document.createRange();
      saved.selectNodeContents(edit);
      saved.collapse(false);
    }
    s.removeAllRanges();
    s.addRange(saved);
  }
  for (const evt of ["keyup", "mouseup", "focusout", "touchend", "selectstart"])
    edit.addEventListener(evt, remember);
  edit.oninput = () => {
    remember();
    sync();
  };
  src.oninput = sync;
  for (const field of [src, edit]) field.addEventListener("input", suggest);
  edit.onpaste = (e) => {
    e.preventDefault();
    document.execCommand(
      "insertText",
      false,
      e.clipboardData.getData("text/plain"),
    );
  };
  edit.ondrop = (e) => e.preventDefault();
  edit.onclick = (e) => {
    if (e.target.closest("a")) e.preventDefault();
  };
  bar.onmousedown = (e) => {
    if (e.target.closest("button")) {
      remember();
      e.preventDefault();
    }
  };
  const command = {
    b: "bold",
    i: "italic",
    u: "underline",
    s: "strikeThrough",
    clear: "removeFormat",
    undo: "undo",
    redo: "redo",
    list: "insertUnorderedList",
  };
  function insert(k, attr = "", quoted) {
    if (mode === "preview") show("visual");
    const source = mode === "source";
    if (source) src.focus();
    else restore();
    if (quoted !== undefined) {
      if (source) src.setSelectionRange(src.value.length, src.value.length);
      else {
        const r = document.createRange();
        r.selectNodeContents(edit);
        r.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      }
    }
    const start = src.selectionStart,
      end = src.selectionEnd;
    const val = source
      ? src.value.slice(start, end)
      : getSelection().toString();
    if ((!source && command[k]) || ["undo", "redo"].includes(k)) {
      document.execCommand("styleWithCSS", false, false);
      document.execCommand(command[k], false);
    } else {
      const prefix = "[" + k + (attr ? "=" + attr : "") + "]";
      const value =
        quoted ??
        (k === "url"
          ? linkLabel.value.trim() || val || attr
          : k === "list"
            ? "[*]" + val.replaceAll("\n", "\n[*]")
            : val);
      const bb =
        prefix + value + "[/" + k + "]" + (quoted !== undefined ? "\n" : "");
      if (source) {
        const text =
          k === "clear"
            ? val.replace(
                /\[\/?(?:b|i|s|u|quote|code|spoiler|list|url|\*)(?:=[^\]]*)?\]/gi,
                "",
              )
            : bb;
        if (!document.execCommand("insertText", false, text))
          src.setRangeText(text, start, end, "end");
        if (!val && !quoted && k !== "url" && k !== "clear")
          src.setSelectionRange(
            start + prefix.length + (k === "list" ? 3 : 0),
            start + prefix.length + (k === "list" ? 3 : 0),
          );
      } else {
        const block = k !== "url";
        const html = format(
          value ? bb : prefix + "\u200b[/" + k + "]",
          spoiler,
          true,
        );
        const all =
          val && val === edit.innerText.trim() && quoted === undefined;
        if (all) {
          const r = document.createRange();
          r.selectNodeContents(edit);
          getSelection().removeAllRanges();
          getSelection().addRange(r);
        }
        document.execCommand(
          "insertHTML",
          false,
          html + (block && quoted === undefined ? "<br>" : ""),
        );
        if (block && value && (all || quoted !== undefined)) {
          const last = edit.lastElementChild;
          if (last?.matches("pre,[data-bb]"))
            edit.append(document.createElement("br"));
          const r = document.createRange();
          r.selectNodeContents(edit);
          r.collapse(false);
          if (edit.lastChild?.nodeName === "BR")
            r.setStartBefore(edit.lastChild);
          r.collapse(true);
          getSelection().removeAllRanges();
          getSelection().addRange(r);
        }
        if (!value) {
          const node = [...edit.querySelectorAll("pre,[data-bb]")].find(
            (el) => el.textContent === "\u200b",
          );
          if (node) {
            const s = getSelection();
            s.selectAllChildren(node);
            s.collapseToEnd();
          }
        }
      }
    }
    remember();
    sync();
  }
  box.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.mode) return show(b.dataset.mode);
    if (b.dataset.tool === "url") {
      remember();
      link.hidden = false;
      url.disabled = false;
      if (onBodyChange) linkLabel.value = mode === "source" ? src.value.slice(src.selectionStart, src.selectionEnd) : saved?.toString() || "";
      url.value = webURL(linkLabel.value) || "";
      url.focus();
      return;
    }
    if (b.hasAttribute("data-dismiss")) {
      link.hidden = true;
      url.disabled = true;
      return;
    }
    if (b.hasAttribute("data-add")) {
      const address = webURL(url.value.trim());
      if (!address) {
        note.textContent = t(
          "Укажите адрес с https:// или http://",
          "Use an HTTP or HTTPS URL",
          "请使用 HTTP 或 HTTPS 地址",
        );
        url.focus();
        return;
      }
      link.hidden = true;
      url.disabled = true;
      insert("url", address);
      return;
    }
    if (b.dataset.tool) insert(b.dataset.tool);
  };
  box.onkeydown = (e) => {
    if (!picker.hidden && e.key === "Escape") {
      picker.hidden = true;
      return;
    }
    if (
      !picker.hidden &&
      (e.key === "ArrowDown" || e.key === "Tab") &&
      [src, edit].includes(e.target)
    ) {
      e.preventDefault();
      picker.firstChild.focus();
      return;
    }
    if ((e.target === url || e.target === linkLabel) && ["Enter", "Escape"].includes(e.key)) {
      e.preventDefault();
      $(e.key === "Enter" ? "[data-add]" : "[data-dismiss]").click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      form.requestSubmit();
    }
  };
  if (onBodyChange) {
    form.onsubmit = (event) => event.preventDefault();
    return {
      load(value) {
        src.value = value;
        mode = "";
        note.textContent = "";
        count.classList.toggle("over", value.length > max);
        show("visual");
      },
      focus() { (mode === "source" ? src : edit).focus(); },
      editingLink() { return !link.hidden; },
    };
  }
  form.addEventListener("submit", (e) => {
    if (media.busy) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const content = src.value.trim();
    const check = document.createElement("div");
    if (content.length <= max) check.innerHTML = format(content, spoiler, true);
    if (
      !link.hidden ||
      content.length < min ||
      src.value.length > max ||
      !check.textContent.trim()
    ) {
      e.preventDefault();
      e.stopPropagation();
      note.textContent = !link.hidden
        ? t(
            "Вставьте ссылку или закройте поле",
            "Insert or dismiss the link",
            "请插入或关闭链接",
          )
        : t(
            "Проверьте длину сообщения",
            "Check message length",
            "请检查消息长度",
          ) +
          " · " +
          min +
          "–" +
          max;
    }
  });
  form.forumEditor = {
    mention,
    media,
    clear() {
      media.clear();
      try {
        sessionStorage.removeItem(draftKey + "-title");
      } catch {}
      store("");
      src.value = "";
      edit.replaceChildren();
      preview.replaceChildren();
      count.textContent = "0 / " + max;
    },
    quote(text, author) {
      insert("quote", author, text);
      box.scrollIntoView({ block: "center" });
    },
  };
}
