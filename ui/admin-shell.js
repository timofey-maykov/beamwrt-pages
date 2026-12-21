import { attachRail } from "./rail.js";
import { openInbox } from "./inbox.js";
import { fixes } from "./fix-data.js";
import { searchDocs } from "./reader.js";
import { packageText } from "./package-labels.js";
import { siteRoot } from "./site-path.js";

const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const glyphs = {
  overview: "layout-dashboard",
  attention: "bell-ring",
  talk: "message-circle",
  users: "users",
  routers: "router",
  tickets: "messages-square",
  releases: "layers",
  fixes: "wrench",
  store: "package",
  build: "blocks",
  news: "newspaper",
  idea: "lightbulb",
  polls: "list",
  reports: "triangle-alert",
  moderation: "shield-check",
  installer: "monitor",
  docs: "book-open",
  support: "heart",
  infra: "activity",
  security: "lock-keyhole",
  settings: "settings-2",
};
function labels(t) {
  return {
    attention: t("Требует внимания", "Needs attention", "待处理"),
    routers: t("Роутеры", "Routers", "路由器"),
    tickets: t("Обращения", "Tickets", "工单"),
    releases: t("Прошивки", "Firmware", "固件"),
    fixes: t("Исправления", "Fixes", "修复"),
    store: t("Магазин", "Store", "商店"),
    build: t("Конструктор", "Builder", "构建器"),
    news: t("Новости", "News", "新闻"),
    installer: t("Установщик", "Installer", "安装程序"),
    docs: t("Документация", "Documentation", "文档"),
    infra: t("Инфраструктура", "Infrastructure", "基础设施"),
    security: t("Безопасность", "Security", "安全"),
    settings: t("Настройки", "Settings", "设置"),
  };
}
const href = (k) => "#admin" + (k === "overview" ? "" : "/" + k);
async function get(params, signal) {
  const r = await fetch(
    "https://api.beamwrt.cc/site/admin?" + new URLSearchParams(params),
    {
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    },
  );
  if (!r.ok) throw Error(r.status);
  const data = await r.json();
  if (!data.admin) throw Error();
  return data;
}
function shell(box, ctx, pages, tab, data) {
  const { t, icon, signal } = ctx;
  const groups = {
    users: t("Люди и устройства", "People and devices", "用户与设备"),
    releases: t("Разработка", "Development", "开发"),
    news: t("Сообщество", "Community", "社区"),
    installer: t("Контент", "Content", "内容"),
    support: t("Проект", "Project", "项目"),
  };
  const search = t("Быстрый поиск", "Quick search", "快速搜索"),
    close = t("Закрыть", "Close", "关闭");
  const title = t("Администрирование", "Administration", "管理中心");
  const links = Object.keys(glyphs);
  const item = k => `<a href="${href(k)}" ${tab === k ? 'aria-current="page"' : ""}>${icon(glyphs[k])}<span>${pages[k]}${k === "users" && data.totals?.accounts != null ? " · " + data.totals.accounts : ""}</span></a>`;
  const starts = Object.keys(groups).map(k => links.indexOf(k));
  const pinned = links.slice(0, starts[0]);
  const navigation = pinned.map(item).join("") + starts.map((start, i) => {
    const keys = links.slice(start, starts[i+1]);
    const open = keys.includes(tab) || (i === 0 && pinned.includes(tab));
    return `<details name="admin-sections"${open ? " open" : ""}><summary>${icon(glyphs[links[start]])}${groups[links[start]]}</summary>${keys.map(item).join("")}</details>`;
  }).join("");
  box.innerHTML = `<div class="desk"><aside class="rail" id="admin-nav"><a class="desk-brand" href="#home"><img src="${siteRoot}assets/logo.svg" width="34" alt="">Beam WRT <small>ADMIN</small></a>
 <nav aria-label="${title}">${navigation}</nav>
 <a class="desk-account" href="#admin/settings"><b>IT</b> itnitro ${icon("settings-2")}</a></aside>
 <div class="desk-body"><div class="desk-top"><button data-nav aria-controls="admin-nav" aria-expanded="false" aria-label="${title}">${icon("menu")}</button><span>${title}　›</span><b>${pages[tab]}</b>
 <button data-find aria-label="${search}">${icon("search")}<span>${search}</span><kbd>⌘ K</kbd></button>
 <button data-mode aria-label="${t("Сменить тему", "Switch theme", "切换主题")}"></button><a href="#admin/attention" aria-label="${pages.attention}">${icon("bell")}</a>
 <select data-lang aria-label="${t("Язык", "Language", "语言")}"><option value="ru">RU</option><option value="en">EN</option><option value="zh">中文</option></select></div>
 <div class="desk-main"><div class="desk-heading"><h1>${pages[tab]}</h1><div data-period></div></div><div data-work></div></div></div>
 <dialog class="desk-search"><form method="dialog" class="fr-line"><input type="search" aria-label="${search}" placeholder="${search}" autofocus maxlength="60"><button aria-label="${close}">${icon("x")}</button></form><div data-results></div></dialog></div>`;
  const $ = (s) => box.querySelector(s);
  const menu = $("[data-nav]"),
    rail = $(".rail");
  attachRail(rail,{t,signal});
  function toggle(value) {
    rail.classList.toggle("opened", value);
    menu.setAttribute("aria-expanded", String(value));
  }
  menu.onclick = () => {
    toggle(!rail.classList.contains("opened"));
    if (rail.classList.contains("opened"))
      rail.querySelector("[aria-current]")?.focus();
  };
  rail.onclick = (e) => {
    if (e.target.closest("a")) toggle(false);
  };
  const badge = $(".desk-top a");
  const updateBadge = () => {
    const n = Number(badge.dataset.count);
    badge.querySelector("small")?.remove();
    badge.title = pages.attention;
    if (n > 0 && preferences().badge) {
      const counter = document.createElement("small");
      counter.textContent = n > 99 ? "99+" : String(n);
      counter.setAttribute("aria-hidden", "true");
      badge.title += " · " + n;
      badge.append(counter);
      badge.setAttribute("aria-label", pages.attention + " · " + n);
    } else badge.setAttribute("aria-label", pages.attention);
  };
  badge.onchange = updateBadge;
  if (tab !== "overview" && tab !== "attention" && preferences().badge)
    get({ view: "pending" }, signal)
      .then((d) => {
        badge.dataset.count = d.count;
        updateBadge();
      })
      .catch(() => {});

  box.onclick = (e) => {
    if (!rail.contains(e.target) && !menu.contains(e.target)) toggle(false);
  };
  const mode = $("[data-mode]"),
    lang = $("[data-lang]");
  function tone() {
    mode.innerHTML = icon(
      document.body.classList.contains("dark") ? "sun" : "moon",
    );
  }
  tone();
  mode.onclick = () => {
    document.querySelector("#tone").click();
    tone();
  };
  lang.value = ctx.lang;
  lang.onchange = () => {
    const el = document.querySelector("#language");
    el.value = lang.value;
    el.dispatchEvent(new Event("change"));
  };
  const dlg = $("dialog"),
    input = $("dialog input"),
    results = $("[data-results]");
  input.oninput = () => {
    const q = input.value.toLowerCase().trim(),
      name = q.replace(/^@/, "");
    results.innerHTML =
      links
        .filter((k) => (pages[k] + " " + k).toLowerCase().includes(q))
        .map((k) => `<a href="${href(k)}">${icon(glyphs[k])}${pages[k]}</a>`)
        .join("") +
      (/^[a-z0-9_]{1,24}$/.test(name)
        ? `<a href="#admin/users/q=${name}">${icon("users")}${pages.users} · ${esc(name)}</a>`
        : "") +
      (q
        ? `<a href="#admin/routers/q=${encodeURIComponent(encodeURIComponent(q))}">${icon("router")}${pages.routers} · ${esc(q)}</a>`
        : "");
  };
  dlg.onclick = (e) => {
    if (e.target.closest("a")) dlg.close();
  };
  $("[data-find]").onclick = () => {
    input.value = "";
    input.oninput();
    dlg.showModal();
  };
  box.onkeydown = (e) => {
    if (e.key === "Escape" && rail.classList.contains("opened")) {
      toggle(false);
      menu.focus();
    }
  };
  return $("[data-work]");
}

const model = (s) =>
  s.startsWith("xiaomi,") ? "Xiaomi " + s.slice(7).toUpperCase() : s;
const when = (s, lang) =>
  s
    ? new Date(s * 1000).toLocaleString(lang, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
function row(title, note, to = "", end = "") {
  const tag = to ? "a" : "div";
  return `<${tag} class="desk-row" ${to ? `href="${esc(to)}"` : ""}><span><strong>${esc(title)}</strong><small>${esc(note)}</small></span>${end ? `<b>${esc(end)}</b>` : ""}${to ? "<i>›</i>" : ""}</${tag}>`;
}
function card(title, body) {
  return `<section class="fr-card desk-card"><h3>${esc(title)}</h3>${body}</section>`;
}
function chart({ activity, joins, today, days }, lang, t) {
  const series = [activity, joins].map((rows) =>
    Array.from({ length: days }, (_, i) =>
      rows
        .filter((x) => x.day === today - days + i + 1)
        .reduce((s, x) => s + x.n, 0),
    ),
  );
  const max = Math.max(4, Math.ceil(Math.max(...series.flat()) / 4) * 4);
  const date = (i) =>
    new Date((today - days + i + 1) * 86400000).toLocaleDateString(lang, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const names = [
    t("Темы и ответы", "Topics and replies", "主题和回复"),
    t("Регистрации", "Registrations", "注册"),
  ];
  return `<div class="desk-legend">${names.map((x, i) => `<span>${x} · ${series[i].reduce((a, b) => a + b, 0)}</span>`).join("")}</div><svg class="desk-plot" viewBox="0 0 540 188" role="img" aria-label="${names.join(", ")}">
 ${[0, 1, 2, 3, 4].map((i) => `<path d="M36 ${i * 38 + 14}h490" stroke="var(--line)" stroke-dasharray="4 4"/><text x="0" y="${i * 38 + 18}" fill="currentColor">${max - (i * max) / 4}</text>`).join("")}
 ${series
   .map((arr, j) => {
     const coords = arr.map((n, i) => [
       36 + (490 * i) / (days - 1),
       166 - (n * 152) / max,
     ]);
     const color = j ? "#10b495" : "var(--blue)";
     return `<path d="M${coords.join(" L")} L526 166H36Z" fill="${color}" opacity=".06"/><polyline points="${coords.join(" ")}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>${coords.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="4" fill="var(--panel)" stroke="${color}" stroke-width="2"><title>${date(i)} · ${names[j]} · ${arr[i]}</title></circle>`).join("")}`;
   })
   .join(
     "",
   )}</svg><div class="fr-line ad-between"><small>${date(0)}</small><small>UTC</small><small>${date(days - 1)}</small></div>`;
}
async function overviewPanel(root, ctx, pages, days, overview) {
  const { t, lang, signal, icon } = ctx;
  const data = await get({ view: "ops", days }, signal);
  if (!root.isConnected || signal.aborted) return;
  const s = data.summary;
  const badge = root.closest(".desk").querySelector(".desk-top a");
  badge.dataset.count = s.reports + s.tickets + s.missing;
  badge.dispatchEvent(new Event("change"));
  const items = [
    [
      "tickets",
      s.tickets,
      t("Открытые обращения", "Open tickets", "未关闭的工单"),
      "",
    ],
    [
      "reports",
      s.reports,
      t("Ожидают решения", "Awaiting review", "等待处理"),
      "",
    ],
    [
      "routers",
      s.missing,
      t(
        "Нет отчёта об исправлениях для текущей версии",
        "No fixes report for this version",
        "当前版本缺少修复报告",
      ),
      "/missing=1",
    ],
  ];
  const attention = card(
    pages.attention,
    items
      .map(([key, n, note, query]) =>
        row(pages[key], note, href(key) + query, String(n)),
      )
      .join(""),
  );
  const recent = card(
    t("Последние отчёты роутеров", "Latest router reports", "最新路由器报告"),
    data.recent
      .map((r) =>
        row(
          model(r.model) + " · " + r.suffix,
          r.handle + " · " + when(r.updated, lang),
          href("routers") + "/q=" + encodeURIComponent(r.suffix),
        ),
      )
      .join("") || "—",
  );
  if (!overview) {
    root.innerHTML = attention + recent;
    return;
  }
  const metrics = [
    ["users", s.accounts],
    ["routers", s.routers],
    ["fixes", fixes.length],
    ["tickets", s.tickets],
  ];
  root.innerHTML = `<div class="ad-metrics desk-metrics">${metrics.map(([key, n]) => `<a class="ad-metric" href="${href(key)}"><span>${icon(glyphs[key])}${pages[key]}</span><strong>${n.toLocaleString(lang)}</strong></a>`).join("")}</div>
 <div class="ad-grid desk-grid">${card(t("Активность за период", "Activity in period", "期间活动"), chart(data, lang, t))}${attention}${recent}<div data-breakdown></div></div>`;
  const original = root.parentElement.querySelector(".ad-installs");
  if (original) root.querySelector("[data-breakdown]").append(original);
}
async function section(root, ctx, pages, tab) {
  const { args, device, lang, t, signal, link } = ctx;
  if (tab === "docs" && args[1]==="editor") {
    const {editGuides}=await import("./guide-editor.js");
    return editGuides(root,ctx);
  }
  if (tab === "installer") {
    const { editor } = await import("./installer-editor.js");
    return editor(root, ctx);
  }
  const empty = t("Нет записей", "No records", "暂无记录");
  const p = new URLSearchParams(args[1]),
    page = Number(p.get("page")) || 1;
  const url = (changes) => {
    const params = new URLSearchParams(p);
    for (const [k, v] of Object.entries(changes))
      v ? params.set(k, v) : params.delete(k);
    return link("admin/" + tab + "/" + params.toString());
  };
  const search = t("Поиск", "Search", "搜索");
  const form = `<form class="fr-line desk-filter"><input name="q" type="search" maxlength="80" aria-label="${search}" placeholder="${search}" value="${esc(p.get("q"))}"><button class="btn">${search}</button></form>`;
  const no = t("Нет отчёта", "No report", "未上报");
  if (tab === "expenses") return expenses(root, ctx);
  const repo = "https://github.com/" + device.repo;
  if (tab === "attention") return overviewPanel(root, ctx, pages, 7, false);
  if (tab === "build")
    return (await import("./builder.js")).render(root, { ...ctx, args: [] });
  if (tab === "settings") {
    const label = t(
      "Период обзора по умолчанию",
      "Default dashboard period",
      "默认概览周期",
    );
    root.innerHTML =
      card(
        t("На этом устройстве", "On this device", "本机偏好"),
        `<label>${label} <select data-default><option>7</option><option>30</option></select> ${t("дней", "days", "天")}</label>
  <label><input type="checkbox" data-counter> ${t("Счётчик задач у колокольчика", "Task counter on the bell", "在铃铛上显示任务数")}</label>
  <label><input type="checkbox" data-compact> ${t("Компактные списки", "Compact lists", "紧凑列表")}</label><output></output>`,
      ) +
      card(
        t("Учётная запись", "Account", "帐户"),
        `<div class="fr-line" data-account></div>`,
      ) +
      row(pages.talk, "Beam WRT", "#community");
    const period = root.querySelector("[data-default]"),
      compact = root.querySelector("[data-compact]");
    period.value = String(preferences().days);
    compact.checked = preferences().compact;
    const counter = root.querySelector("[data-counter]");
    counter.checked = preferences().badge;
    period.onchange =
      compact.onchange =
      counter.onchange =
        () => {
          try {
            localStorage.setItem(
              "beam-desk",
              JSON.stringify({
                days: Number(period.value),
                compact: compact.checked,
                badge: counter.checked,
              }),
            );
            root.closest(".desk").classList.toggle("compact", compact.checked);
            const badge = root.closest(".desk").querySelector(".desk-top a");
            if (counter.checked && !badge.dataset.count)
              get({ view: "pending" }, signal)
                .then((d) => {
                  badge.dataset.count = d.count;
                  badge.dispatchEvent(new Event("change"));
                })
                .catch(() => {});
            badge.dispatchEvent(new Event("change"));
            root.querySelector("output").textContent = t(
              "Сохранено",
              "Saved",
              "已保存",
            );
          } catch {
            root.querySelector("output").textContent = t(
              "Не удалось сохранить",
              "Save failed",
              "保存失败",
            );
          }
        };
    const { panel } = await import("./owner.js");
    panel(root.querySelector("[data-account]"), t, true);
    return;
  }
  if (tab === "infra") {
    root.innerHTML =
      ctx.models
        .map((m) => {
          const s = m.status;
          const keys = {
            images: t("Образы", "Images", "镜像"),
            jobs: t("Сборки", "Builds", "构建"),
            store: pages.store,
            packages: t("Пакеты", "Packages", "软件包"),
            ingress: "Ingress",
          };
          return card(
            m.name +
              " · " +
              t("Снимок от ", "Snapshot ", "快照 ") +
              new Date(s.at).toLocaleString(lang),
            Object.entries(keys)
              .map(([key, label]) =>
                row(
                  label,
                  key === "packages" ? s.indexes?.join(" / ") : "",
                  "#status",
                  s[key] === true ? "✓" : s[key] === false ? "×" : "—",
                ),
              )
              .join(""),
          );
        })
        .join("") +
      card(
        t(
          "Доступность из браузера",
          "Reachability from this browser",
          "浏览器连通性",
        ),
        `<div data-health></div><button class="btn" data-refresh>${t("Проверить", "Check", "检查")}</button>`,
      );
    const { builds } = await import("./project.js");
    builds(root, ctx);
    const health = root.querySelector("[data-health]");
    health.innerHTML = (
      await Promise.all(
        ["stable.json", "fixes-v1.txt", device.id + ".json"].map(
          async (path) => {
            try {
              const r = await fetch(siteRoot + path, {
                cache: "no-store",
                signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
              });
              if (!r.ok) throw Error();
              if (path.endsWith(".json")) await r.json();
              else if (!(await r.text()).startsWith("beam-fixes-v1"))
                throw Error();
              return row(path, "", "", "✓");
            } catch {
              return row(path, "", "", "×");
            }
          },
        ),
      )
    ).join("");
    return;
  }
  if (tab === "releases") {
    root.innerHTML =
      row("GitHub Actions", device.name, repo + "/actions") +
      row(
        t("Управление релизами", "Manage releases", "管理发布"),
        device.name,
        repo + "/releases",
      ) +
      ctx.models
        .map((m) =>
          card(
            m.name + " · " + m.version,
            row("SHA-256", m.latest.sha256, m.latest.sums) +
              m.history
                .map((r) =>
                  row(
                    r.version + " · " + r.date,
                    r.notes?.[lang] || r.notes?.ru,
                    r.url,
                  ),
                )
                .join(""),
          ),
        )
        .join("");
    return;
  }
  if (tab === "store" || tab === "docs") {
    const q = (p.get("q") || "").toLowerCase();
    const rows =
      tab === "store"
        ? (await ctx.catalog())
            .filter((x) =>
              (x.name + " " + packageText(x, lang)).toLowerCase().includes(q),
            )
            .map((x) => [
              x.name,
              packageText(x, lang),
              link("store/" + x.name),
              x.apk?.version,
            ])
        : (await searchDocs(device, lang, q)).map((x) => [
            x.title,
            x.summary,
            link("docs/" + x.slug),
            x.lang,
            x.slug,
          ]);
    const tools =
      tab === "docs"
        ? row(
            t("Редактировать инструкции", "Edit guides", "编辑文档"),
            t("Добавить, изменить или удалить без пересборки сайта","Publish without rebuilding the site","无需重新部署即可发布"),
            "#admin/docs/editor",
          )
        : row(
            t("Сборки пакетов", "Package builds", "软件包构建"),
            "GitHub Actions",
            repo + "/actions/workflows/package-request.yml",
          );
    root.innerHTML =
      tools +
      card(
        device.name + " · " + rows.length,
        form +
          (rows
            .slice((page - 1) * 30, page * 30)
            .map((x) => {
              const edit = tab==="docs" && x[4]
                ? `<a class="btn" href="#admin/docs/editor/${encodeURIComponent(x[4])}">${t("Изменить","Edit","编辑")}</a>` : "";
              return edit
                ? `<div class="desk-doc">${row(...x)}${edit}</div>`
                : row(...x);
            })
            .join("") || empty),
      ) +
      paging(rows.length > page * 30);
  } else {
    const { rows, more } = await get(
      {
        view: tab,
        page,
        q: p.get("q") || "",
        closed: p.get("closed") || "",
        missing: p.get("missing") || "",
      },
      signal,
    );
    if (signal.aborted) return;
    const date = (n) => when(n, lang);
    const toggle = (key, a, b) =>
      `<div class="fr-line">${[a, b].map((v, i) => `<a class="btn ${Number(p.get(key)) === i ? "primary" : ""}" href="${url({ [key]: i, page: null })}">${v}</a>`).join("")}</div>`;
    if (tab === "routers") {
      root.innerHTML =
        card(
          t("Привязанные устройства", "Linked devices", "绑定的设备"),
          form +
            toggle("missing", t("Все", "All", "全部"), no) +
            (rows
              .map((r) => {
                const applied =
                  r.applied === null ? null : JSON.parse(r.applied);
                return `<details><summary>${esc(model(r.model))} · ${esc(r.suffix)}　${esc(r.handle)}<small>Beam WRT ${esc(r.version)} · ${date(r.updated)} · ${applied ? pages.fixes + " · " + applied.length : no}</small></summary>
       ${applied?.map((x) => row(x, "", link("fixes/" + x.split("@")[0]))).join("") || ""}
       <a class="btn" href="${r.handle === "itnitro" ? "#community/profile" : "#admin/users/handle=" + encodeURIComponent(r.handle)}">${esc(r.handle)} →</a></details>`;
              })
              .join("") || empty),
        ) + paging(more);
    }
    if (tab === "tickets")
      root.innerHTML =
        card(
          pages.tickets,
          form +
            toggle(
              "closed",
              t("Открытые", "Open", "未关闭"),
              t("Закрытые", "Closed", "已关闭"),
            ) +
            (rows
              .map((r) =>
                row(
                  r.subject,
                  (r.handle ? r.handle : t("Гость", "Guest", "访客")) +
                    " · " +
                    date(r.updated),
                  link("inbox/" + r.id),
                  r.unread ? "● " + r.unread : "",
                ),
              )
              .join("") || empty),
        ) + paging(more);
    if (tab === "tickets") {
      for (const a of root.querySelectorAll('a[href^="#inbox/"]'))
        a.onclick = (e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          openInbox(t, "", a.hash.slice(7));
        };
    }
    if (tab === "news")
      root.innerHTML =
        card(
          t(
            "Публикации проекта в обсуждениях",
            "Project posts in discussions",
            "项目讨论帖",
          ),
          `<a class="btn primary" href="#admin/talk/compose">${t("Написать новость", "Write a post", "发布新闻")}</a>` +
            (rows
              .map((r) =>
                row(r.title, date(r.created), href("talk") + "/" + r.id),
              )
              .join("") || empty),
        ) + paging(more);
    if (tab === "security") {
      const access = await get({ view: "access" }, signal);
      root.innerHTML =
        card(
          t("Доступ владельца", "Owner access", "管理员访问"),
          row(
            t("Активные сеансы", "Active sessions", "活跃会话"),
            "",
            href("settings"),
            String(access.sessions),
          ) +
            row(
              t("Ключи доступа", "Passkeys", "通行密钥"),
              "",
              "#community/profile",
              String(access.passkeys),
            ),
        ) +
        row(pages.moderation, "", href("moderation")) +
        row(
          t("Параметры входа", "Sign-in options", "登录设置"),
          "",
          "#community/profile",
        ) +
        card(
          t("Журнал модерации", "Moderation log", "版务日志"),
          rows
            .map((r) =>
              row(
                r.action + " · " + r.scope,
                r.actor + " · " + date(r.created),
              ),
            )
            .join("") || empty,
        ) +
        paging(more);
    }
    if (tab === "fixes") {
      const preview = (i) => {
        root.innerHTML =
          `<div class="fr-line">${["RU", "EN", "中文"].map((v, j) => `<button class="btn ${i === j ? "primary" : ""}" aria-pressed="${i === j}" data-preview="${j}">${v}</button>`).join("")}</div>` +
          card(
            t(
              "Установки по отчётам привязанных роутеров",
              "Installs reported by linked routers",
              "已绑定路由器报告的安装数量",
            ),
            fixes
              .map((f) =>
                row(
                  f.title[i] + " · " + f.version,
                  model(f.model) + " · " + f.release + " · " + (f.summary?.[i] || f.text[i]),
                  link("fixes/" + f.pkg),
                  String(
                    rows.find(
                      (r) =>
                        r.package === f.pkg + "@" + f.version &&
                        r.model === f.model &&
                        r.version === f.release,
                    )?.n || 0,
                  ),
                ),
              )
              .join(""),
          );
        for (const b of root.querySelectorAll("[data-preview]"))
          b.onclick = () => preview(Number(b.dataset.preview));
      };
      preview(["ru", "en", "zh"].indexOf(lang));
    }
  }
  const filter = root.querySelector("form.desk-filter");
  if (filter)
    filter.onsubmit = (e) => {
      e.preventDefault();
      location.hash = url({ q: filter.elements.q.value.trim(), page: null });
    };
  function paging(more) {
    return `<div class="fr-line">${page > 1 ? `<a class="btn" href="${url({ page: page - 1 })}">← ${page - 1}</a>` : ""}${more ? `<a class="btn" href="${url({ page: page + 1 })}">${page + 1} →</a>` : ""}</div>`;
  }
}
function preferences() {
  let value;
  try {
    value = JSON.parse(localStorage.getItem("beam-desk"));
  } catch {}
  return {
    days: value?.days === 30 ? 30 : 7,
    compact: value?.compact === true,
    badge: value?.badge !== false,
  };
}

export { labels, shell, section, overviewPanel, preferences, get };

async function expenses(root, { t, lang, signal }, page = 1) {
  const api =
    "https://api.beamwrt.cc/site/support?admin=1&expenses=1&page=" + page;
  const request = async (body) => {
    const r = await fetch(api, {
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    if (!r.ok) throw Error();
    return r.json();
  };
  const data = await request();
  const amount = ({ amount, currency }) =>
    new Intl.NumberFormat(lang, { style: "currency", currency }).format(
      amount / 100,
    );
  const remove = t("Удалить", "Remove", "删除");
  const id = crypto.randomUUID();
  root.innerHTML = card(
    t("Расходы проекта", "Project expenses", "项目支出"),
    `<p>${t("Видны только владельцу, суммы сборов не меняются", "Owner only, funding totals stay unchanged", "仅管理员可见，不影响筹款总额")}</p>
 <h3>${data.totals.map(amount).join(" · ")}</h3>
 <form class="fr-line"><label>${t("Дата", "Date", "日期")} <input name="day" type="date" value="${data.today}" max="${data.today}" required></label>
 <label>${t("Назначение", "Description", "说明")} <input name="note" maxlength="180" required></label>
 <label>${t("Сумма", "Amount", "金额")} <input name="amount" type="number" min="0.01" step="0.01" max="100000000" required></label>
 <select name="currency" aria-label="${t("Валюта", "Currency", "货币")}"><option>RUB</option><option>EUR</option></select>
 <button class="btn primary">${t("Добавить расход", "Add expense", "添加支出")}</button></form>
 <output role="status"></output>
 ${data.items.map((x) => `<div class="fr-line ad-between"><span>${x.day} · ${esc(x.note)}</span><strong>${amount(x)}</strong><button data-remove="${esc(x.id)}">${remove}</button></div>`).join("")}
 <div class="fr-line">${page > 1 ? `<button data-page="${page - 1}">← ${page - 1}</button>` : ""}${data.more ? `<button data-page="${page + 1}">${page + 1} →</button>` : ""}</div>`,
  );
  const form = root.querySelector("form");
  async function save(body, next) {
    root.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      if (body) await request(body);
      await expenses(root, { t, lang, signal }, next);
    } catch {
      root.querySelector("output").textContent = t(
        "Проверь данные и обнови список",
        "Check input and reload the list",
        "检查输入并刷新列表",
      );
      root.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    save(
      {
        ...fields,
        action: "expense",
        id,
        amount: Math.round(Number(fields.amount) * 100),
      },
      1,
    );
  };
  for (const b of root.querySelectorAll("[data-remove]"))
    b.onclick = () => {
      if (confirm(remove + "?"))
        save(
          { action: "removeExpense", id: b.dataset.remove },
          data.items.length === 1 ? Math.max(1, page - 1) : page,
        );
    };
  for (const b of root.querySelectorAll("[data-page]"))
    b.onclick = () => save(null, Number(b.dataset.page));
}
