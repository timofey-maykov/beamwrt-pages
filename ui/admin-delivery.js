const endpoint = "https://api.beamwrt.cc/site/delivery";
const e = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function controls(root, ctx, tab) {
  const { t, signal, lang } = ctx,
    fixes = tab === "fixes",
    release = tab === "releases";
  const labels = {
    build: t("Запустить сборку", "Start build", "启动构建"),
    retry: t("Пересобрать", "Retry build", "重新构建"),
    cancel: t("Отменить сборку", "Cancel build", "取消构建"),
    publish: t("Опубликовать прошивку", "Publish firmware", "发布固件"),
    pause: t("Приостановить", "Pause", "暂停"),
    resume: t("Возобновить", "Resume", "恢复"),
    sync: t("Повторить синхронизацию", "Retry sync", "重新同步"),
  };
  const title = fixes
    ? t("Распространение исправлений", "Fix distribution", "修复分发")
    : release
      ? t("Выпуск прошивки", "Firmware release", "发布固件")
      : t("Сборки прошивки", "Firmware builds", "固件构建");
  const unavailable = t(
    "Управление недоступно, проверь настройки API и обнови данные",
    "Controls unavailable. Check API settings and refresh",
    "操作不可用，请检查 API 设置并刷新",
  );
  const stale = t(
    "Состояние изменилось, обнови данные перед повтором",
    "State changed. Refresh before retrying",
    "状态已改变，请先刷新",
  );
  const unknown = t(
    "Результат неизвестен, сначала проверь журнал и состояние GitHub",
    "Outcome unknown. Check history and GitHub first",
    "结果未知，请先检查历史和 GitHub",
  );
  const states = {
    success: t("Успешно", "Succeeded", "成功"),
    failure: t("Ошибка", "Failed", "失败"),
    failed: t("Отклонено", "Rejected", "被拒绝"),
    accepted: t("Запрос принят", "Accepted", "已接受"),
    sending: t("Отправка", "Sending", "发送中"),
    unknown: t("Нет подтверждения", "Unconfirmed", "未确认"),
    queued: t("В очереди", "Queued", "排队中"),
    in_progress: t("В работе", "Running", "运行中"),
    cancelled: t("Отменено", "Cancelled", "已取消"),
    timed_out: t("Превышено время", "Timed out", "超时"),
    waiting: t("Ожидание", "Waiting", "等待中"),
    pending: t("Ожидание", "Pending", "等待中"),
    skipped: t("Пропущено", "Skipped", "已跳过"),
  };
  const yes = t("Подтвердить", "Confirm", "确认"),
    back = t("Отмена", "Cancel", "取消"),
    refresh = t("Обновить", "Refresh", "刷新");
  const when = (v) =>
    new Date(v).toLocaleString(lang, {
      dateStyle: "short",
      timeStyle: "short",
    });
  root.innerHTML = `<section class="fr-card shipping"><div class="fr-line ad-between"><h3>${title}</h3><button class="btn" data-reload>↻ ${refresh}</button></div><output role="status"></output><div data-list></div><dialog><form><h3></h3><p></p><label></label><div class="fr-line"><button type="button" class="btn">${back}</button><button class="btn primary">${yes}</button></div></form></dialog></section>`;
  const $ = (s) => root.querySelector(s),
    status = $("output"),
    list = $("[data-list]"),
    reload = $("[data-reload]"),
    dialog = $("dialog");
  let busy = false,
    timer,
    actions = [];
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      dialog.close();
    },
    { once: true },
  );
  const button = (action, payload, subject, disabled = false) => {
    actions.push({ action, ...payload, subject });
    return `<button class="btn ${["build", "publish", "resume"].includes(action) ? "primary" : ""}" data-job="${action}" data-index="${actions.length - 1}" ${disabled ? "disabled" : ""}>${labels[action]}</button>`;
  };
  const row = (a, b, c = "") =>
    `<div class="ship-row"><div><strong>${e(a)}</strong><small>${e(b)}</small></div><div class="fr-line">${c}</div></div>`;
  function paint(data) {
    actions = [];
    let html = data.enabled ? "" : `<p>${unavailable}</p>`;
    if (fixes) {
      html += `<small>${t("Пауза действует после обновления каталога на сайте и следующей проверки в LuCI, уже скачанные пакеты и прямые ссылки остаются доступны", "Pauses take effect after site sync and the next LuCI check. Downloads and direct links remain available.", "网站同步并在 LuCI 下次检查后生效，已下载的软件包和直链仍可使用")}</small>`;
      for (const item of data.items) {
        const gate = data.gates.find((g) => g.target === item.target);
        const paused = !!gate?.paused;
        const [, version, pkg, rev] = item.target.split("@");
        const label = pkg + " · " + rev;
        const payload = { target: item.target, revision: gate?.revision || 0 };
        const waiting = item.paused !== paused;
        const visible = item.paused
          ? t("Приостановлено", "Paused", "已暂停")
          : t("Доступно", "Available", "可用");
        const note = waiting
          ? paused
            ? t("Ожидается пауза", "Pause pending", "等待暂停")
            : t("Ожидается возобновление", "Resume pending", "等待恢复")
          : visible;
        html += row(
          label,
          `Xiaomi BE7000 · ${version} · ${note}`,
          button(paused ? "resume" : "pause", payload, label, !data.enabled) +
            (waiting ? button("sync", payload, label, !data.enabled) : ""),
        );
      }
    } else if (data.enabled) {
      const head = data.head.slice(0, 10);
      html += row(
        "main · " + head,
        "Xiaomi BE7000 · RC06",
        button("build", { head: data.head }, head, data.busy),
      );
      if (release) {
        const checks = [
          [
            data.verified,
            t(
              "Проверочная сборка этого коммита",
              "Test build of this commit",
              "当前提交的测试构建",
            ),
          ],
          [data.notes, t("Описание релиза", "Release notes", "发布说明")],
          [!data.tagged, t("Тег свободен", "Tag available", "标签未使用")],
          [
            !data.busy,
            t("Нет активных сборок", "No active builds", "无运行中的构建"),
          ],
        ];
        html += row(
          data.version + " → " + data.next,
          checks.map(([ok, what]) => (ok ? "✓ " : "○ ") + what).join(" · "),
          button(
            "publish",
            { head: data.head, tag: data.next },
            data.next,
            checks.some((x) => !x[0]),
          ),
        );
      }
      html += data.runs
        .map((r) => {
          const manual = r.event === "workflow_dispatch" && r.branch === "main";
          const payload = { head: data.head, run: r.id, attempt: r.attempt };
          const job =
            manual &&
            ["in_progress", "queued", "waiting", "pending"].includes(r.status)
              ? "cancel"
              : manual &&
                  r.sha === data.head &&
                  ["failure", "cancelled", "timed_out"].includes(r.result) &&
                  !data.busy
                ? "retry"
                : "";
          const text = r.result || r.status;
          return row(
            "#" + r.id + " · " + r.branch + " · " + (states[text] || text),
            when(r.created) + " · " + r.sha.slice(0, 10) + " · " + r.attempt,
            `<a href="https://github.com/timofey-maykov/be7000-openwrt/actions/runs/${Number(r.id)}" target="_blank" rel="noopener">${t("Журнал", "Log", "日志")} ↗</a>` +
              (job ? button(job, payload, "#" + r.id) : ""),
          );
        })
        .join("");
    }
    if (data.tasks.length)
      html += `<details><summary>${t("История действий", "Action history", "操作历史")}</summary>${data.tasks.map((x) => row(labels[x.action], x.target + " · " + when(x.created * 1000), e(states[x.status]))).join("")}</details>`;
    list.innerHTML = html;
    if (
      data.busy ||
      data.items?.some(
        (item) =>
          item.paused !==
          !!data.gates.find((g) => g.target === item.target)?.paused,
      )
    )
      timer = setTimeout(() => {
        if (root.isConnected && !dialog.open && !document.hidden) load();
      }, 30000);
  }
  async function request(body) {
    return fetch(endpoint + "?view=" + tab, {
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  }
  async function load() {
    if (busy || signal.aborted || !root.isConnected) return;
    clearTimeout(timer);
    busy = reload.disabled = true;
    try {
      const r = await request();
      if (!r.ok) throw Error();
      paint(await r.json());
    } catch {
      list.textContent = unavailable;
    } finally {
      busy = reload.disabled = false;
    }
  }
  reload.onclick = () => {
    status.textContent = "";
    load();
  };
  list.onclick = (event) => {
    const btn = event.target.closest("[data-job]");
    if (!btn || busy) return;
    const { subject, ...payload } = actions[Number(btn.dataset.index)];
    const typed = payload.action === "publish";
    const form = $("dialog form"),
      label = $("dialog label");
    $("dialog h3").textContent = labels[payload.action];
    $("dialog p").textContent = typed
      ? t(
          "Создание тега запустит публичный выпуск с коммита ",
          "Creating this tag starts a public release from commit ",
          "创建标签将从以下提交启动公开发布 ",
        ) + payload.head.slice(0, 12)
      : subject;
    label.innerHTML = typed
      ? `${t("Введи тег", "Enter tag", "输入标签")} <b>${e(subject)}</b><input required autocomplete="off">`
      : "";
    label.hidden = !typed;
    $("dialog [type=button]").onclick = () => dialog.close();
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (typed && $("dialog input").value !== subject) {
        $("dialog input").setCustomValidity(subject);
        $("dialog input").reportValidity();
        return;
      }
      dialog.close();
      busy = reload.disabled = true;
      clearTimeout(timer);
      list.inert = true;
      status.textContent = states.sending + "…";
      try {
        const r = await request({ ...payload, id: crypto.randomUUID() });
        const result = await r.json();
        if (r.status === 202 && result.accepted)
          status.textContent = t(
            "Запрос принят, проверь результат после обновления",
            "Request accepted. Refresh to check the result",
            "请求已接受，请刷新查看结果",
          );
        else if (result.error === "reauth")
          status.innerHTML = `<a class="btn" target="_blank" rel="noopener" href="https://api.beamwrt.cc/site/login?tab=admin/${tab}">${t("Повтори вход владельца и подтверди действие заново", "Sign in again and repeat the action", "请重新登录并再次确认操作")} ↗</a>`;
        else
          status.textContent = [
            "stale",
            "blocked",
            "duplicate",
            "busy",
          ].includes(result.error)
            ? stale
            : result.error === "unknown"
              ? unknown
              : unavailable;
      } catch {
        status.textContent = unknown;
      } finally {
        busy = reload.disabled = list.inert = false;
        await load();
      }
    };
    if (typed)
      $("dialog input").oninput = (ev) => ev.target.setCustomValidity("");
    dialog.showModal();
  };
  return load();
}

export { controls };
