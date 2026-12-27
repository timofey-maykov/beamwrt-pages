import { publicPath } from "./site-path.js";
const cache = new Map();
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function load(device, lang, version = device.version) {
  const key =
    "reader-" +
    device.id +
    "-" +
    lang +
    (version === device.version ? "" : "-" + version) +
    ".json";
  if (!cache.has(key))
    cache.set(
      key,
      fetch(new URL(key, import.meta.url),{cache:"no-store"})
        .then((r) => {
          if (!r.ok) throw Error(r.status);
          setTimeout(()=>cache.delete(key),5000);
          return r.json();
        })
        .catch((e) => {
          cache.delete(key);
          throw e;
        }),
    );
  return cache.get(key);
}
function ranked(rows, q) {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  const scores = new Map();
  for (const d of rows) {
    const text = ((d.summary || "") + " " + d.text).toLowerCase(),
      title = d.title.toLowerCase();
    const points = words.map((w) =>
      d.slug === "storage" && w === "extroot"
        ? 200
        : d.slug === w
          ? 150
          : title.includes(w)
            ? 100
            : d.slug.includes(w)
              ? 90
              : Math.min(80, text.split(w).length - 1),
    );
    if (points.every(Boolean))
      scores.set(
        d,
        points.reduce((a, b) => a + b),
      );
  }
  return [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a));
}
export async function releaseDocs(device,lang,version){
  const current=await load(device,lang);
  const versions=current[0].versions;
  return {versions,rows:versions.includes(version)?await load(device,lang,version):[]};
}
export async function searchDocs(device, lang, q) {
  return ranked(await load(device, lang), q);
}

export async function render(root, { device, args, lang, t, link, icon }) {
  const current = await load(device, lang);
  const versions = current[0].versions;
  const archive = args[0]?.startsWith("@");
  const v = archive ? args[0].slice(1) : device.version;
  const missing = t("Статья недоступна", "Article unavailable", "未找到文档");
  if (!versions.includes(v)) {
    root.textContent = missing;
    return;
  }
  const rows = await load(device, lang, v);
  const path = (slug = "", version = v) =>
    link(
      "docs" +
        (version === device.version ? "" : "/@" + version) +
        (slug ? "/" + slug : ""),
    );
  const [slug, anchor] = args.slice(archive ? 1 : 0);
  const page = rows.find((d) => d.slug === slug);
  const heading = t("Инструкции", "Guides", "文档");
  const search = t("Поиск по инструкциям", "Search guides", "搜索文档");
  const empty = t("Совпадений нет", "No matches", "未找到结果");
  const label = t("Версия", "Version", "版本");
  const tocTitle = t("На этой странице", "On this page", "本页目录");
  const row = (d) =>
    '<a href="' +
    (v===device.version && d.lang===lang ?
      publicPath(lang,"docs/"+device.id+"/"+d.slug)+'" data-navigate="'+path(d.slug) : path(d.slug)) +
    '" ' +
    (d === page ? 'aria-current="page"' : "") +
    ">" +
    esc(d.title) +
    (d.lang !== lang ? " · " + d.lang.toUpperCase() : "") +
    "</a>";
  root.innerHTML = `<div class="reader">
 <div class="rd-head">${slug?`<a href="${path()}">${icon("book-open")}${heading}</a>`:`<h1>${heading}</h1>`}<label>${label} <select>${versions.map((n) => "<option " + (n === v ? "selected" : "") + ">" + n + "</option>").join("")}</select></label></div>
 ${v === device.version ? "" : '<p class="rd-note">' + t("Архивная инструкция", "Archived instructions", "旧版说明") + ' · <a href="' + path("", device.version) + '">' + device.version + "</a></p>"}
 <div class="rd-grid">
 <aside><label>${icon("search")}<input type="search" placeholder="${search}…" aria-label="${search}"></label>
 <div class="rd-nav">${rows.map(row).join("")}</div></aside>
 <article>${
   page
     ? `<h1>${esc(page.title)}</h1>
 ${page.source ? `<a class="rd-source" href="${esc(page.source)}">GitHub ↗ · ${page.lang.toUpperCase()}</a>` : ""}
 ${page.lang===lang ? "" : '<p class="rd-note">'+esc(page.summary||"")+" "+t("Язык оригинала","Original language","原文语言")+" · "+page.lang.toUpperCase()+"</p>"}
 <div class="rd-body" lang="${page.lang}">${page.body}</div>`
     : slug
       ? "<h1>" + missing + "</h1>"
       : ""
 }</article>
 <div class="rd-toc"></div></div></div>`;
  const el = (s) => root.querySelector(s),
    box = el(".reader"),
    article = el("article"),
    toc = el(".rd-toc"),
    input = el("aside input");
  el("select").onchange = (e) => {
    location.hash = path(page?.slug, e.target.value);
  };
  const hits = document.createElement("div");
  hits.className = "rd-hits";
  hits.setAttribute("aria-live", "polite");
  article.after(hits);
  function filter() {
    const q = input.value.trim(),
      result = ranked(rows, q);
    hits.hidden = Boolean((page || slug) && !q);
    article.hidden = Boolean(q);
    box.classList.toggle("reading", Boolean(page && !q));
    el(".rd-nav").innerHTML = result.map(row).join("");
    if (hits.hidden) return;
    hits.innerHTML =
      (q
        ? "<h2>" +
          t("Найдено", "Results", "搜索结果") +
          " · " +
          result.length +
          "</h2>"
        : "") +
      result
        .map((d) => {
          const at = d.text
            .toLowerCase()
            .indexOf(q.toLowerCase().split(/\s+/)[0]);
          const start = Math.max(at - 45, 0);
          const body = !q && d.text.startsWith(d.title) ? d.text.slice(d.title.length).trim() : d.text;
          const truncated = body.length > start + 165;
          let excerpt = body.slice(start, start + 165);
          if (truncated && lang !== "zh") excerpt = excerpt.replace(/\s+\S*$/, "");
          if (start) excerpt = "…" + excerpt;
          if (truncated) excerpt += "…";
          return (
            "<section>" +
            row(d) +
            "<p>" +
            esc(d.summary || excerpt) +
            "</p></section>"
          );
        })
        .join("") +
      (result.length ? "" : "<p>" + empty + "</p>");
  }
  input.oninput = filter;
  filter();
  if (!page) return;
  const ids = new Map();
  const targetHref = (id) => path(slug) + "/" + encodeURIComponent(id);
  for (const a of article.querySelectorAll("a[name],a[id]")) {
    ids.set(a.name || a.id, a);
    a.removeAttribute("id");
    a.removeAttribute("name");
  }
  const sections = [...article.querySelectorAll("h2,h3")];
  if (sections.length) {
    toc.innerHTML = "<strong>" + tocTitle + "</strong>";
    for (const h of sections) {
      const name =
        h.textContent
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{N}_\s-]/gu, "")
          .replace(/\s/g, "-") || "part";
      let id = name,
        i = 0;
      while (ids.has(id)) id = name + "-" + ++i;
      ids.set(id, h);
      const a = document.createElement("a");
      a.textContent = h.textContent;
      a.href = targetHref(id);
      a.className = h.localName;
      toc.append(a);
    }
    const details = document.createElement("details");
    details.innerHTML = "<summary>" + tocTitle + "</summary>";
    for (const a of toc.querySelectorAll("a"))
      details.append(a.cloneNode(true));
    el(".rd-body").before(details);
  }
  for (const a of article.querySelectorAll(".rd-body a[href]")) {
    const u = new URL(a.href);
    if (a.getAttribute("href").startsWith("#")) {
      a.href = targetHref(u.hash.slice(1));
      continue;
    }
    const prefix = "/" + device.repo + "/blob/";
    if (u.host !== "github.com" || !u.pathname.startsWith(prefix)) continue;
    const m = u.pathname
      .slice(prefix.length)
      .match(
        /^(?:main|v[\d.]+)\/docs\/(?:instruction\/)?([\w-]+?)(?:[.-](?:en|zh))?\.(?:md|txt)$/,
      );
    const target=m && rows.find(d=>d.slug===m[1]);
    if(!target)continue;
    const route=path(target.slug)+(u.hash ? "/"+u.hash.slice(1) : "");
    if(v===device.version && target.lang===lang && !u.hash){
      a.dataset.navigate=route;
      a.href=publicPath(lang,"docs/"+device.id+"/"+target.slug);
    }else a.href=route;
  }
  for (const pre of article.querySelectorAll("pre")) {
    const button = document.createElement("button");
    button.type = "button";
    const copy = t("Копировать", "Copy", "复制");
    button.textContent = copy;
    button.className = "rd-copy";
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(pre.textContent);
        button.textContent = t("Скопировано", "Copied", "已复制");
      } catch {
        getSelection().selectAllChildren(pre);
        button.textContent = t("Выделено", "Selected", "已选中");
      }
      setTimeout(() => (button.textContent = copy), 2000);
    };
    pre.before(button);
  }
  for (const img of article.querySelectorAll("img:not(a img)")) {
    const zoom = document.createElement("button");
    zoom.className = "rd-zoom";
    zoom.type = "button";
    zoom.setAttribute("aria-label", img.alt || t("Увеличить", "Zoom", "放大"));
    img.before(zoom);
    zoom.append(img);
    zoom.onclick = () => {
      const modal = document.createElement("dialog");
      modal.className = "rd-light";
      const close = document.createElement("button");
      close.textContent = t("Закрыть", "Close", "关闭") + " ×";
      const shot = img.cloneNode();
      shot.loading = "eager";
      modal.append(close, shot);
      box.append(modal);
      modal.onclick = () => modal.close();
      modal.onclose = () => modal.remove();
      modal.showModal();
    };
  }
  if (anchor) {
    let id = anchor;
    try {
      id = decodeURIComponent(id);
    } catch {}
    requestAnimationFrame(() =>
      ids.get(id)?.scrollIntoView({ block: "start" }),
    );
  }
}
