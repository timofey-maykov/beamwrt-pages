import { themes as luciThemes } from "./theme-list.js";
import { siteRoot, publicPath } from "./site-path.js";
import { gifts,summary } from "./support.js";
import {trackAlerts} from "./alerts.js";
import { packageText } from "./package-labels.js";
import {capturePair,devicePanel} from "./paired.js";
capturePair();
import {
  library,
  libraryKey,
  matchModel,
  restricted,
  localPanel,
} from "./profiles-local.js";
import { dashboard, notifications, start, offlineInfo } from "./hub.js";
import { compare, about, builds } from "./project.js";
import { searchDocs } from "./reader.js";
const $ = (s) => document.querySelector(s);
import { draw } from "./beam.js";
const { models, icons, classic, classicCss } = JSON.parse(
  $("#data").textContent,
);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (k) => icons[k] || icons["arrow-right"];
const pref = (key, fallback) => {
  try {
    return localStorage.getItem("beam-site-" + key) ?? fallback;
  } catch {
    return fallback;
  }
};
function save(key, value) {
  try {
    localStorage.setItem("beam-site-" + key, value);
  } catch {}
}
const params = new URLSearchParams(location.search);
$(".skip").onclick = (event) => {
  event.preventDefault();
  $("main").focus();
};
const initial = document.documentElement.dataset;
const initialLang = document.documentElement.lang;
const initialTitle = document.title;
const oldAnchor = location.hash.slice(1);
if (initial.route==="themes" && luciThemes.some(x=>x.id===oldAnchor))
  history.replaceState(null,"","#demo/"+oldAnchor);
let lang = params.get("lang") || (location.pathname===siteRoot ?
  pref("lang", location.hash ? navigator.language.split("-")[0] : initialLang) : initialLang);
if (!["ru", "en", "zh"].includes(lang)) lang = "ru";
const t = (ru, en, zh) => ({ ru, en, zh })[lang];
const date = (s) =>
  new Date(s).toLocaleDateString(lang, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
const link = (s) =>
  "#" +
  s
    .split("/")
    .map((segment) => encodeURIComponent(segment).replaceAll("%40", "@"))
    .join("/");
const row = (path, title, sub = "", i = "") =>
  `<a class="rowlink" href="${link(path)}">${i ? '<span class="ico">' + icon(i) + "</span>" : ""}<span>${esc(title)}<small>${esc(sub)}</small></span>${icon("chevron-right")}</a>`;
const routeNames = () => ({
  home: "Beam WRT",
  routers: t("Мои роутеры", "My routers", "我的路由器"),
  build: t("Конструктор прошивки", "Firmware builder", "固件构建"),
  learn: t("Практикум", "Tutorials", "使用教程"),
  sos: t("SOS · Восстановление", "SOS · Recovery", "SOS · 恢复"),
  stability: t("Стабильность", "Stability", "稳定性"),
  admin: t("Управление сайтом","Site administration","网站管理"),
  community: t("Сообщество", "Community", "社区"),
  about: t("О проекте", "About", "关于项目"),
  devices: t("Устройства", "Devices", "设备"),
  store: t("Магазин", "Store", "商店"),
  demo: t("Демо LuCI", "LuCI demo", "LuCI 演示"),
  themes: t("Темы", "Themes", "主题"),
  docs: t("Инструкции", "Guides", "文档"),
  releases: t("Релизы", "Releases", "版本"),
  help: t("Диагностика", "Troubleshooting", "诊断"),
  status: t("Состояние сервисов", "Service status", "服务状态"),
  support: t("Поддержать проект", "Support Beam WRT", "支持项目"),
  install: t("Установка", "Installation", "首次安装"),
  update: t("Обновление", "Upgrade", "升级"),
});
let names = routeNames();
if(initial.route==="docs" && /^[a-z0-9-]+$/.test(oldAnchor) &&
   !Object.hasOwn(names,oldAnchor))
  history.replaceState(null,"","#docs/"+oldAnchor);
const sections = ["devices", "build", "store", "demo", "docs", "community"];
const logo =
  '<a class="brand" href="#home"><img alt="" width="36" height="36" src="' + siteRoot + 'assets/logo.svg"><span translate="no">Beam WRT</span></a>';
const modal = $("dialog");
let device = models.find((m) => m.id === (params.get("device") || initial.device)) || models[0],
  controller;
if (
  params.has("device") &&
  !models.some((m) => m.id === params.get("device"))
) {
  const u = new URL(location.href);
  u.searchParams.delete("device");
  u.hash = "devices";
  history.replaceState(null, "", u);
}
const catalogs = new Map();
function catalog() {
  const id = device.id;
  if (!catalogs.has(id))
    catalogs.set(
      id,
      fetch(siteRoot + id + ".json")
        .then((r) => {
          if (!r.ok) throw Error(r.status);
          return r.json();
        })
        .catch((err) => {
          catalogs.delete(id);
          throw err;
        }),
    );
  return catalogs.get(id);
}
const repo = () => "https://github.com/" + device.repo;
function toggle(dark) {
  document.body.classList.toggle("dark", dark);
  $("#view")?.toggleAttribute("data-light", !dark);
  document.querySelector('meta[name="theme-color"]').content = dark
    ? "#070d18"
    : "#fafbfc";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  $("#tone").innerHTML = icon(dark ? "sun" : "moon");
  $("#tone").setAttribute("aria-pressed", dark);
}
let shellKey, shellController;
function chrome(route) {
  document.documentElement.lang = lang;
  $(".skip").textContent = t("К содержимому", "Skip to content", "跳至内容");
  document.title = !location.hash && lang===initialLang ? initialTitle :
    route === "home"
      ? t(
          "Beam WRT · Прошивка на базе OpenWrt",
          "Beam WRT · OpenWrt firmware",
          "Beam WRT · OpenWrt 固件",
        )
      : names[route] + " · Beam WRT";
  const nextShell = lang+"/"+device.id;
  if(shellKey===nextShell){
    for(const a of document.querySelectorAll("header nav a, .map-links a, footer .site-group a")){
      if((a.dataset.navigate || a.getAttribute("href"))==="#"+route)a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    }
    return;
  }
  shellKey=nextShell;
  shellController?.abort();
  shellController=new AbortController();
  const groups = [
    [t("Прошивка","Firmware","固件"),["devices","routers","build","store","releases"]],
    [t("Начало работы","Get started","入门"),["install","update","demo","themes","learn"]],
    [t("Помощь","Help","帮助"),["docs","help","sos","stability","status"]],
    [t("Проект","Project","项目"),["about","community","support"]]
  ];
  const navLink = (k, label = names[k]) =>
    `<a href="#${k}"${k === route ? ' aria-current="page"' : ''}>${label}</a>`;
  const group = ([title, keys], extra = "") =>
    `<div class="site-group"><strong>${title}</strong>${keys.map(k => navLink(k)).join("")}${extra}</div>`;
  const language = id => `<select id="${id}" aria-label="${t("Язык","Language","语言")}"><option value="ru">RU</option><option value="en">EN</option><option value="zh">中文</option></select>`;
  const menuLabel = t("Все разделы","All sections","所有栏目");
  $("header").innerHTML =
    `<div class="wrap line">${logo}
    <nav aria-label="${t("Основные разделы","Main navigation","主导航")}">${sections.map(k => navLink(k,k==="build"?t("Конструктор","Builder","构建"):names[k])).join("")}</nav>
    <button id="menu" popovertarget="site-map" aria-label="${menuLabel}"><span>${t("Ещё","More","更多")}</span>${icon("chevron-down")}${icon("menu")}</button>
    <div id="site-map" popover="auto">
      <div class="map-head"><strong>${menuLabel}</strong>${language("menu-language")}<button popovertarget="site-map" popovertargetaction="hide" aria-label="${t("Закрыть","Close","关闭")}">${icon("x")}</button></div>
      <div class="map-links">${groups.map(g=>group(g)).join("")}</div>
      <a class="source" href="${repo()}">${icon("github")} GitHub ${icon("arrow-up-right")}</a>
    </div>
    <div class="tools"><button id="search" aria-label="${t("Поиск", "Search", "搜索")}" aria-keyshortcuts="Control+k Meta+k">${icon("search")}</button>
    <button id="tone" aria-label="${t("Тёмная тема", "Dark mode", "深色模式")}"></button>
    ${language("language")}
 <a id="account" href="${location.hostname==='beamwrt.cc'||['localhost','127.0.0.1'].includes(location.hostname)?'':'https://beamwrt.cc/'}#community/profile"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0116 0v2" stroke-linecap="round"/></svg><b>${t("Войти","Sign in","登录")}</b></a>
 </div></div>`;
  const map = $("#site-map");
  map.addEventListener("click", e => {
    if (e.target.closest("a")) map.hidePopover();
  });
  $("footer").innerHTML = `<div class="wrap site-foot">
    <div class="foot-mark">${logo}<a href="${repo()}">${icon("github")} GitHub</a></div>
    ${groups.map((g,i)=>group(g,i===3?`<a href="${device.forum}">4PDA</a><a href="${repo()}/issues">GitHub Issues</a>`:"")).join("")}
    <div class="legal"><a href="${siteRoot}privacy.html${t("","#english","#chinese")}">${t("Конфиденциальность","Privacy","隐私")}</a></div>
  </div>`;
  for(const link of document.querySelectorAll("footer a[href^='#']")){
    const key=link.hash.slice(1);
    const path={devices:"devices",build:"build",install:"install",themes:"themes",
      docs:"docs/"+device.id,store:"store/"+device.id,releases:"changelog/"+device.id,support:"support"}[key];
    if(path){
      link.dataset.navigate=link.hash;
      link.href=publicPath(lang,path);
    }
  }
  const account=$("#account")
  if(account.origin===location.origin){
    account.setAttribute("aria-haspopup","dialog")
    account.onclick=async e=>{
      if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
      e.preventDefault()
      try{
       const {signIn}=await import("./signin.js")
       if(!account.isConnected)return
       if(!account.hasAttribute("aria-haspopup"))location.hash="community/profile"
       else signIn(t)
      }catch{location.hash="community/profile"}
    }
  }
  account.setAttribute("aria-label", t("Войти или создать профиль","Sign in or create profile","登录或注册"))
  if (location.hostname==="beamwrt.cc")
    import("./social.js").then(m=>m.methods()).then(info=>{
      if(!account.isConnected||!info?.handle)return
      showProfile(info.handle)
    }).catch(()=>{})
  $("#menu-language").value = $("#language").value = lang;
  $("#menu-language").onchange = $("#language").onchange = (e) => {
    lang = e.target.value;
    names = routeNames();
    save("lang", lang);
    setURL();
    render();
  };
  toggle(pref("tone", "dark") === "dark");
  $("#tone").onclick = () => {
    const dark = !document.body.classList.contains("dark");
    save("tone", dark ? "dark" : "light");
    toggle(dark);
  };
  $("#search").onclick = search;
  $("#close").innerHTML = icon("x");
  $("#close").ariaLabel = t("Закрыть", "Close", "关闭");
}
document.addEventListener("click",event=>{
  const a=event.target.closest("a[data-navigate]");
  if(!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)return;
  event.preventDefault();
  location.hash=a.dataset.navigate;
});
function setURL() {
  const u = new URL(location.href);
  u.searchParams.set("lang", lang);
  u.searchParams.set("device", device.id);
  history.replaceState(null, "", u);
}
function openPopup(title, content) {
  $("#modalName").textContent = title;
  $("#popup").innerHTML = content;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
$("#close").onclick = () => modal.close();
modal.addEventListener("click", (e) => {
  if (e.target.closest("a")) modal.close();
});
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") {
    e.preventDefault();
    $("#site-map")?.hidePopover();
    if (!$("dialog[open]") || modal.open) search();
  }
});
function search() {
  const hint = t(
    "Например, extroot или adguardhome",
    "Try extroot or adguardhome",
    "例如 extroot 或 adguardhome",
  );
  openPopup(
    t("Поиск по сайту", "Search Beam WRT", "站内搜索"),
    `<input type="search" aria-label="${hint}" placeholder="${hint}" autocomplete="off"><div id="hits" aria-live="polite"></div>`,
  );
  const input = $("#popup input"),
    hits = $("#hits");
  let seq = 0;
  input.oninput = async () => {
    const n = ++seq,
      q = input.value.trim().toLowerCase();
    if (!q) {
      hits.innerHTML = [
        "routers",
        "build",
        "learn",
        "sos",
        "install",
        "update",
        "store",
        "docs",
        "help",
        "status",
        "community",
        "stability",
      ]
        .map((k) => row(k, names[k]))
        .join("");
      return;
    }
    const [guides, items] = await Promise.allSettled([
      searchDocs(device, lang, q),
      catalog(),
    ]);
    if (n !== seq || !modal.open) return;
    const g = (guides.value || []).slice(0, 5),
      pkgs = (items.value || [])
        .filter((x) => x.name.toLowerCase().includes(q) || packageText(x,lang).toLowerCase().includes(q))
        .sort(
          (a, b) =>
            Number(b.name.toLowerCase() === q) -
            Number(a.name.toLowerCase() === q),
        )
        .slice(0, 5);
    const docs = g
      .map((x) => row("docs/" + x.slug, x.title, names.docs + (x.lang===lang ? "" : " · "+x.lang.toUpperCase()), "book-open"))
      .join("");
    const shop = pkgs
      .map((x) => row("store/" + x.name, x.name, packageText(x,lang), "package"))
      .join("");
    const pages = Object.keys(names)
      .filter((k) => (k + " " + names[k]).toLowerCase().includes(q))
      .map((k) => row(k, names[k]))
      .join("");
    hits.innerHTML =
      (pkgs[0]?.name.toLowerCase() === q ? shop + docs : docs + shop) + pages ||
      t("Ничего не найдено", "No matches", "未找到结果");
    if (!items.value || !guides.value)
      hits.append(
        t(
          "Часть данных не загрузилась",
          "Some results are unavailable",
          "部分结果暂不可用",
        ),
      );
  };
  input.focus();
  input.oninput();
}
function showProfile(handle) {
  const account = $("#account");
  if (!handle || account?.origin !== location.origin) return;
  const signed=t("Профиль","Profile","个人资料");
  account.querySelector("b").textContent=signed
  account.setAttribute("aria-label",signed+" @"+handle)
  account.title="@"+handle
  account.removeAttribute("aria-haspopup")
  account.onclick=null
  trackAlerts(account,handle,t,shellController.signal);
}
function devices() {
  return models
    .map(
      (d) =>
        `<article class="device"><img src="${siteRoot}assets/${d.art}" alt="${d.name}"><div><span class="stable"><i class="green"></i>Beam WRT ${d.version}</span><h3>${d.name} · ${d.model}</h3><p>${d.specs.join("　·　")}</p></div><div class="flow"><a class="btn" href="?device=${d.id}&lang=${lang}#devices/${d.id}">${t("Совместимость", "Compatibility", "兼容性")}${icon("arrow-right")}</a></div></article>`,
    )
    .join("");
}
function home(root) {
  root.toggleAttribute("data-light", !document.body.classList.contains("dark"));
  const shadow = root.attachShadow({ mode: "open" });
  shadow.innerHTML =
    "<style>" +
    classicCss +
    '</style><div class="home">' +
    classic[lang].replaceAll('src="./assets/','src="'+siteRoot+'assets/') +
    "</div>";
  draw(shadow.querySelector("canvas"));
  dashboard(shadow, { device, lang, t, icon, names });
  summary(shadow,{lang,t,icon,models});
}
async function details(root, args, signal) {
  if (!args.length || args[0] === "request") {
    const request = args[0] === "request";
    root.innerHTML = `<nav class="model-tabs" aria-label="${names.devices}">
      <a href="#devices" ${request ? "" : 'aria-current="page"'}>${t("Поддерживаемые","Supported","已支持")}</a>
      <a href="#devices/request" ${request ? 'aria-current="page"' : ""}>${t("Предложить модель","Request a model","申请适配")}</a>
    </nav><div data-models></div>`;
    const panel = root.querySelector("[data-models]");
    if (request) {
      const {requests} = await import("./model-requests.js");
      if (!signal.aborted) requests(panel,{models,t,icon,esc,signal,showProfile});
    } else {
      panel.innerHTML = devices() + `<aside class="model-tip">${icon("router")}<div><strong>${t("Не нашли свой роутер?","Missing your router?","没有您的路由器？")}</strong><p>${t("Сверьте модель и ревизию на наклейке, прошивка от другой модели не подойдёт","Check the model and revision on the label. Never flash another model’s firmware.","请核对标签上的型号和硬件版本，请勿刷入其他型号的固件。")}</p></div><a class="btn" href="#devices/request">${t("Посмотреть заявки","View requests","查看申请")}${icon("arrow-right")}</a></aside>`;
    }
    return;
  }
  const d = device;
  root.innerHTML = `<article class="device"><img alt="${d.name}" src="${siteRoot}assets/${d.art}"><div><h3>${d.name} · ${d.model}</h3><p>${d.specs.join(" · ")}</p><p>Beam WRT ${d.version}</p></div><div class="flow"><a class="btn primary" href="#install">${names.install}</a><a class="btn" href="#update">${names.update}</a></div></article>
 <h2 class="subhead">${t("Совместимость", "Compatibility", "兼容性")}</h2>
 ${
   d.id === "rc06"
     ? [
         [
           "Xiaomi U-Boot · 2 × 40 MiB",
           t(
             "Можно установить Beam WRT или обновить её, второй слот останется запасным, если вы не отдали его под пакеты",
             "Install or upgrade. A second firmware slot is available unless reclaimed for storage.",
             "支持首次安装和升级，备用槽未改作存储时可用。",
           ),
         ],
         [
           "QWRT · 80 + 28 MiB",
           t(
             "Можно только обновить Beam WRT, слот один, автоотката нет",
             "Upgrade existing Beam WRT. Single slot, no automatic rollback.",
             "仅支持升级已有 Beam WRT，单槽无法自动回滚。",
           ),
         ],
         [
           "RC06 · 111 MiB",
           t(
             "Только для перехода с тестовой 1.6.5 после проверки BUILD и UBI, автоотката нет",
             "Only the documented 1.6.5 test build after BUILD and UBI checks. No automatic rollback.",
             "仅适用于指定 1.6.5 测试版，须确认 BUILD 和 UBI，无自动回滚。",
           ),
         ],
       ]
         .map(([a, b]) => row("docs/qwrt-install", a, b, "layers"))
         .join("")
     : row("docs", names.docs)
 }
 <h2 class="subhead">${t("Перед установкой", "Before installation", "安装前")}</h2>
 ${row("docs/mtd-backup", t("Резервная копия", "Backup", "备份"), "MTD · MIBIB", "hard-drive")}${row("docs/3-rollback-and-problems", t("Восстановление", "Recovery", "恢复"), "", "rotate-ccw")}${row("releases", names.releases, d.version, "git-branch")}
 <div class="acts"><a href="${repo()}/issues?q=is%3Aissue+is%3Aopen">${t("Открытые вопросы на GitHub", "Open GitHub issues", "GitHub 未解决问题")} ↗</a></div>`;
}
function themes(root) {
  root.className = "themes";
  root.innerHTML =
    `<p>${t("Скриншоты и видео из LuCI", "LuCI screenshots and recordings from the project documentation.", "项目文档中的 LuCI 截图和录屏。")}</p>` +
    [
      [
        "Arrakis",
        "overview.jpg",
        "login.jpg",
        "moons.jpg",
        "traveller.jpg",
        "wireless.jpg",
      ],
      [
        "Nimbus",
        "nimbus-dark.webp",
        "nimbus-light.webp",
        "nimbus-oled.webp",
        "nimbus-search.webp",
      ],
    ]
      .map(
        ([name, ...shots]) =>
          `<section><div class="sectionhead"><h2>${name}</h2><a class="btn primary" href="#demo/${name.toLowerCase()}">${icon("play")}${names.demo}</a></div><div class="flow">${shots.map((src, i) => `<button class="btn" data-shot="${src}" aria-pressed="${i === 0}">${(name === "Nimbus" ? t(["Тёмная", "Светлая", "OLED", "Поиск"], ["Dark", "Light", "OLED", "Search"], ["深色", "浅色", "OLED", "搜索"]) : t(["Обзор", "Вход", "Луны", "Странница", "Wi-Fi"], ["Overview", "Login", "Moons", "Traveler", "Wi-Fi"], ["概览", "登录", "双月", "旅人", "无线"]))[i]}</button>`).join("")}<button class="btn" data-movie>${icon("play")}${t("Видео", "Video", "视频")}</button></div><img loading="lazy" src="${siteRoot}assets/${shots[0]}" alt="${name}"><video controls playsinline preload="none" hidden src="${siteRoot}assets/${name.toLowerCase()}.mp4"></video></section>`,
      )
      .join("") +
    `<div class="more-skins">${luciThemes.slice(2).map(x=>`<a class="panel" href="#demo/${x.id}"><img loading="lazy" src="${siteRoot}assets/${x.src}" alt=""><strong>${x.name} · ${names.demo} ▷</strong></a>`).join("")}</div>`+
    row(
      "docs/themes",
      t("Как сменить тему", "How to change themes", "切换主题"),
    );
  for (const section of root.querySelectorAll("section")) {
    const vid = section.querySelector("video"),
      img = section.querySelector("img");
    for (const b of section.querySelectorAll("button"))
      b.onclick = () => {
        for (const e of section.querySelectorAll("button"))
          e.setAttribute("aria-pressed", e === b);
        vid.hidden = !!b.dataset.shot;
        img.hidden = !vid.hidden;
        if (vid.hidden) {
          vid.pause();
          img.src = siteRoot+"assets/" + b.dataset.shot;
        } else vid.play().catch(() => {});
      };
  }
}
function status(root) {
  const s = device.status;
  const services = [
    [
      "images",
      t("Файлы прошивки", "Firmware files", "固件文件"),
      t(
        "Проверяем, скачиваются ли ZIP и sysupgrade, сверяем SHA-256 с данными релиза",
        "ZIP and sysupgrade reachability, SHA-256 from release metadata and checksum file.",
        "检查 ZIP 和 sysupgrade 的可访问性及校验文件。",
      ),
    ],
    [
      "packages",
      t("Репозиторий пакетов", "Package feed", "软件包源"),
      (s.indexes?.join(" / ") || "") +
        " · " +
        t(
          "Сверили индексы и один пакет APK с GitHub",
          "Checks index files and one sample APK against GitHub.",
          "对比 GitHub 上的索引和一个样例 APK。",
        ),
    ],
    [
      "store",
      t("Поиск в магазине", "Store search", "商店搜索"),
      t(
        "Проверяем, находит ли магазин AdGuard Home через API",
        "Checks the AdGuard Home search via the API.",
        "通过 API 搜索 AdGuard Home。",
      ),
    ],
    [
      "jobs",
      t("Сборки пакетов", "Package builds", "软件包构建"),
      t(
        "Последний запуск GitHub Actions, сюда входят и проверки очереди",
        "Last completed GitHub Actions run, including queue checks.",
        "最近一次完成的 GitHub Actions 运行，包含队列检查。",
      ) + (s.jobAt ? " " + new Date(s.jobAt).toLocaleString(lang) : ""),
    ],
    [
      "ingress",
      t("Приёмник крашлогов", "Crash report endpoint", "崩溃报告入口"),
      t(
        "Проверили, отвечает ли сервис, отчёт не отправляли, доставку в GitHub не проверяли",
        "Only the gateway response was checked. No report was submitted or checked in GitHub.",
        "仅检查入口响应。未提交报告，也未验证 GitHub 收件情况。",
      ),
    ],
  ];
  root.innerHTML = `<p class="description">${t("Проверено при сборке сайта", "Checked at site build time", "网站构建时检查")} · ${new Date(s.at).toLocaleString(lang)} · ${device.name} v${device.version}</p>
 ${Date.now() - Date.parse(s.at) > 7 * 3600000 ? "<p>" + t("Данные устарели", "Stale snapshot", "数据已过期") + "</p>" : ""}
 <div class="statgrid">${services.map(([key, label, detail]) => `<div class="panel"><span class="state ${s[key] ? "" : "warn"}">${s[key] ? icon("circle-check") + t("Проверка пройдена", "Check passed", "检查通过") : icon("triangle-alert") + (s[key] === false ? t("Проверка не пройдена", "Check failed", "检查失败") : t("Нет данных", "Unknown", "暂无数据"))}</span><h3>${label}</h3><p>${detail}</p></div>`).join("")}</div>
 <a class="textlink" href="${repo()}/actions/workflows/package-request.yml">GitHub Actions ↗</a>`;
}
function support(root) {
  root.innerHTML = `<p class="description">${t("Beam WRT бесплатна, если хотите помочь, попробуйте новую версию, расскажите об ошибке или поддержите проект", "Beam WRT is free. You can test a release, report a bug or donate to support development.", "Beam WRT 免费提供。欢迎测试版本、报告问题或捐赠。")}</p>
 <div class="acts"><a class="btn primary" href="https://web.tribute.tg/d/WDb">Tribute · ${t("В рублях", "RUB", "卢布")} ₽</a><a class="btn" href="https://web.tribute.tg/d/WhK">Tribute · ${t("В евро", "EUR", "欧元")} €</a><a class="btn" href="#docs/support/crypto">USDT · ETH · SOL · BTC</a></div>
 ${row("help", t("Подготовить отчёт об ошибке", "Prepare a bug report", "准备问题报告"))}`;
}
function releases(root) {
  root.innerHTML =
    `<div class="flow"><span class="stable"><i class="green"></i>${device.name} · v${device.version}</span><a class="btn primary" href="#update">${names.update}</a></div>` +
    device.history
      .map(
        (r) =>
          `<div class="release"><div><h3>v${r.version}</h3><small>${date(r.date)}</small></div><p>${esc(r.notes[lang])}</p><a class="textlink" href="${r.url}">GitHub ↗</a></div>`,
      )
      .join("") +
    `<div class="acts"><a href="${repo()}/releases">${t("Все версии", "All releases", "全部版本")} ↗</a></div>`;
}
const modules = {
  routers: "profiles",
  learn: "academy",
  sos: "academy",
  build: "builder",
  admin: "admin",
  community: "hub",
  stability: "hub",
  docs: "reader",
  demo: "demo",
  store: "store",
  help: "diag",
};
async function render() {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  document.querySelector("#signin")?.close();
  capturePair();
  modal.close();
  const [key, ...args] = (location.hash.slice(1) || initial.route || "home")
    .split("/")
    .map((v) => {
      try {
        return decodeURIComponent(v);
      } catch {
        return "";
      }
    });
  const route = Object.hasOwn(names, key) ? key : "home";
  if (route === "devices" && args[0] && args[0] !== "request") {
    const selected = models.find((d) => d.id === args[0]);
    if (selected) {
      device = selected;
      if(location.hash) setURL();
    } else args.length = 0;
  }
  const lib = library(),
    selected = matchModel(lib.current, models);
  if (selected) device = selected;
  if (
    lib.current &&
    args.length &&
    route === "devices" &&
    args[0] !== "request" && args[0] !== selected?.id
  )
    args.length = 0;
  const blocked = restricted(route, lib.current, selected);
  chrome(route);
  const main = $("main");
  main.className = route === "home" ? "" : "wrap";
  const ctx = { device, args, lang, t, link, route, icon, signal, catalog, models };
  main.innerHTML =
    route === "home"
      ? '<div id="view"></div>'
      : `<section class="page wrap-inner"><div class="path"><a href="#home">Beam WRT</a>${icon("chevron-right")}<a href="#devices">${device.name} · ${device.model}</a>${icon("chevron-right")}${names[route]}</div>${["docs", "demo", "store"].includes(route) ? "" : "<h1>" + names[route] + "</h1>"}<div id="view" aria-busy="true">…</div></section>`;
  const root = $("#view");
  const general = ["admin","community","routers","about","support","status"].includes(route) ||
    (route === "devices" && (!args.length || args[0] === "request"));
  if (general || (lib.current && !selected)) {
    const crumb = main.querySelector(".path a[href='#devices']");
    if (crumb && general) {
      crumb.nextElementSibling?.remove();
      crumb.remove();
    } else if (crumb) {
      crumb.textContent = names.routers;
      crumb.href = "#routers";
    }
  }
  if (route==="community" && args[0]==="profile") {
    const trail=main.querySelector(".path")
    trail.lastChild?.remove()
    const a=document.createElement("a")
    a.href="#community"
    a.textContent=names.community
    trail.append(a)
  }
  window.scrollTo(0, 0);
  try {
    if (blocked || (route === "routers" && lib.current && !selected))
      root.replaceChildren();
    else if (route === "home") home(root);
    else if (route === "devices") await details(root, args, signal);
    else if (route === "themes") themes(root);
    else if (route === "status") {
      status(root);
      builds(root, ctx);
    } else if (route === "about") about(root, ctx);
    else if (route === "support") { support(root); gifts(root,ctx); }
    else if (route === "releases") {
      releases(root);
      compare(root, ctx);
      notifications(root, ctx);
    } else {
      const module = await import(
        "./" + (modules[route] ? modules[route] + ".js" : device.wizard)
      );
      if (signal.aborted) return;
      await module.render(root, ctx);
      if (route === "sos") offlineInfo(root, t);
    }
  } catch (err) {
    console.error(err);
    root.innerHTML =
      "<p>" +
      t(
        "Раздел не открылся, обновите страницу или вернитесь на основной сайт",
        "Could not load the section. Refresh or use the main site.",
        "加载失败，请刷新或访问主站。",
      ) +
      '</p><a class="btn" href="'+siteRoot+'">Beam WRT ↗</a>';
  } finally {
    if (
      !(route === "devices" && args[0] === "request") && !blocked &&
      ["help", "docs", "devices", "status", "releases"].includes(
        route,
      ) &&
      root.isConnected
    ) {
      const more = {
        help: ["sos", "routers"],
        docs: ["learn", "sos"],
        devices: ["routers", "build"],
        status: ["stability"],
        releases: ["stability"],
      };
      root.insertAdjacentHTML(
        "beforebegin",
        '<div class="quickjump">' +
          more[route]
            .map((k) => '<a href="#' + k + '">' + names[k] + " ↗</a>")
            .join("") +
          "</div>",
      );
    }
    if (
      !signal.aborted &&
      (route === "routers" ||
        (lib.current &&
          [
            "home",
            "install",
            "store",
            "update",
            "build",
            "docs",
            "help",
            "learn",
            "sos",
            "releases",
            "devices",
          ].includes(route)))
    )
      localPanel(
        root,
        { models, t, route, names, redraw: render, icon },
        lib,
        blocked,
      );
    if (!signal.aborted && route === "routers") {
      const cards = document.createElement("div");
      cards.className = "router-sources";
      cards.append(root.querySelector(".local-library"));
      root.prepend(cards);
      devicePanel(cards, t, route);
      for (const heading of cards.querySelectorAll("section > h2")) {
        heading.insertAdjacentHTML("afterbegin", icon(heading.closest(".paired") ? "network" : "monitor"));
      }
    }
    root.removeAttribute("aria-busy");
  }
}
start();
addEventListener("storage", (e) => {
  if (e.key === libraryKey || e.key === null) render();
});
addEventListener("beam-session", () => {
  shellKey=null;
  render();
});
addEventListener("hashchange", render);
render();
