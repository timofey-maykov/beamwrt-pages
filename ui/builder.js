import {attachPreview} from "./theme-preview.js";
import { themes as availableThemes } from "./theme-list.js";
import { gallery } from "./ready-images.js";
import { siteRoot } from "./site-path.js";
import { imageJob } from "./image-job.js";
import { collections, conflictText, plan, validate } from "./collections.js";

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function bundled(device) {
  return device.latest?.version === device.version ? device.latest?.included ?? [] : [];
}
export function kit(names, index, device) {
  const selected = validate(names, index);
  const sizes = selected.map(n => index.get(n).apk?.["installed-size"]);
  const knownSizes = sizes.filter(x => Number.isSafeInteger(x) && x >= 0);
  const base = new Set(bundled(device));
  const included = selected.filter(n => base.has(n));
  const packages = selected.filter(n => !base.has(n));
  const details = plan(packages, index, device.status?.kernel, base);
  const unavailable = packages.filter(
    (name) => !index.get(name).ready && !index.get(name).allowed,
  );
  const request = packages.filter(
    (name) => !index.get(name).ready && index.get(name).allowed,
  );
  const blocked =
    details.conflicts.length || unavailable.length || !packages.length;
  return {
    ...details,
    selectedBytes: knownSizes.reduce((sum, x) => sum + x, 0),
    selectedKnown: knownSizes.length,
    imageBytes: device.latest?.version === device.version ? device.latest?.imageBytes : undefined,
    included,
    allIncluded: included.length > 0 && !packages.length,
    unavailable,
    request,
    file: blocked
      ? null
      : {
          schema: "beam-packages-v1",
          device: device.id,
          version: device.version,
          packages,
        },
  };
}

export async function render(root, ctx) {
  const { t, device, lang, link, icon, signal } = ctx;
  const list = await ctx.catalog();
  if (signal?.aborted) return;
  const index = new Map(list.map((p) => [p.name, p]));
  const key = "beam-packages-" + device.id;
  const themeKey = "beam-theme-plan-" + device.id;
  const selectable = pkg => bundled(device).includes(pkg)||index.get(pkg)?.ready||index.get(pkg)?.allowed;
  const themes = availableThemes.filter(x=>selectable(x.pkg)||x.id==="volna");
  const defaultTheme = themes.find(x => bundled(device).includes(x.pkg))?.name ?? themes[0]?.name ?? "";
  const autoKey = themeKey + "-added";
  let autoTheme = "", theme = defaultTheme,
    selected = [],
    stored = true,
    discarded = false;
  try {
    theme = themes.find(x=>selectable(x.pkg)&&x.name===localStorage.getItem(themeKey))?.name ?? defaultTheme;
    autoTheme = localStorage.getItem(autoKey) || "";
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    selected = validate(
      raw.filter((x) => index.has(x)),
      index,
    );
    discarded = raw.length !== selected.length;
  } catch {
    stored = false;
  }
  const mb = (n) =>
    n < 1048576
      ? (n / 1024).toLocaleString(lang, { maximumFractionDigits: 1 }) + " KiB"
      : (n / 1048576).toLocaleString(lang, { maximumFractionDigits: 1 }) +
        " MiB";
  const inImage = t("Уже в образе", "Already included", "已包含");
  const tag = (name) => {
    if (bundled(device).includes(name)) return inImage;
    const p = index.get(name);
    return p.ready
      ? p.apk?.["installed-size"] != null
        ? mb(p.apk["installed-size"])
        : "APK"
      : p.allowed
        ? t("По запросу", "On request", "按需构建")
        : t("Только рецепт", "Recipe only", "仅配方");
  };
  const bundles = collections(t)
    .filter((x) => x.icon !== "monitor")
    .map((x) => ({ ...x, names: x.names.filter((n) => index.has(n)) }))
    .filter((x) => x.names.length);
  const pick = (name) =>
    `<label><input type="checkbox" data-kit-pkg="${esc(name)}"><span>${esc(name)}</span><small>${tag(name)}</small></label>`;
  const showTheme = device.demo && themes.length;
  function currentTheme() {
    return themes.find(x=>x.name===theme);
  }
  function syncTheme() {
    const pkg=currentTheme()?.pkg;
    if(!bundled(device).includes(pkg) && !selected.includes(pkg)) theme=defaultTheme;
    if(currentTheme()?.pkg!==autoTheme || bundled(device).includes(autoTheme)) autoTheme="";
  }
  syncTheme();
  root.innerHTML = `<div class="kit">
 <div class="kit-base panel"><img src="${siteRoot}assets/${esc(device.art)}" alt=""><div><small>${esc(device.name)} · ${esc(device.model)}</small><h2>Beam WRT ${esc(device.version)}</h2><p>${t("Выберите пакеты для прошивки или сохраните список, чтобы установить их позже через LuCI", "Select packages for your image or save a list for LuCI.", "请选择软件包构建镜像，或保存列表以便在 LuCI 中安装。")}</p></div><a href="#devices">${t("Сменить модель", "Change device", "切换设备")}${icon("chevron-right")}</a></div>
 ${device.id==="rc06" ? `<div data-kit-tabs><button class="btn" aria-pressed="true">${t("Свой образ","Custom image","自定义固件")}</button><button class="btn" data-browse aria-pressed="false">${t("Готовые образы","Ready images","现成固件")}</button></div><section data-gallery hidden></section>` : ""}
 <div class="kit-grid"><div>
 <div class="kit-step-links">
 ${showTheme?`<button type="button" data-step=".kit-themes">${t("Темы","Themes","主题")}</button>`:""}
 <button type="button" data-step=".kit-find">${t("Пакеты","Packages","软件包")}</button>
 <button type="button" data-step=".kit-total">${t("Состав сборки","Selection","已选软件包")}</button>
 </div>
 ${
   showTheme
     ? `<h2>${t("Оформление LuCI", "LuCI appearance", "LuCI 外观")}</h2>
 <div class="kit-themes">${themes.map(({name,id,src,pkg}) =>
       `<div class="theme-choice"><button type="button" data-enlarge-skin="${id}" aria-label="${t("Увеличить","Enlarge","放大")} ${name}"><img src="${siteRoot}assets/${src}" alt="">${icon("zoom-in")}</button><label>
       <span><input type="radio" name="kit-theme" value="${name}" ${theme===name?"checked":""} ${selectable(pkg)?"":"disabled"}>${id==="volna"&&lang==="ru"?"Волна · Volna":name}</span>
       <small>${!selectable(pkg)?t("Только в демо","Demo only","仅限演示"):bundled(device).includes(pkg)?inImage:index.get(pkg)?.ready?t("Добавить из фида","Add from feed","从软件源添加"):t("По запросу","On request","按需构建")}</small></label><a href="#demo/${id}">${icon("play")}${t("Демо","Demo","演示")}</a></div>`
   ).join("")}</div>
 <p><small>${t("Выберите тему и откройте демо под её карточкой. Недостающую тему добавим в сборку, включить её можно в LuCI после обновления.","Try each theme in the interactive demo. Missing themes are added to your build. Activate in LuCI after upgrading.","每个主题均可交互预览。缺少的主题将加入固件，升级后请在 LuCI 启用。")}</small></p>`
     : ""
 }
 <h2>${t("Пакеты", "Packages", "软件包")}</h2>
 <p>${t("Список общий с магазином, добавьте пакеты здесь или найдите их в каталоге", "Shared with the store. Choose apps here or find more in the catalog.", "与商店共用清单，可在这里选择或在目录中查找更多应用。")}</p>
 <label class="kit-find">${t("Поиск по каталогу OpenWrt", "Search the OpenWrt catalog", "搜索 OpenWrt 目录")}<input type="search" placeholder="nload, jq-full, kmod-usb…" autocomplete="off"></label>
 <div class="kit-hits kit-bundles" aria-live="polite" hidden></div>
 <div class="kit-bundles">${bundles.map(({ names, title, icon: i }) => `<section class="panel"><h3>${icon(i)}${title}</h3>${
   names.includes("roamd") && names.includes("usteer")
     ? `<p>${t("Выберите roamd или usteer, пакет luci-app-usteer добавит usteer автоматически", "Choose roamd or usteer. The luci-app-usteer package adds usteer automatically.", "请选择 roamd 或 usteer，luci-app-usteer 会自动安装 usteer。")}</p>`
     : ""
 }${names.map(pick).join("")}</section>`).join("")}</div>
 <a class="btn" href="#store">${icon("search")}${t("Весь каталог", "Full catalog", "全部目录")}</a></div>
 <div><section class="panel kit-total"><div class="kit-stats" aria-live="polite"></div>
 <details class="kit-details" open><summary>${t("Состав сборки", "Selection", "已选软件包")}</summary>
 <div class="kit-selected"></div>
 <div class="kit-report"></div></details>
 <output role="status"></output>
 <div class="image-job"></div>
 <details class="kit-more"><summary>${t("Экспорт и инструкции", "Export and guides", "导出与指南")}</summary>
 <button class="btn" data-kit-export>${icon("download")}${t("Скачать список JSON", "Download JSON list", "下载 JSON 清单")}</button>
 <p><small>${t("В файле только модель, версия и названия пакетов, если в LuCI нет импорта, найдите их по имени и проверьте план установки", "The file holds package names, release and device only. If LuCI has no import option, search by name. Review the plan on your router before installing.", "文件仅含包名、版本与型号。若 LuCI 商店不支持导入，请按名称搜索。安装前请在路由器上检查计划。")}</small></p>
 <h3>${t("Официальный образ", "Official image", "官方镜像")}</h3>
 <div class="kit-links"><a href="#install">${t("Первая установка", "First install", "首次安装")}${icon("chevron-right")}</a><a href="#update">${t("Обновление", "Upgrade", "升级")}${icon("chevron-right")}</a><a href="#docs/store">${t("Установка пакетов", "Install packages", "安装软件包")}${icon("chevron-right")}</a></div>
 </details></section></div></div></div>`;
  const $ = (selector) => root.querySelector(selector);
  for(const button of root.querySelectorAll(".kit-step-links button")){
    button.onclick=()=>{
      const target=$(button.dataset.step);
      target.tabIndex=-1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"start"});
    };
  }
  attachPreview(root,themes,t,icon);
  const status = $(".kit output");
  const download = $("[data-kit-export]");
  const block = (label, items) =>
    items.length
      ? `<details><summary>${label} · ${items.length}</summary><div class="tags">${items.map((n) => (index.has(n) ? `<a href="${link("store/" + n)}">${esc(n)}</a>` : `<code>${esc(n)}</code>`)).join("")}</div></details>`
      : "";
  const updateBuild = imageJob(root, ctx);
  gallery(root, ctx, () => selected, esc);
  const hits = $(".kit-hits");
  $(".kit-find input").oninput = (ev) => {
    const q = ev.target.value.trim().toLowerCase();
    hits.hidden = !q;
    if (!q) {
      hits.replaceChildren();
      return;
    }
    const names = list.filter((p) => p.ready || p.allowed).map((p) => p.name);
    const matches = names
      .filter((n) => n.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          a.toLowerCase().indexOf(q) - b.toLowerCase().indexOf(q) ||
          a.length - b.length,
      );
    hits.innerHTML = matches.length
      ? '<section class="panel">' +
        matches.slice(0, 10).map(pick).join("") +
        "</section>"
      : t("Нет доступных пакетов", "No packages available", "没有可用的软件包");
    for (const input of hits.querySelectorAll("[data-kit-pkg]"))
      input.checked = selected.includes(input.dataset.kitPkg);
  };
  function draw() {
    syncTheme();
    for (const el of root.querySelectorAll('[name="kit-theme"]')) el.checked = el.value === theme;
    for (const input of root.querySelectorAll("[data-kit-pkg]"))
      input.checked = selected.includes(input.dataset.kitPkg);
    const r = kit(selected, index, device);
    const size = (bytes, known, partial = false) => {
      if (!known) return t("Нет данных", "Unknown", "未知");
      return (partial ? "≥ " : "") + (bytes ? mb(bytes) : "0 B");
    };
    const empty = !selected.length;
    const extra = bytes => size(bytes, empty || r.allIncluded || r.known, r.unknown.length > 0);
    const metric = (label, value) => `<div><small>${label}</small><strong>${value}</strong></div>`;
    $(".kit-stats").innerHTML =
      `<small>${t("Выбрано", "Selected", "已选择")} · ${selected.length} / 64</small>
   <div class="kit-metrics">
     ${metric(t("Базовый образ","Base image","基础固件"), size(r.imageBytes, Number.isSafeInteger(r.imageBytes) && r.imageBytes > 0))}
     ${metric(t("Выбранные пакеты","Selected packages","已选软件包"), size(r.selectedBytes, empty || r.selectedKnown, r.selectedKnown < selected.length))}
     ${metric(t("Добавится на диске","Extra disk space","新增磁盘占用"), extra(r.installed))}
     ${metric(t("Докачать пакетов","Package download","需下载的软件包"), extra(r.download))}
   </div>
   <small>${r.allIncluded
     ? t("Все выбранные пакеты уже в прошивке, дополнительное место не нужно", "All selected packages are included. No extra storage is needed.", "所选软件包均已内置，无需额外空间。")
     : t("Размер пакетов указан без зависимостей, для новых учитываем и зависимости. Размер готового образа зависит от сжатия.", "Selected sizes exclude dependencies. Extra space and downloads include new dependencies. Final image size depends on the build.", "已选软件包大小不含依赖，新增占用和下载量包含新增依赖。最终固件大小以构建结果为准。")}</small>`;
    $(".kit-details").open = true;
    $(".kit-selected").innerHTML = selected
      .map(
        (n) =>
          `<div><a href="${link("store/" + n)}">${esc(n)}${r.included.includes(n) ? " · " + inImage : ""}</a><button data-kit-delete="${esc(n)}" aria-label="${t("Убрать", "Remove", "移除")} ${esc(n)}">${icon("x")}</button></div>`,
      )
      .join("");
    $(".kit-report").innerHTML =
      (showTheme && currentTheme()?.src
        ? `<a href="#demo/${currentTheme().id}">${t("Демо", "Preview", "预览")} · ${theme} ${icon("play")}</a> <a class="kit-live" href="https://lab.beamwrt.cc/?lang=${lang}&amp;theme=${currentTheme().id}&amp;start=1" rel="noopener noreferrer" target="_blank">${t("Запустить Beam WRT в браузере","Run Beam WRT in browser","在浏览器中启动 Beam WRT")} ↗</a>`
        : "") +
      (r.conflicts.length
        ? `<p role="alert"><strong>${t("Конфликт зависимостей или ABI", "Dependency or ABI conflict", "依赖或 ABI 冲突")}</strong><br>${esc(conflictText(r.conflicts, t))}</p>`
        : "") +
      (r.unavailable.length
        ? `<p>${t("Уберите недоступные пакеты", "Remove unavailable packages", "请移除不可用软件包")} · ${esc(r.unavailable.join(", "))}</p>`
        : "") +
      block(t("Соберём по запросу", "Build on demand", "按需构建"), r.request) +
      block(t("Зависимости", "Dependencies", "依赖"), r.dependencies) +
      block(t("Неполные данные", "Incomplete data", "数据不完整"), r.unknown);
    status.textContent = !stored
      ? t(
          "Браузер не смог открыть или сохранить список",
          "Could not read or save browser preferences.",
          "无法读取或保存偏好。",
        )
      : discarded
        ? t(
            "Часть пакетов из старого списка больше недоступна",
            "Some older packages are missing from the catalog.",
            "部分旧软件包未收录。",
          )
        : "";
    updateBuild(r);
    const exportFile = r.file || (r.allIncluded
      ? { schema: "beam-packages-v1", device: device.id, version: device.version } : null);
    download.disabled = !exportFile;
    download.onclick = () => {
      if (!exportFile) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify({ ...exportFile, packages: selected }, null, 2)], {
          type: "application/json",
        }),
      );
      a.download = "beam-" + device.id + "-" + device.version + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(selected));
      localStorage.setItem(themeKey, theme);
      localStorage.setItem(autoKey, autoTheme);
      stored = true;
    } catch {
      stored = false;
    }
    draw();
  }
  $(".kit").onchange = (e) => {
    const el = e.target;
    if (el.name === "kit-theme") {
      const next = themes.find(x=>x.name===el.value);
      if(!next||!selectable(next.pkg))return;
      const keep = selected.filter(n=>n!==autoTheme);
      const add = !bundled(device).includes(next.pkg) && !keep.includes(next.pkg);
      if(add && keep.length>=64) {
        draw();
        status.textContent=t("Максимум 64 пакета","Limit of 64 packages","最多 64 个软件包");
        return;
      }
      theme=next.name;
      autoTheme=add?next.pkg:"";
      selected=add?[...keep,next.pkg]:keep;
    }
    else if (el.dataset.kitPkg) {
      const n = el.dataset.kitPkg;
      if (el.checked && selected.length >= 64) {
        el.checked = false;
        status.textContent = t(
          "Максимум 64 пакета",
          "Limit of 64 packages",
          "最多 64 个软件包",
        );
        return;
      }
      selected = el.checked
        ? [...selected, n]
        : selected.filter((x) => x !== n);
    } else return;
    save();
  };
  $(".kit-selected").onclick = (e) => {
    const b = e.target.closest("[data-kit-delete]");
    if (!b) return;
    const n = b.dataset.kitDelete;
    selected = selected.filter((x) => x !== n);
    save();
    ($(".kit-selected button") || $(".kit-bundles input"))?.focus({
      preventScroll: true,
    });
  };
  draw();
}
