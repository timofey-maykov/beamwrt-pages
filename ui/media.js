const emoji = ["👍", "❤️", "😂", "🔥", "🤔", "👏"];
const kb = (n) => Math.ceil(n / 1024) + " KB";
export function reactions(row, rid, t, locked) {
  const counts = row.reactions || [];
  const labels = [
    t("Нравится", "Like", "赞"),
    t("Спасибо", "Thanks", "感谢"),
    t("Смешно", "Funny", "好笑"),
    t("Огонь", "Great", "很棒"),
    t("Задумался", "Thinking", "思考"),
    t("Браво", "Bravo", "鼓掌"),
  ];
  return emoji
    .map((e, i) => {
      const r = counts.find((x) => x.emoji === e);
      return locked && !r
        ? ""
        : `<button type="button" data-act="react" data-key="${rid}" data-emoji="${e}" aria-label="${labels[i]} ${r?.n || 0}" title="${labels[i]}" aria-pressed="${!!r?.mine}" ${locked ? "disabled" : ""}>${e}${r?.n ? " " + r.n : ""}</button>`;
    })
    .join("");
}
export function media(row, rid, t, locked, esc) {
  const files = (row.files || [])
    .map((f) => {
      const url =
        "https://api.beamwrt.cc/site/file/" + encodeURIComponent(f.id);
      return `<a class="bb-file" href="${url}" target="_blank" rel="noopener noreferrer">${f.mime.startsWith("image/") ? '<img loading="lazy" alt="" src="' + url + '">' : ""}<span>${esc(f.name)}</span><small>↓ ${kb(f.bytes)}</small></a>`;
    })
    .join("");
  return (
    (files ? '<div class="bb-files">' + files + "</div>" : "") +
    '<div class="bb-react" aria-live="polite">' +
    reactions(row, rid, t, locked) +
    "</div>"
  );
}
async function encode(file) {
  if (!file.size || file.size > 12 * 1024 * 1024) throw Error();
  let name = file.name
    .replace(/[^\p{L}\p{N}_+() .-]/gu, "_")
    .trim()
    .slice(-110);
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const img = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1920 / Math.max(img.width, img.height));
      const el = document.createElement("canvas");
      el.width = Math.max(1, Math.round(img.width * scale));
      el.height = Math.max(1, Math.round(img.height * scale));
      el.getContext("2d").drawImage(img, 0, 0, el.width, el.height);
      file = await new Promise((resolve) =>
        el.toBlob(resolve, "image/webp", 0.9),
      );
      if (!file) throw Error();
      name =
        (name.replace(/\.[^.]*$/, "").slice(0, 100) || "image") +
        (file.type === "image/webp" ? ".webp" : ".png");
    } finally {
      img.close();
    }
  }
  if (
    !/^.+\.(webp|png|jpe?g|txt|log|json|zip|pdf)$/i.test(name) ||
    file.size > 1048576
  )
    throw Error();
  const src = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = reject;
    r.onload = () => resolve(r.result);
    r.readAsDataURL(file);
  });
  return { name, size: file.size, src };
}
export function accessories(box, t, allowed, insert) {
  const panel = document.createElement("div");
  panel.className = "bb-access";
  const label = t("Смайлики", "Emoji", "表情");
  panel.innerHTML = `<div class="bb-actions"><button type="button" data-smile aria-expanded="false">🙂 ${label}</button>
 ${allowed ? '<button type="button" data-file>＋ ' + t("Прикрепить файл", "Attach file", "添加附件") + "</button>" : '<a href="#community/profile">' + t("Войдите для вложений", "Sign in to attach files", "登录后添加附件") + "</a>"}
 </div><div class="bb-emojis" hidden>${[...emoji, "😊", "😅", "🙃", "😉", "😎", "😍", "🥳", "😢", "😮", "😆", "🙏", "💪", "👌", "🚀", "💡", "✅", "❌", "🛠️"].map((x) => '<button type="button">' + x + "</button>").join("")}</div>
 <input hidden multiple type="file" accept=".png,.jpg,.jpeg,.webp,.txt,.log,.json,.zip,.pdf">
 <div class="bb-files"></div><small role="status"></small>`;
  box.append(panel);
  const q = (s) => panel.querySelector(s),
    picker = q(".bb-emojis"),
    smile = q("[data-smile]"),
    input = q("input"),
    list = q(".bb-files"),
    note = q("small");
  let files = [],
    busy = false;
  const toggle = (open) => {
    picker.hidden = !open;
    smile.setAttribute("aria-expanded", String(open));
  };
  smile.onclick = () => toggle(picker.hidden);
  picker.onclick = (e) => {
    if (e.target.matches("button")) {
      insert(e.target.textContent);
      toggle(false);
    }
  };
  panel.onkeydown = (e) => {
    if (e.key === "Escape") {
      toggle(false);
      smile.focus();
    }
  };
  if (allowed) {
    q("[data-file]").onclick = () => input.click();
    const help = document.createElement("small");
    help.textContent =
      t(
        "Вставьте скриншот или перетащите файл. До 3 файлов по 1 МБ, всего 2 МБ. Уберите пароли и личные данные.",
        "Paste a screenshot or drop a file. Up to 3 files, 1 MB each, 2 MB total. Remove private data.",
        "粘贴截图或拖入文件。最多 3 个文件，每个 1 MB，合计 2 MB。请删除隐私信息。",
      ) + " PNG, JPG, WebP, TXT, LOG, JSON, PDF, ZIP";
    panel.append(help);
  }
  function draw() {
    list.replaceChildren();
    for (const f of files) {
      const card = document.createElement("div"),
        desc = document.createElement("span"),
        remove = document.createElement("button");
      card.className = "bb-file";
      if (
        f.src.startsWith("data:image/webp;") ||
        f.src.startsWith("data:image/png;")
      ) {
        const img = new Image();
        img.src = f.src;
        img.alt = "";
        card.append(img);
      }
      desc.textContent = f.name + " · " + kb(f.size);
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute(
        "aria-label",
        t("Убрать ", "Remove ", "删除 ") + f.name,
      );
      remove.onclick = () => {
        files = files.filter((item) => item !== f);
        draw();
        note.textContent = "";
      };
      card.append(desc, remove);
      list.append(card);
    }
  }
  async function add(items) {
    if (!allowed || busy) return;
    busy = true;
    note.textContent = t("Подготовка…", "Preparing…", "处理中…");
    try {
      if (files.length + items.length > 3) throw Error();
      const pending = [];
      for (const item of items) pending.push(await encode(item));
      if ([...files, ...pending].reduce((n, f) => n + f.size, 0) > 2097152)
        throw Error();
      files.push(...pending);
      draw();
      note.textContent = "";
    } catch {
      note.textContent = t(
        "Не удалось добавить файлы, проверьте формат, размер и количество",
        "Check file format, size and count",
        "请检查文件格式、大小和数量",
      );
    } finally {
      busy = false;
      input.value = "";
    }
  }
  input.onchange = () => add([...input.files]);
  for (const event of ["paste", "drop", "dragover"])
    box.addEventListener(
      event,
      (e) => {
        const data = e.clipboardData || e.dataTransfer;
        if (!data?.types.includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        if (event !== "dragover") add([...data.files]);
      },
      true,
    );
  return {
    get busy() {
      return busy;
    },
    get files() {
      return files.map((f) => ({ name: f.name, data: f.src.split(",")[1] }));
    },
    clear() {
      files = [];
      draw();
      note.textContent = "";
    },
  };
}
