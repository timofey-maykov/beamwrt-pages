import { publicPath } from "./site-path.js";
import { packageText } from "./package-labels.js";
import { planner, panel as planPanel } from "./collections.js";
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const states = new Map();
const labels = {
  Network: ["Сеть", "网络"],
  Libraries: ["Библиотеки", "库"],
  "Hardware support": ["Оборудование", "硬件支持"],
  Utilities: ["Утилиты", "实用工具"],
  Firmware: ["Микропрограммы", "固件"],
  Mail: ["Почта", "邮件"],
  Sound: ["Звук", "音频"],
  "Boot Loaders": ["Загрузчики", "引导程序"],
  "Base system": ["Система", "基本系统"],
  Development: ["Разработка", "开发"],
  Administration: ["Управление", "管理"],
  "Kernel modules": ["Модули ядра", "内核模块"],
  Video: ["Видео", "视频"],
  Languages: ["Языки программирования", "编程语言"],
  Fonts: ["Шрифты", "字体"],
  Multimedia: ["Мультимедиа", "多媒体"],
  "Extra packages": ["Дополнения", "扩展包"],
  Games: ["Игры", "游戏"],
};
const category = (name, t) =>
  labels[name] ? t(labels[name][0], name, labels[name][1]) : name;
function size(bytes, lang) {
  if (!Number.isFinite(bytes)) return "-";
  const unit = bytes >= 1048576 ? "MiB" : "KiB";
  return (
    (bytes / (unit === "MiB" ? 1048576 : 1024)).toLocaleString(lang, {
      maximumFractionDigits: 1,
    }) +
    " " +
    unit
  );
}
export async function render(root, ctx) {
  const { args, lang, t, link, device } = ctx;
  const label = t("Магазин пакетов", "Package store", "软件包商店");
  const help =
    '<a class="textlink" href="' +
    publicPath(lang,"docs/"+device.id+"/store") + '" data-navigate="' + link("docs/store") +
    '">' +
    t("Как установить пакет", "Installation guide", "安装指南") +
    " ↗</a>";
  const model = esc(
    device.name + " · " + device.model + " · Beam WRT " + device.version,
  );
  const intro = `<div class="shop-intro"><div><h1>${label}</h1><small>${model}</small></div>
 <div class="quickjump"><a href="#build">${t("Конструктор прошивки","Firmware builder","固件构建")} ↗</a><a href="#status">${t("Сборки магазина", "Store runs", "商店构建")} ↗</a></div></div>
 <p>${t("Найдите пакет OpenWrt и скопируйте его название в магазин Beam WRT в LuCI. Роутер проверит совместимость и предложит установить готовый APK или запросить сборку, если она доступна.", "Find an OpenWrt package and copy its name into the Beam WRT store in LuCI. Your router checks compatibility and offers a ready APK or a custom build where available.", "查找 OpenWrt 软件包，将名称复制到 LuCI 中的 Beam WRT 商店。路由器会检查兼容性，并在支持时提供 APK 安装或按需构建。")} ${help}</p>`;
  if (!args.length) root.innerHTML='<div class="shop">'+intro+'</div>';
  const list = await ctx.catalog();
  if (ctx.signal?.aborted) return;
  const apk = t("Есть APK", "APK available", "已有 APK");
  const build = t("Проверить сборку", "Check build", "检查构建");
  const recipe = t("Только рецепт", "Recipe only", "仅配方");
  function compatibility(p) {
    const kernel=p.apk?.depends?.find?.(d=>d.startsWith("kernel="))?.slice(7);
    if(!kernel)return "";
    const abi=device.status?.kernel;
    const status=!abi?.includes("~")?t("Проверит LuCI","LuCI will check","由 LuCI 检查")
      :abi===kernel?t("ABI совпадает","ABI matches","ABI 匹配"):t("ABI не совпадает","ABI mismatch","ABI 不匹配");
    return "<small>Linux "+esc(kernel.split("~")[0])+" · "+status+"</small>";
  }
  const availability = (p) => (p.ready ? apk : p.allowed ? build : recipe);
  const url = (name) => link("store/" + name);
  const panel = '<div class="shop">';
  const back =
    '<a class="textlink" href="' + link("store") + '">← ' + label + "</a>";
  const step = t(
    "Откройте в LuCI <b>Службы → Магазин пакетов Beam WRT</b>, вставьте название в поиск и нажмите <b>Проверить</b>",
    "In LuCI open <b>Services → Beam WRT Package Store</b>, paste the package name and click <b>Check</b>.",
    "在 LuCI 中打开<b>服务 → Beam WRT 软件包商店</b>，粘贴包名并点击<b>检查</b>。",
  );
  if (args[0]) {
    const p = list.find(
      (i) => i.name === args[0] || encodeURIComponent(i.name) === args[0],
    );
    if (!p) {
      root.innerHTML =
        panel +
        back +
        "<h1>" +
        t("Пакет не найден", "Package not found", "未找到软件包") +
        "</h1></div>";
      return;
    }
    const a = p.apk;
    const deps = Array.isArray(a?.depends) ? a.depends : null;
    const kernel = deps?.find((d) => d.startsWith("kernel="))?.slice(7);
    const abi = device.status?.kernel;
    const mismatch = kernel && abi?.includes("~") && kernel !== abi;
    const fields = [
      [t("Категория", "Category", "分类"), category(p.category, t)],
      [t("Источник", "Source", "来源"), p.feed],
      [
        a
          ? t("Версия APK", "APK version", "APK 版本")
          : t("Версия рецепта", "Recipe version", "配方版本"),
        a?.version || (p.recipe === "x" ? "-" : p.recipe),
      ],
      [t("Загрузка", "Download", "下载大小"), size(a?.["file-size"], lang)],
      [
        t("После установки", "Installed", "安装后"),
        size(a?.["installed-size"], lang),
      ],
    ];
    const names = new Set(list.map((i) => i.name));
    const depLinks = deps
      ?.map((dep) => {
        const name = dep.split(/[=<>~]/)[0];
        return names.has(name)
          ? '<a href="' + url(name) + '">' + esc(dep) + "</a>"
          : "<code>" + esc(dep) + "</code>";
      })
      .join("");
    const canInstall = (p.ready || p.allowed) && !mismatch;
    root.innerHTML =
      panel +
      back +
      `
   <div class="quickjump"><a href="#build">${t("Конструктор прошивки","Firmware builder","固件构建")} ↗</a></div><div class="shop-head"><div><small>${model}</small><h1>${esc(p.name)}</h1><p>${esc(packageText(p,lang))}</p></div>
   <div class="flow"><button class="btn" data-select-pkg="${esc(p.name)}"></button><button class="btn" data-copy>${t("Копировать имя", "Copy name", "复制名称")}</button></div></div>
   ${planPanel(t)}
   <div class="panel"><b class="shop-status">${mismatch ? t("ABI не совпадает", "ABI mismatch", "ABI 不匹配") : availability(p)}</b>
   <div class="props">${fields.map(([k, v]) => "<div><small>" + k + "</small><strong>" + esc(v ?? "-") + "</strong></div>").join("")}</div>
   ${p.name.startsWith("kmod-") ? "<p>ABI · <code>" + esc(kernel || abi || "-") + "</code></p><p>" + t("Сверьте версию и ABI ядра, не устанавливайте модули принудительно", "Kernel modules require an exact version and ABI match. Never force installation.", "内核版本和 ABI 必须完全匹配，请勿强制安装。") + "</p>" : ""}
   <h3>${t("Прямые зависимости", "Direct dependencies", "直接依赖")}</h3>
   <div class="tags">${depLinks || (deps ? t("Нет", "None", "无") : t("Список и размер уточните в LuCI", "Check LuCI for dependencies and sizes", "请在 LuCI 中查看依赖和大小"))}</div>
   ${a ? "<p>" + t("Размер указан без зависимостей, точный объём с учётом установленных пакетов покажет роутер", "Sizes exclude dependencies. LuCI calculates the space you need based on installed packages.", "以上大小不含依赖，实际所需空间请在 LuCI 中确认。") + "</p>" : ""}</div>
   <section class="shop-guide"><h2>${t("На роутере", "On your router", "在路由器上")}</h2>
   ${
     canInstall
       ? `<ol><li>${step}</li>
   ${!p.ready ? "<li>" + t("Если есть кнопка <b>Собрать</b>, нажмите её и дождитесь публикации пакета в разделе <b>Мои сборки</b>", "If <b>Build</b> is available, request a build and follow <b>My builds</b> until the package is published.", "如果可用，点击<b>构建</b>并在<b>我的构建</b>中等待发布。") + "</li>" : ""}
   <li>${t("Откройте <b>План установки</b>, проверьте зависимости и свободное место, нажимайте <b>Установить</b> только после успешной проверки", "Review dependencies and free space in <b>Installation plan</b>. Click <b>Install</b> only if the checks pass.", "打开<b>安装计划</b>检查依赖和空间，检查通过后再点击<b>安装</b>。")}</li></ol>`
       : "<p>" +
         t(
           "Проверьте пакет в LuCI, для вашей сборки он может не подойти, не ставьте его из чужого фида",
           "No compatible build is confirmed for this profile. Check in LuCI and avoid packages from other feeds.",
           "此配置尚无确认兼容的构建，请在 LuCI 中检查，勿安装其他源的软件包。",
         ) +
         "</p>"
   }
   ${help}</section></div>`;
    planner(root, ctx, list, { size, esc, availability });
    const copy = root.querySelector("[data-copy]");
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(p.name);
        copy.textContent = t("Скопировано", "Copied", "已复制");
      } catch {
        getSelection().selectAllChildren(root.querySelector(".shop h1"));
        copy.textContent = t("Имя выделено", "Name selected", "已选中");
      }
    };
    return;
  }
  const key = device.id + "-" + device.version;
  const state = states.get(key) || {
    q: new URLSearchParams(location.search).get("q") || "",
    category: "",
    kind: "",
    group: "",
    limit: 30,
  };
  states.set(key, state);
  const groups = [
    ["vpn", "VPN", /vpn|wireguard|amneziawg|tailscale|zerotier/i],
    ["dns", "DNS", /dns|adguardhome|unbound/i],
    ["usb", "USB", /usb|ext4|block-mount|ntfs/i],
    ["docker", "Docker", /docker|containerd/],
    ["luci", "LuCI", /^luci-/],
    ["kmod", t("Модули ядра", "Kernel modules", "内核模块"), /^kmod-/],
  ];
  const search = t(
    "Имя или описание пакета",
    "Package name or description",
    "搜索名称或描述",
  );
  const cats = [...new Set(list.map((x) => x.category))].sort((a, b) =>
    category(a, t).localeCompare(category(b, t), lang),
  );
  const kinds = [
    ["", t("Все статусы", "All statuses", "全部状态")],
    ["ready", apk],
    ["build", build],
    ["recipe", recipe],
  ];
  root.innerHTML = panel + intro +
    ` <div class="filters"><input type="search" autocomplete="off" spellcheck="false" aria-label="${search}" placeholder="${search}…">
 <select aria-label="${t("Категория", "Category", "分类")}"><option value="">${t("Все категории", "All categories", "全部分类")}</option>${cats.map((c) => '<option value="' + esc(c) + '">' + esc(category(c, t)) + "</option>").join("")}</select>
 <select aria-label="${t("Статус", "Status", "状态")}">${kinds.map(([k, name]) => '<option value="' + k + '">' + name + "</option>").join("")}</select></div>
 <div class="tags">${groups.map(([id, title]) => '<button data-group="' + id + '">' + title + "</button>").join("")}</div>
 <details class="collection-picker" ${matchMedia("(min-width:621px)").matches ? "open" : ""}><summary>${t("Подборки пакетов","Package collections","软件包合集")}</summary><div class="pack-collections"></div></details>
 ${planPanel(t)}
 <div class="shop-count"><span role="status"></span><button class="textlink" data-reset>${t("Сбросить", "Reset", "重置")}</button></div>
 <div class="packageRows"></div><button class="btn" data-more>${t("Показать ещё", "Show more", "显示更多")}</button></div>`;
  const find = (s) => root.querySelector(".shop " + s);
  const syncPlan = planner(root, ctx, list, { size, esc, availability });
  const input = find(".filters input"),
    cat = find("select"),
    kind = find("select+select"),
    more = find("[data-more]"),
    rows = find(".packageRows");
  const chips = root.querySelectorAll(".shop [data-group]");
  const fmt = (v) => v.toLocaleString(lang);
  function update() {
    const q = state.q.trim().toLowerCase(),
      group = groups.find((g) => g[0] === state.group);
    find(".filters").closest(".shop").classList.toggle("shop-searching", Boolean(q));
    const items = list.filter(
      (p) =>
        (!state.category || p.category === state.category) &&
        (!state.kind ||
          state.kind ===
            (p.ready ? "ready" : p.allowed ? "build" : "recipe")) &&
        (!group || group[2].test(p.name)) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          packageText(p,lang).toLowerCase().includes(q)),
    );
    const score = (p) =>
      p.name.toLowerCase() === q
        ? 3
        : q && p.name.toLowerCase().startsWith(q)
          ? 2
          : p.ready
            ? 1
            : 0;
    items.sort((a, b) => score(b) - score(a));
    chips.forEach((ch) =>
      ch.setAttribute("aria-pressed", String(ch.dataset.group === state.group)),
    );
    find("[role=status]").textContent = items.length
      ? t("Найдено", "Results", "结果") +
        " · " +
        fmt(items.length) +
        " / " +
        fmt(list.length)
      : t(
          "Ничего не нашли, попробуйте убрать фильтры",
          "No matches. Try resetting filters.",
          "没有匹配结果，请重置筛选。",
        );
    function append(from) {
      rows.insertAdjacentHTML(
        "beforeend",
        items
          .slice(from, state.limit)
          .map(
            (p) =>
              `<div class="pack-row"><a class="rowlink" href="${url(p.name)}"><div><strong>${esc(p.name)}</strong><small>${esc(packageText(p,lang))}</small>${compatibility(p)}</div><span class="shop-pill ${p.ready ? "good" : ""}">${availability(p)}</span></a><button class="pack-pick" data-select-pkg="${esc(p.name)}"></button></div>`,
          )
          .join(""),
      );
      syncPlan();
      more.hidden = items.length <= state.limit;
    }
    rows.replaceChildren();
    append(0);
    more.onclick = () => {
      const prev = state.limit;
      state.limit += 30;
      append(prev);
    };
  }
  function change() {
    Object.assign(state, {
      q: input.value,
      category: cat.value,
      kind: kind.value,
      limit: 30,
    });
    update();
  }
  chips.forEach(
    (ch) =>
      (ch.onclick = () => {
        state.group = state.group === ch.dataset.group ? "" : ch.dataset.group;
        change();
      }),
  );
  input.value = state.q;
  cat.value = state.category;
  kind.value = state.kind;
  input.oninput = cat.onchange = kind.onchange = change;
  find("[data-reset]").onclick = () => {
    input.value = cat.value = kind.value = state.group = "";
    change();
    input.focus();
  };
  update();
}
