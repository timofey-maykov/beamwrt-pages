const api = "https://api.beamwrt.cc/images";
const valid = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export function matches(images, selected, base, query, now) {
  const terms = query.toLowerCase().trim().split(/[ ,]+/).filter(Boolean);
  const wanted = selected.filter((n) => !base.has(n));
  const result = [];
  for (const item of images) {
    if (
      !valid(item.id) ||
      !valid(item.sha) ||
      !Number.isSafeInteger(item.expires) ||
      item.expires <= now + 60 ||
      !Array.isArray(item.packages)
    )
      continue;
    const after = item.after?.packages || [];
    const extra = item.packages.filter((n) => !base.has(n));
    const installed = extra.filter((n) => !after.includes(n));
    if (
      !terms.every((q) =>
        [...item.packages, ...base, item.after?.target || ""].some((n) =>
          n.toLowerCase().includes(q),
        ),
      )
    )
      continue;
    const missing = wanted.filter((n) => !extra.includes(n));
    const more = extra.filter((n) => !wanted.includes(n));
    result.push({
      ...item,
      installed,
      missing,
      more,
      deferred: after,
      distance: missing.length + more.length,
    });
  }
  return result.sort((a, b) =>
    selected.length
      ? a.distance - b.distance ||
        a.missing.length - b.missing.length ||
        a.deferred.length - b.deferred.length ||
        b.expires - a.expires
      : b.expires - a.expires,
  );
}
export function gallery(root, { device, t, signal, lang }, selected, esc) {
  const panel = root.querySelector("[data-gallery]");
  if (!panel) return;
  const grid = root.querySelector(".kit-grid");
  const tabs = root.querySelector("[data-kit-tabs]");
  const base = new Set(device.latest.included);
  panel.innerHTML = `<div class="ready-search"><label>${t("Поиск по пакетам", "Find packages", "搜索软件包")}<input type="search" placeholder="nano, samba4-server, extroot"></label>
    <button class="btn" data-refresh>${t("Обновить", "Refresh", "刷新")}</button></div>
    <p role="status"></p><div class="ready-list"></div><button class="btn" hidden data-more>${t("Показать ещё", "Show more", "显示更多")}</button>`;
  const $ = (s) => panel.querySelector(s),
    input = $("input"),
    list = $(".ready-list"),
    status = $("[role=status]");
  let images = [],
    offset = 0,
    timer,
    limit = 8,
    loading = false;
  const now = () => Date.now() / 1000 + offset;
  const line = (title, names, style = "") =>
    names.length
      ? `<div class="${style}"><b>${title}</b><div class="tags">${names.map((x) => "<code>" + esc(x) + "</code>").join("")}</div></div>`
      : "";
  function draw() {
    clearTimeout(timer);
    const chosen = selected();
    const rows = matches(images, chosen, base, input.value, now());
    status.textContent =
      device.name +
      " · " +
      device.version +
      " · " +
      (rows.length
        ? t("Найдено", "Found", "找到") + " " + rows.length
        : t("Подходящих образов нет", "No matching images", "没有匹配的固件"));
    $("[data-more]").hidden = rows.length <= limit;
    list.innerHTML = rows
      .slice(0, limit)
      .map((x) => {
        const title = !chosen.length
          ? t("Готовый образ", "Ready image", "可用固件")
          : x.distance
            ? t("Другой состав", "Different selection", "其他组合")
            : t("Список совпадает", "Same selection", "列表匹配");
        return `<article class="panel"><h3>${title} · ${device.version}</h3>
        <small>${t("Скачать до", "Available until", "下载截止")} ${new Date(x.expires * 1000).toLocaleString(lang)}</small>
        ${line(t("В дополнение к базовому образу", "Added to base firmware", "额外内置"), x.installed)}
        ${line(x.after?.target === "extroot" ? t("После подключения extroot", "Once extroot is mounted", "挂载 extroot 后") : t("После загрузки на активный раздел", "After boot on active storage", "启动后安装到当前分区"), x.deferred, "ready-after")}
        ${line(t("Не хватает", "Missing", "缺少"), x.missing, "ready-diff")}
        ${chosen.length ? line(t("Сверх выбора", "Additional", "额外"), x.more) : ""}
        <details><summary>${t("Базовые пакеты", "Base packages", "基础软件包")} · ${base.size}</summary></details>
        <small>SHA-256 · ${x.sha}</small>
        <button class="btn primary" data-ready="${x.id}">${t("Скачать образ", "Download image", "下载固件")}</button>
        <small role="status"></small></article>`;
      })
      .join("");
    for (const d of list.querySelectorAll("details"))
      d.ontoggle = () => {
        if (d.open && !d.querySelector("div"))
          d.insertAdjacentHTML("beforeend", line("", [...base]));
      };
    const next = Math.min(
      ...images.map((i) => i.expires - 60 - now()).filter((s) => s > 0),
    );
    if (Number.isFinite(next) && !panel.hidden)
      timer = setTimeout(draw, Math.ceil(next * 1000) + 10);
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    clearTimeout(timer);
    list.replaceChildren();
    images = [];
    $("[data-more]").hidden = true;
    status.textContent = t("Загружаем список…", "Loading…", "正在加载…");
    try {
      const res = await fetch(
        api + "?ready=" + encodeURIComponent(device.version),
        { cache: "no-store", signal: AbortSignal.timeout(15000) },
      );
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.images) || !Number.isFinite(data.now))
        throw Error();
      if (signal?.aborted) return;
      offset = data.now - Date.now() / 1000;
      images = data.images;
      draw();
    } catch {
      status.textContent = t(
        "Не удалось получить список, обновите его позже",
        "Could not load images. Retry later.",
        "加载失败，请稍后重试。",
      );
    } finally {
      loading = false;
    }
  }
  tabs.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    for (const tab of tabs.children)
      tab.setAttribute("aria-pressed", String(tab === b));
    grid.hidden = b.hasAttribute("data-browse");
    panel.hidden = !grid.hidden;
    if (grid.hidden) refresh();
    else clearTimeout(timer);
  };
  input.oninput = () => {
    limit = 8;
    if (!loading) draw();
  };
  $("[data-refresh]").onclick = refresh;
  $("[data-more]").onclick = () => {
    limit += 8;
    draw();
  };
  list.onclick = async (e) => {
    const button = e.target.closest("[data-ready]");
    if (!button) return;
    const item = images.find((i) => i.id === button.dataset.ready);
    if (!item || item.expires <= now() + 60) return draw();
    button.disabled = true;
    try {
      const res = await fetch(api + "/" + item.id, {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      const d = await res.json();
      if (res.status === 404 || d.state === "expired") {
        images = images.filter((i) => i !== item);
        draw();
        return;
      }
      if (
        !res.ok ||
        d.state !== "ready" ||
        d.id !== item.id ||
        d.sha !== item.sha ||
        d.expires !== item.expires ||
        item.expires <= now() + 60
      )
        throw Error();
      if (button.isConnected && !panel.hidden && !signal?.aborted)
        location.assign(api + "/" + item.id + "/download");
    } catch {
      button.nextElementSibling.textContent = t(
        "Не удалось проверить файл, обновите список",
        "Cannot verify file. Refresh the list.",
        "无法验证，请刷新列表。",
      );
    } finally {
      button.disabled = false;
    }
  };
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden && !panel.hidden && !loading) draw();
    },
    { signal },
  );
  signal?.addEventListener("abort", () => clearTimeout(timer), { once: true });
}
