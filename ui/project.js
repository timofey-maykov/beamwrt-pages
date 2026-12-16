const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function compare(root, { device: d, lang, t }) {
  const versions = d.history;
  if (versions.length < 2) return;
  const feed = new URL("../" + d.id + "-" + lang + ".xml", import.meta.url).href;
  const pick = (id, title, idx) =>
    `<label>${title}<select id="${id}">${versions.map((r, i) => `<option value="${i}" ${idx === i ? "selected" : ""}>v${esc(r.version)}</option>`).join("")}</select></label>`;
  root.insertAdjacentHTML(
    "afterbegin",
    `<details class="panel subscribe"><summary>${t("Подписаться на релизы", "Subscribe to releases", "订阅版本更新")}</summary><p>${t("Добавьте ссылку в RSS, в ленте будут только стабильные версии для вашей модели", "Add this feed to your RSS reader for stable releases of the selected model.", "将此地址添加到 RSS 阅读器，仅接收所选机型的稳定版本。")}</p><a class="textlink" href="${feed}">${feed}</a></details>
 <section class="panel comparison"><h2>${t("Что изменилось", "What changed", "版本变化")}</h2><div class="range">${pick("fromVersion", t("Моя версия", "My version", "我的版本"), 1)}${pick("toVersion", t("Обновление", "Upgrade to", "更新到"), 0)}</div><div aria-live="polite" id="changes"></div></section>`,
  );
  const from = root.querySelector("#fromVersion"),
    to = root.querySelector("#toVersion");
  function show() {
    const a = Number(from.value),
      b = Number(to.value);
    root.querySelector("#changes").innerHTML =
      a <= b
        ? esc(
            a === b
              ? t("Выбрана одна версия", "Same release", "版本相同")
              : t(
                  "Выберите более новую версию для обновления",
                  "Select a newer target version",
                  "请选择更新的版本",
                ),
          )
        : versions
            .slice(b, a)
            .reverse()
            .map(
              (r) =>
                `<p><strong>v${esc(r.version)}</strong> · ${esc(r.notes[lang])}</p>`,
            )
            .join("");
  }
  from.onchange = to.onchange = show;
  show();
}
export function about(root, { t }) {
  root.innerHTML = `<p class="description">${t("Beam WRT работает на базе OpenWrt, в LuCI можно поставить пакеты, сохранить настройки и обновить прошивку", "Beam WRT is open firmware based on OpenWrt. Manage packages, backups and updates in LuCI.", "Beam WRT 是基于 OpenWrt 的开源固件，可在 LuCI 中管理软件包、备份和更新。")}</p><div class="statgrid">${[
    [
      "demo",
      t("Попробовать LuCI", "Explore LuCI", "试用 LuCI"),
      t(
        "Попробуйте обе темы, настройки останутся в этой вкладке",
        "Try both themes. Changes stay in your browser tab.",
        "在浏览器中试用两种主题，设置仅保存在当前标签页。",
      ),
    ],
    [
      "devices",
      t("Планы по устройствам", "Device roadmap", "设备计划"),
      t(
        "Добавляем новые модели, для каждой ревизии проверяем установку, работу сети и восстановление",
        "We are expanding device support. Installation, networking and recovery need testing for each revision.",
        "计划支持更多机型，每个硬件版本都需验证安装、网络和恢复流程。",
      ),
    ],
    [
      "status",
      t("Как работает магазин", "Store activity", "商店动态"),
      t(
        "Посмотрите, как идут сборки пакетов и работают ли сервисы",
        "Follow package builds and service checks.",
        "查看软件包构建与服务状态。",
      ),
    ],
    [
      "releases",
      t("Развитие проекта", "Project history", "项目历史"),
      t(
        "Сравните версии и подпишитесь на обновления",
        "Compare releases and subscribe to updates.",
        "比较版本并订阅更新。",
      ),
    ],
  ]
    .map(
      ([href, title, desc]) =>
        `<article class="panel"><a class="textlink" href="#${href}">${title} ↗</a><p>${desc}</p></article>`,
    )
    .join("")}</div>`;
}
export function builds(root, { device: d, t, lang, signal }) {
  const panel = document.createElement("section");
  panel.className = "builds";
  root.prepend(panel);
  panel.innerHTML = `<div class="flow"><h2>${t("Сборки магазина", "Store runs", "商店构建")}</h2><button class="btn">${t("Обновить", "Refresh", "刷新")}</button></div><small role="status"></small><div class="runs"></div>`;
  const message = panel.querySelector("small"),
    button = panel.querySelector("button"),
    rows = panel.querySelector(".runs");
  const labels = {
    success: t("Успешно", "Success", "成功"),
    failure: t("Ошибка", "Failed", "失败"),
    cancelled: t("Отменено", "Cancelled", "已取消"),
    in_progress: t("В работе", "Running", "运行中"),
    queued: t("В очереди", "Queued", "排队中"),
    skipped: t("Пропущено", "Skipped", "跳过"),
  };
  let timer;
  async function refresh() {
    if (signal.aborted || button.disabled) return;
    clearTimeout(timer);
    button.disabled = true;
    message.textContent = t(
      "Проверяю GitHub…",
      "Checking GitHub…",
      "正在查询 GitHub…",
    );
    try {
      const r = await fetch(
        "https://api.github.com/repos/" +
          d.repo +
          "/actions/workflows/package-request.yml/runs?per_page=5",
        { signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]) },
      );
      if (!r.ok) throw Error();
      const runs = (await r.json()).workflow_runs;
      rows.innerHTML = runs
        .map(
          (j) =>
            `<a class="rowlink" href="https://github.com/${d.repo}/actions/runs/${Number(j.id)}"><span>#${Number(j.run_number)}<small>${new Date(j.created_at).toLocaleString(lang)}</small></span><span>${esc(labels[j.conclusion || j.status] || j.conclusion || j.status)} ↗</span></a>`,
        )
        .join("");
      message.textContent =
        (runs.length
          ? t(
              "Запуски GitHub Actions, включая проверки очереди",
              "GitHub Actions runs including queue checks",
              "GitHub Actions 运行记录，包括队列检查",
            )
          : t("Запусков пока нет", "No runs yet", "暂无记录")) +
        " · " +
        new Date().toLocaleTimeString(lang);
      if (runs.some((j) => j.status !== "completed"))
        timer = setTimeout(() => {
          if (!document.hidden) refresh();
        }, 90000);
    } catch {
      message.textContent = t(
        "Свежие данные недоступны, ниже последняя проверка сайта",
        "Live data unavailable. Last site check below.",
        "实时数据不可用，请查看下方最近一次检查。",
      );
    } finally {
      button.disabled = false;
    }
  }
  button.onclick = refresh;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  refresh();
}
