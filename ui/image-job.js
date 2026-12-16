const api = "https://api.beamwrt.cc/images";
export function imageJob(root, { t, device, signal }) {
  const box = root.querySelector(".image-job");
  if (device.id !== "rc06" || !/^\d+\.\d+\.\d+$/.test(device.version)) {
    box.hidden = true;
    return () => {};
  }
  box.innerHTML = `<h3>${t("Персональная прошивка", "Personal firmware", "自定义固件")}</h3>
 <small>${t("Образ подходит только для обновления Beam WRT, список пакетов будет виден в журнале GitHub, тему нужно включить вручную в LuCI", "For Beam WRT upgrades only. Package names appear in the public GitHub log. Switch themes manually in LuCI.", "仅适用于升级 Beam WRT。软件包名称会显示在 GitHub 公开日志中。请在 LuCI 中手动切换主题。")}</small>
 <button type="button" class="btn primary" data-build></button>
 <div role="status" aria-live="polite"></div>
 <progress hidden></progress>
 <a class="btn primary" data-image hidden></a>
 <small data-hash></small>
 <a data-run hidden rel="noopener noreferrer" target="_blank">GitHub Actions ↗</a>`;
  const $ = (s) => box.querySelector(s),
    btn = $("[data-build]"),
    result = $("[role=status]"),
    file = $("[data-image]"),
    hash = $("[data-hash]"),
    run = $("[data-run]"),
    bar = $("progress");
  const start = t("Собрать прошивку", "Build firmware", "构建固件");
  const messages = {
    queued: t("Заявка в очереди", "Build queued", "正在排队"),
    building: t(
      "Собираем и проверяем образ",
      "Building and checking the firmware",
      "正在构建并验证固件",
    ),
    too_large: t(
      "Образ не помещается в раздел прошивки, уберите крупные пакеты и соберите заново, их можно установить отдельно через магазин LuCI, если хватит места",
      "The image exceeds the firmware partition size. Remove large packages and rebuild. Install them separately in the LuCI store if storage permits.",
      "固件分区空间不足，请移除较大的软件包后重新构建。如果存储空间足够，可稍后通过 LuCI 商店单独安装。",
    ),
    failed: t(
      "Сборка не удалась, посмотрите журнал, возможно, не хватило места, повторить можно через две минуты",
      "Build failed. Check the log for package or space errors. Retry in two minutes.",
      "构建失败，请查看日志。请在两分钟后重试。",
    ),
    busy: t(
      "Очередь занята, попробуйте позже",
      "Queue busy, try later",
      "队列繁忙，请稍后再试",
    ),
    unavailable: t(
      "Пакет недоступен для этой версии, проверьте список",
      "A package is unavailable for this release. Check your selection.",
      "此版本不支持所选软件包，请检查清单。",
    ),
    profile: t(
      "Обновите страницу и проверьте версию прошивки",
      "Reload to check the firmware version",
      "请刷新页面检查固件版本",
    ),
    offline: t(
      "Нет ответа от сервиса, попробуйте ещё раз",
      "Service unavailable, please retry",
      "服务暂不可用，请重试",
    ),
    expired: t(
      "Срок хранения истёк, соберите образ заново",
      "Download expired. Build again.",
      "下载已过期，请重新构建。",
    ),
  };
  let key,
    serial = 0,
    timer;
  const reset = () => {
    clearTimeout(timer);
    bar.hidden = run.hidden = file.hidden = true;
    file.removeAttribute("href");
    hash.textContent = result.textContent = "";
    btn.hidden = false;
    btn.disabled = true;
    btn.textContent = start;
  };
  signal?.addEventListener("abort", () => clearTimeout(timer), { once: true });
  return (r) => {
    const token = ++serial;
    reset();
    if (!r.file) {
      result.textContent = t(
        "Выберите доступные пакеты",
        "Select available packages",
        "请选择可用软件包",
      );
      return;
    }
    if (r.request.length)
      result.textContent = t(
        "Сначала соберём недостающие пакеты с зависимостями, затем прошивку, это займёт больше времени",
        "Missing packages and dependencies will be built first. This takes longer.",
        "系统会先构建缺失的软件包及依赖，需要更多时间。",
      );
    const kit = { ...r.file, packages: [...r.file.packages].sort() };
    key =
      "beam-job-" +
      kit.device +
      "-" +
      kit.version +
      "-" +
      kit.packages.join(",");
    let id = "";
    try {
      id = localStorage.getItem(key) || "";
    } catch {}
    if (!/^[a-f0-9]{64}$/.test(id)) id = "";
    const active = () => token === serial && !signal?.aborted;
    let retries = 0;
    async function check() {
      if (!active()) return;
      clearTimeout(timer);
      btn.disabled = true;
      bar.hidden = false;
      if (!id)
        result.textContent = t(
          "Отправляем список пакетов…",
          "Submitting packages…",
          "正在提交软件包…",
        );
      try {
        const opts = id
          ? {}
          : {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(kit),
            };
        const res = await fetch(api + (id ? "/" + id : ""), {
          ...opts,
          signal: AbortSignal.timeout(25000),
        });
        const data = await res.json();
        if (!active()) return;
        if (
          !res.ok ||
          !data.id ||
          !/^[a-f0-9]{64}$/.test(data.id) ||
          (id && id !== data.id)
        ) {
          if (res.status === 404) id = "";
          throw Error(data.state);
        }
        retries = 0;
        id = data.id;
        try {
          localStorage.setItem(key, id);
        } catch {}
        if (Number.isSafeInteger(data.run)) {
          run.href =
            "https://github.com/timofey-maykov/be7000-openwrt/actions/runs/" +
            data.run;
          run.hidden = false;
        }
        if (["queued", "building"].includes(data.state)) {
          btn.hidden = true;
          result.textContent =
            (data.state === "building" && r.request.length
              ? t(
                  "Готовим пакеты и образ",
                  "Preparing packages and firmware",
                  "正在准备软件包和固件",
                )
              : messages[data.state]) +
            t(", ", ". ", "。") +
            t(
              "можно закрыть страницу и вернуться с тем же списком",
              "You can come back with this selection.",
              "可关闭页面，稍后使用相同列表返回。",
            );
          timer = setTimeout(check, 13000);
          return;
        }
        if (
          data.state === "ready" &&
          /^[a-f0-9]{64}$/.test(data.sha) &&
          Number.isFinite(data.expires) &&
          data.expires > Date.now() / 1000
        ) {
          btn.hidden = bar.hidden = true;
          result.textContent =
            t("Скачать до ", "Available until ", "下载截止 ") +
            new Date(data.expires * 1000).toLocaleString(document.documentElement.lang);
          file.href = api + "/" + id + "/download";
          file.textContent = t(
            "Скачать sysupgrade.bin",
            "Download sysupgrade.bin",
            "下载 sysupgrade.bin",
          );
          file.hidden = false;
          hash.textContent = "SHA-256 · " + data.sha;
          return;
        }
        id = "";
        try {
          localStorage.removeItem(key);
        } catch {}
        if (data.state === "too_large") {
          result.textContent = messages.too_large;
          btn.hidden = bar.hidden = true;
          return;
        }
        throw Error(data.state);
      } catch (e) {
        if (!active()) return;
        if (
          (e.name === "TypeError" ||
            e.name === "TimeoutError" ||
            e.message === "offline") &&
          retries++ < 2
        ) {
          result.textContent = t(
            "Соединение прервалось, повторяю запрос…",
            "Connection lost, retrying…",
            "连接中断，正在重试…",
          );
          timer = setTimeout(check, 3000 * retries);
          return;
        }
        result.textContent = messages[e.message] || messages.offline;
        btn.disabled = false;
        bar.hidden = true;
        btn.hidden = false;
        btn.textContent = id
          ? t("Проверить статус", "Check status", "查看进度")
          : start;
      }
    }
    btn.onclick = check;
    btn.disabled = false;
    if (id) check();
  };
}
