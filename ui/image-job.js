const api = "https://api.beamwrt.cc/images";
export function imageJob(root, { t, device, signal }) {
  const box = root.querySelector(".image-job");
  if (device.id !== "rc06" || !/^\d+\.\d+\.\d+$/.test(device.version)) {
    box.hidden = true;
    return () => {};
  }
  box.innerHTML = `<h3>${t("Персональная прошивка", "Personal firmware", "自定义固件")}</h3>
 <small data-dispatch-note>${t("Образ подходит только для обновления Beam WRT, состав сборки будет виден в готовых образах и журнале GitHub, тему нужно включить вручную в LuCI", "For Beam WRT upgrades only. Package selections appear in Ready images and public GitHub logs. Switch themes manually in LuCI.", "仅适用于升级 Beam WRT。软件包列表将在现成固件和 GitHub 公开日志中显示。请在 LuCI 中手动切换主题。")}</small>
 <button type="button" class="btn primary" data-build></button>
 <div role="status" aria-live="polite"></div>
 <small data-build-stage hidden></small>
 <div data-after hidden></div>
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
    panel = $("[data-after]"),
    bar = $("progress"),
    stage = $("[data-build-stage]");
  const start = t("Собрать прошивку", "Build firmware", "构建固件");
  const messages = {
    conflict: t(
      "roamd несовместим с usteer и DAWN, проверьте выбранные сервисы и их пакеты LuCI",
      "roamd conflicts with usteer and DAWN. Check the selected services and their LuCI packages.",
      "roamd 与 usteer 和 DAWN 不兼容，请检查所选服务及其 LuCI 软件包。",
    ),
    queued: t("Заявка в очереди", "Build queued", "正在排队"),
    building: t(
      "Собираем и проверяем образ",
      "Building and checking the firmware",
      "正在构建并验证固件",
    ),
    too_large: t(
      "Образ не помещается в раздел прошивки",
      "The firmware partition is too small. Install some packages after upgrading.",
      "固件分区空间不足，部分软件包可在升级后安装。",
    ),
    failed: t(
      "Сборка завершилась ошибкой. Подробности в журнале GitHub. Можно повторить с тем же списком пакетов через две минуты.",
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
    panel.replaceChildren();
    panel.hidden = stage.hidden = true;
    stage.textContent = "";
    bar.hidden = run.hidden = file.hidden = true;
    file.removeAttribute("href");
    hash.textContent = result.textContent = "";
    btn.hidden = false;
    btn.disabled = true;
    btn.onclick = null;
    btn.textContent = start;
  };
  signal?.addEventListener("abort", () => clearTimeout(timer), { once: true });
  return (r) => {
    const token = ++serial;
    reset();
    $("h3").textContent = r.allIncluded
      ? t("Официальная прошивка", "Official firmware", "官方固件")
      : t("Персональная прошивка", "Personal firmware", "自定义固件");
    $("[data-dispatch-note]").hidden = r.allIncluded;
    if (r.allIncluded) {
      btn.hidden = true;
      result.textContent = t(
        "Все выбранные пакеты уже в образе. Файл подходит для обновления Beam WRT.",
        "All selected packages are included. Use this file to upgrade Beam WRT.",
        "已包含所有选中的软件包。此文件仅用于升级 Beam WRT。",
      );
      file.href = device.latest.bin;
      file.textContent = t("Скачать Beam WRT", "Download official image", "下载官方固件") + " " + device.version;
      hash.textContent = "SHA-256 · " + device.latest.sha256;
      file.hidden = false;
      return;
    }
    if (!r.file) {
      if (r.conflicts.length) {
        result.textContent = t("Устраните конфликт в списке пакетов", "Resolve the package conflict", "请解决软件包清单中的冲突");
        return;
      }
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
    const choices = kit.packages.filter(n => !n.startsWith("kmod-"));
    const storage = key + ":after";
    function valid(a) {
      return a && ["extroot", "overlay"].includes(a.target) &&
        Array.isArray(a.packages) && a.packages.length &&
        a.packages.every(n => choices.includes(n));
    }
    function offer() {
      if (!choices.length) {
        result.textContent = t("Модули ядра должны остаться в образе, уменьшите список", "Kernel modules must stay in the image. Reduce your selection.", "内核模块必须保留在固件中，请减少选择。");
        return;
      }
      root.querySelector(".kit-details").open = false;
      panel.hidden = false;
      panel.innerHTML = `<strong>${t("Установить после прошивки", "Install after upgrading", "升级后安装")}</strong>
        <small>${t("Отметьте пакеты, которые роутер скачает сам после обновления", "Select packages to download automatically after upgrading.", "选择升级后自动下载的软件包")}</small>
        <div class="after-list"></div>
        <small data-kept></small>
        <label>${t("Куда установить","Install to","安装位置")}
          <select><option value="extroot">${t("Только на extroot","Extroot only","仅限 extroot")}</option>
          <option value="overlay">${t("Активный раздел","Active storage","当前存储（包括内置闪存）")}</option></select>
        </label><small data-hint></small>
        <button class="btn primary" type="button" data-rebuild></button>`;
      const list = $(".after-list"), select = $("[data-after] select"), submit = $("[data-rebuild]");
      select.value = kit.after?.target || "extroot";
      for (const name of choices) {
        const label = document.createElement("label"), input = document.createElement("input");
        input.type = "checkbox";
        input.checked = kit.after ? kit.after.packages.includes(name) : true;
        input.value = name;
        const title = document.createElement("span");
        title.textContent = name;
        label.append(input, title);
        list.append(label);
      }
      const selected = () => [...list.querySelectorAll(":checked")].map(x => x.value);
      const update = () => {
        const packages = selected();
        submit.disabled = !packages.length || (select.value === kit.after?.target &&
          JSON.stringify(packages) === JSON.stringify(kit.after.packages));
        submit.textContent = t("Пересобрать образ","Rebuild firmware","重新构建");
        const kept = kit.packages.filter(n => !packages.includes(n));
        $("[data-kept]").textContent = kept.length
          ? t("В образе", "In image", "保留在固件中") + " · " + kept.join(", ")
          : t("В образе останется базовый набор", "Base image only", "固件仅保留基础软件包");
        $("[data-hint]").textContent = select.value === "extroot"
          ? t("Установка начнётся, когда подключится extroot и появится интернет", "Installation waits for extroot and internet access.", "挂载 extroot 并联网后开始安装")
          : t("Без настроенного extroot пакеты займут внутреннюю память", "Without extroot, packages use internal storage.", "未配置 extroot 时会使用内置存储");
      };
      panel.onchange = update;
      update();
      submit.onclick = () => {
        kit.after = {target: select.value, packages: selected()};
        id = "";
        reset();
        check();
      };
    }
    let id = "";
    try {
      id = localStorage.getItem(key) || "";
      const saved = JSON.parse(localStorage.getItem(storage));
      if (id && saved?.id === id && valid(saved.after)) kit.after = saved.after;
    } catch {}
    if (!/^[a-f0-9]{64}$/.test(id)) id = "";
    const active = () => token === serial && !signal?.aborted;
    let retries = 0;
    let lastProbe = {run:0, time:0};
    async function showWorkflowStep(runId, failed) {
      if(!Number.isSafeInteger(runId)||runId<=0)return;
      const now=Date.now();
      if(!failed&&lastProbe.run===runId&&now-lastProbe.time<30000)return;
      lastProbe={run:runId,time:now};
      try {
        const response=await fetch("https://api.github.com/repos/timofey-maykov/be7000-openwrt/actions/runs/"+runId+"/jobs?per_page=30",{
          credentials:"omit",
          signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])
        });
        if(!response.ok||!active())return;
        const {jobs}=await response.json();
        if(!Array.isArray(jobs)||!active())return;
        if(!failed && bar.hidden)return;
        const steps=jobs.flatMap(job=>Array.isArray(job.steps)?job.steps:[]);
        const step=steps.find(item=>failed?item.conclusion==="failure":item.status==="in_progress");
        if(typeof step?.name!=="string")return;
        stage.textContent=(failed?t("Ошибка на этапе","Failed step","失败步骤"):t("Сейчас","Current step","当前步骤"))+" · "+step.name.slice(0,180);
        stage.hidden=false;
      }catch{
        // The build status still comes from the Beam WRT API.
      }
    }
    async function check() {
      if (!active()) return;
      clearTimeout(timer);
      btn.disabled = true;
      bar.hidden = false;
      if (!id) {
        stage.hidden=true;
        result.textContent = t(
          "Отправляем список пакетов…",
          "Submitting packages…",
          "正在提交软件包…",
        );
      }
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
          if (kit.after) localStorage.setItem(storage, JSON.stringify({ id, after: kit.after }));
          else localStorage.removeItem(storage);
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
          bar.hidden = false;
          bar.removeAttribute("value");
          bar.setAttribute("aria-label",messages[data.state]);
          run.textContent=t("Открыть журнал сборки","Open build log","打开构建日志")+" ↗";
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
          if(data.state==="building")void showWorkflowStep(data.run,false);
          timer = setTimeout(check, 13000);
          return;
        }
        if (
          data.state === "ready" &&
          /^[a-f0-9]{64}$/.test(data.sha) &&
          Number.isFinite(data.expires) &&
          data.expires > Date.now() / 1000
        ) {
          btn.hidden = bar.hidden = stage.hidden = true;
          result.textContent =
            t("Скачать до ", "Available until ", "下载截止 ") +
            new Date(data.expires * 1000).toLocaleString(document.documentElement.lang);
          if (kit.after) {
            root.querySelector(".kit-details").open = false;
            panel.hidden = false;
            panel.textContent = (kit.after.target === "extroot"
              ? t("После подключения extroot","Once extroot is mounted","挂载 extroot 后")
              : t("После загрузки на активный раздел","After boot on active storage","启动后安装至当前存储")) +
              " · " + kit.after.packages.join(", ");
          }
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
          offer();
          btn.hidden = bar.hidden = true;
          return;
        }
        stage.hidden=true;
        if(data.state==="failed")void showWorkflowStep(data.run,true);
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
        btn.disabled = e.message === "conflict";
        bar.hidden = true;
        btn.hidden = false;
        btn.textContent = id
          ? t("Проверить статус", "Check status", "查看进度")
          : e.message==="failed"?t("Повторить с теми же пакетами","Retry with the same packages","使用同一软件包列表重试"):start;
      }
    }
    btn.onclick = check;
    btn.disabled = false;
    if (id) check();
  };
}
