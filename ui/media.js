const emoji = ["👍", "❤️", "😂", "🔥", "🤔", "👏"];
const sizeLabel = (n,t) => {
  const mb = n >= 1048576;
  const number = mb ? n / 1048576 : Math.ceil(n / 1024);
  return number.toLocaleString(document.documentElement.lang,{maximumFractionDigits:2}) +
    (mb ? t(" МБ"," MB"," MB") : t(" КБ"," KB"," KB"));
};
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
      const picture = f.mime.startsWith("image/");
      return `<a class="bb-file" ${picture?'data-picture aria-haspopup="dialog"':""} href="${url}" target="_blank" rel="noopener noreferrer">${picture ? '<img loading="lazy" alt="" src="' + url + '">' : ""}<span>${esc(f.name)}</span><small>${picture?"":"↓ "}${sizeLabel(f.bytes,t)}</small></a>`;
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
  if (!file.size || file.size > 5 * 1024 * 1024) throw Error();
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
      // Browsers without WebP encoding fall back to PNG. Keep the canvas
      // output free of the original metadata even for a noisy screenshot.
      if (file.size > 5 * 1024 * 1024) {
        const small = document.createElement("canvas");
        small.width = Math.max(1, Math.floor(el.width / 2));
        small.height = Math.max(1, Math.floor(el.height / 2));
        small.getContext("2d").drawImage(el, 0, 0, small.width, small.height);
        file = await new Promise(resolve=>small.toBlob(resolve,"image/png"));
        if (!file) throw Error();
      }
      name =
        (name.replace(/\.[^.]*$/, "").slice(0, 100) || "image") +
        (file.type === "image/webp" ? ".webp" : ".png");
    } finally {
      img.close();
    }
  }
  if (
    !/^.+\.(webp|png|jpe?g|txt|log|json|zip|pdf)$/i.test(name) ||
    file.size > 5 * 1024 * 1024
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
 <div class="bb-files"></div><small role="status"></small><progress hidden max="100"></progress>`;
  box.append(panel);
  const q = (s) => panel.querySelector(s),
    picker = q(".bb-emojis"),
    smile = q("[data-smile]"),
    input = q("input"),
    list = q(".bb-files"),
    note = q("small"), bar = q("progress");
  bar.setAttribute("aria-label",t("Загрузка вложений","Uploading attachments","上传附件"));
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
    help.className = "bb-help";
    help.textContent = [
      t("Перетащите файлы сюда или вставьте скриншот из буфера обмена","Drop files here or paste a screenshot","将文件拖到这里或粘贴截图"),
      t("До 5 файлов по 5 МБ каждый","Up to 5 files, 5 MB each","最多 5 个文件，每个 5 MB"),
      "PNG, JPG, WebP, TXT, LOG, JSON, PDF, ZIP",
    ].join("\n");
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
        f.src.startsWith("data:image/jpeg;") || f.src.startsWith("data:image/png;")
      ) {
        const img = new Image();
        img.src = f.src;
        img.alt = "";
        card.append(img);
      }
      desc.textContent = f.name + " · " + sizeLabel(f.size,t);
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
      if (files.length + items.length > 5) throw Error("count");
      if (items.some(f=>f.size>5*1024*1024)) throw Error("size");
      const pending = [];
      for (const item of items) pending.push(await encode(item));
      files.push(...pending);
      draw();
      note.textContent = "";
    } catch (e) {
      note.textContent = e.message==="count" ? t("Можно прикрепить до 5 файлов","Up to 5 files","最多 5 个文件")
        : e.message==="size" ? t("Размер одного файла до 5 МБ","Maximum 5 MB per file","每个文件最多 5 MB") : t(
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
    progress(value,index,count,publishing=false) {
      const form=box.closest("form");
      busy=value!==null;
      bar.hidden=!busy;
      if(form) form.inert=busy;
      bar.value=value ?? 0;
      note.textContent=!busy ? "" : publishing ? t("Публикуем…","Publishing…","发布中…")
        : t("Загрузка","Uploading","上传中")+" "+index+"/"+count+" · "+value+"%";
    },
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

// Transfer one attachment at a time, report bytes actually sent by the browser.
export async function uploadFiles(media, files, identity, signal, publish) {
  const ids = [];
  const total = files.reduce((sum, f) => sum + f.data.length, 0);
  let sent = 0;
  media.progress(0, 1, files.length);
  try {
    for (const file of files) {
      const id = await new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const xhr = new XMLHttpRequest();
        const abort = () => xhr.abort();
        xhr.open("POST", "https://api.beamwrt.cc/site/community");
        xhr.withCredentials = true;
        xhr.timeout = 240000;
        xhr.responseType = "json";
        xhr.setRequestHeader("Content-Type","application/json");
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable)
            media.progress(Math.floor(100*(sent+file.data.length*event.loaded/event.total)/total),ids.length+1,files.length);
        };
        xhr.onload = () => xhr.status===200 && xhr.response?.id
          ? resolve(xhr.response.id) : reject(Error(String(xhr.status)));
        xhr.onabort = xhr.ontimeout = xhr.onerror = () => reject(Error("upload"));
        xhr.onloadend = () => signal.removeEventListener("abort",abort);
        signal.addEventListener("abort",abort,{once:true});
        xhr.send(JSON.stringify({...identity, action:"upload", file}));
      });
      ids.push(id);
      sent += file.data.length;
    }
    media.progress(100,files.length,files.length,true);
    return await publish(ids);
  } finally {
    media.progress(null);
  }
}
