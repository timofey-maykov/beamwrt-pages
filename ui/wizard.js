import { loadDescription } from "./installer-content.js";
// This parser recognizes partition sizes, never a board ID or the boot loader.
export function parseMTD(raw) {
  if (typeof raw !== "string" || raw.length > 32768) return null;
  const entries = new Map(),
    ids = new Set();
  let header = false;
  for (const row of raw.trim().split(/\r?\n/)) {
    const line = row.trim();
    if (!line) continue;
    if (!header && !ids.size && /^dev:\s+size\s+erasesize\s+name$/.test(line)) {
      header = true;
      continue;
    }
    const m = /^mtd(\d+):\s+([\da-f]{8})\s+([\da-f]{8})\s+"([^"]+)"$/i.exec(
      line,
    );
    if (!m || ids.has(+m[1])) return null;
    ids.add(+m[1]);
    const key = m[4].toLowerCase();
    if (/^(rootfs|rootfs_1|overlay|bdata|0:training|0:art)$/.test(key)) {
      if (entries.has(key) || key !== m[4] || parseInt(m[3], 16) !== 0x20000)
        return null;
      entries.set(key, parseInt(m[2], 16));
    } else if (/^rootfs[_-]?\d/.test(key)) return null;
  }
  const root = entries.get("rootfs"),
    overlay = entries.get("overlay");
  if (
    root === 0x2800000 &&
    entries.get("rootfs_1") === root &&
    overlay === 0x1c00000
  )
    return "stock";
  if (entries.has("rootfs_1")) return null;
  if (root === 0x5000000 && overlay === 0x1c00000) return "single";
  if (
    root === 0x6f00000 &&
    !entries.has("overlay") &&
    !entries.has("bdata") &&
    entries.get("0:art") === 0x100000 &&
    entries.get("0:training") > 0
  )
    return "trial";
  return null;
}
export function supports(fw, type) {
  return (
    ["beam", "xiaomi", "other"].includes(fw) &&
    (type === "stock" || (fw === "beam" && ["single", "trial"].includes(type)))
  );
}
export async function verify(file, hash) {
  if (
    !file?.size ||
    file.size > 128 * 1024 * 1024 ||
    !/^[a-f0-9]{64}$/i.test(hash)
  )
    return false;
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
  );
  return (
    Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") ===
    hash.toLowerCase()
  );
}
export function render(root, ctx) {
  const { device: d, t, route, link } = ctx,
    release = d.latest;
  if (d.id !== "rc06" || d.model !== "RC06") {
    root.textContent = t(
      "Нужна инструкция для вашей модели",
      "This model needs a separate guide",
      "此型号需要单独的指南",
    );
    return;
  }
  const key = "beam-guide-v1:" + d.id + ":" + d.version + ":" + route;
  const stepNames = [
    t("Система", "System", "系统"),
    t("Разметка", "Layout", "分区"),
    t("Подготовка", "Prepare", "准备"),
    t("Установка", "Install", "安装"),
    t("Проверка", "Check", "检查"),
  ];
  const titles = {
    beam: "Beam WRT",
    xiaomi: t("Заводская Xiaomi", "Stock Xiaomi", "小米原厂系统"),
    other: t("Другая OpenWrt", "Other OpenWrt", "其他 OpenWrt"),
    unknown: t("QWRT или не знаю", "QWRT or unsure", "QWRT 或不确定"),
  };
  const layouts = {
    stock: t(
      "Заводская · 2 × 40 МиБ",
      "Stock · 2 × 40 MiB",
      "原厂 · 2 × 40 MiB",
    ),
    single: "QWRT · 80 + 28 MiB",
    trial: "Beam WRT 1.6.5 · 111 MiB",
  };
  const go = (path, label) =>
    '<a href="' + link("docs/" + path) + '">' + label + "</a>";
  const guide = go(
    "qwrt-install",
    t("Как сверить разметку", "Check partition sizes", "核对分区"),
  );
  const backup = go(
    "mtd-backup",
    t("Как сохранить MTD", "Back up MTD", "备份 MTD"),
  );
  const recover = go(
    "3-rollback-and-problems",
    t("Если роутер не загрузился", "Boot recovery", "无法启动时的恢复方法"),
  );
  const btn = (id, txt, css = "") =>
    '<button type="button" class="btn ' +
    css +
    '" data-act="' +
    id +
    '">' +
    txt +
    "</button>";
  const check = (id, txt) =>
    '<label class="wcheck"><input type="checkbox" id="wiz-' +
    id +
    '">' +
    txt +
    "</label>";
  const fresh = () => ({
    fw: route === "update" ? "beam" : "",
    type: "",
    step: 0,
  });
  let state = fresh(),
    saved,
    storage = true;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {
    storage = false;
  }
  // Only retain a resumable checklist, never pasted text, file contents or credentials.
  if (
    !saved ||
    !Number.isInteger(saved.step) ||
    saved.step < 1 ||
    saved.step > 4 ||
    !Object.hasOwn(titles, saved.fw) ||
    saved.fw === "unknown" ||
    (saved.step > 1 && !supports(saved.fw, saved.type))
  )
    saved = null;
  const host = document.createElement("section");
  host.className = "wizard";
  root.replaceChildren(host);
  const $ = (q) => host.querySelector(q);
  const on = (id, fn) => {
    const b = $('[data-act="' + id + '"]');
    if (b) b.onclick = fn;
  };
  function save() {
    try {
      if (state.step) localStorage.setItem(key, JSON.stringify(state));
      else localStorage.removeItem(key);
    } catch {
      storage = false;
    }
  }
  function change(step) {
    state.step = step;
    saved = null;
    save();
    draw();
    $(".wstage").focus();
  }
  function draw() {
    const { step, fw, type } = state,
      upgrade = fw === "beam";
    const instructions = go(
      upgrade ? "2-update" : "1-install",
      t("Пошаговая инструкция", "Step-by-step guide", "分步指南"),
    );
    const summary = [titles[fw], layouts[type]].filter(Boolean).join(" · ");
    host.innerHTML =
      '<div class="step-label">'+t("Шаг","Step","步骤")+" "+(step+1)+" / "+stepNames.length+" · "+stepNames[step]+"</div><ol>" +
      stepNames
        .map(
          (s, i) =>
            "<li " +
            (step === i
              ? 'aria-current="step"'
              : i < step
                ? 'class="done"'
                : "") +
            "><b>" +
            (i + 1) +
            "</b>" +
            s +
            "</li>",
        )
        .join("") +
      '</ol><div class="panel wstage" tabindex="-1">' +
      (step ? "<small>RC06 · " + summary + "</small>" : "") +
      '<div class="wbody"></div><div class="wfoot">' +
      (step ? btn("back", t("Назад", "Back", "返回")) : "") +
      (step || saved
        ? btn("reset", t("Начать заново", "Start over", "重新开始"))
        : "") +
      (step < 4
        ? btn("next", t("Далее", "Continue", "下一步"), "primary")
        : btn("finish", t("Завершить", "Finish", "完成"), "primary")) +
      '</div></div><p class="wsave">' +
      (storage
        ? t(
            "Браузер запомнит, на каком шаге вы остановились",
            "Progress stays in this browser.",
            "进度仅保存在此浏览器中。",
          )
        : t("Сохранение недоступно", "Storage unavailable", "无法保存进度")) +
      "</p>";
    const body = $(".wbody"),
      next = $(".primary");
    next.disabled = true;
    on("back", () => {
      if (step <= 2) state.type = "";
      change(step - 1);
    });
    on("reset", () => {
      state = fresh();
      change(0);
    });
    on("next", () => change(step + 1));
    on("finish", () => {
      state = fresh();
      save();
      host.innerHTML =
        '<div class="panel"><h2>' +
        t("Проверка завершена", "Checklist complete", "检查完成") +
        "</h2><p>" +
        t(
          "Прогресс удалён из браузера.",
          "Saved progress cleared.",
          "已清除进度。",
        ) +
        "</p>" +
        btn("reset", t("Начать заново", "Start over", "重新开始")) +
        "</div>";
      on("reset", () => change(0));
    });
    function gates() {
      const inputs = [...body.querySelectorAll("input[type=checkbox]")];
      const update = () => (next.disabled = !inputs.every((el) => el.checked));
      inputs.forEach((el) => (el.onchange = update));
      update();
    }
    if (!step) {
      body.innerHTML =
        (saved
          ? "<aside>" +
            btn(
              "resume",
              t("Продолжить", "Resume", "继续") +
                " · " +
                stepNames[saved.step] +
                " · " +
                titles[saved.fw],
            ) +
            "</aside>"
          : "") +
        "<h2>" +
        t(
          route==="update"?"Какую прошивку обновляем?":"Какая система сейчас на роутере?",
          route==="update"?"Which firmware are you upgrading?":"What is installed now?",
          route==="update"?"要升级哪个固件？":"当前安装的系统是？",
        ) +
        "</h2>" +
        check(
          "model",
          t(
            "На наклейке снизу указано Xiaomi BE7000, модель RC06",
            "The label on the router says Xiaomi BE7000, model RC06",
            "已确认机身标签为 Xiaomi BE7000，型号 RC06",
          ),
        ) +
        '<div class="wpick">' +
        Object.entries(titles)
          .map(([k, v]) => btn(k, v))
          .join("") +
        '</div><div role="status"></div>';
      function select(k) {
        state.fw = k;
        state.type = "";
        for (const b of body.querySelectorAll(".wpick button"))
          b.setAttribute("aria-pressed", String(b.dataset.act === k));
        $("[role=status]").innerHTML =
          k === "unknown"
            ? "<p>" +
              t(
                "Не устанавливайте образ, для первой установки с QWRT нужна отдельная инструкция под ваш загрузчик",
                "Stop here. First installation from QWRT requires a specific bootloader guide.",
                "请停止操作。从 QWRT 首次安装需要专用引导程序指南。",
              ) +
              "</p>" +
              guide
            : "";
        next.disabled = !$("#wiz-model").checked || !k || k === "unknown";
      }
      on("resume", () => {
        state = {
          fw: saved.fw,
          type: saved.step > 1 ? saved.type : "",
          step: saved.step,
        };
        change(state.step === 3 ? 2 : state.step);
      });
      Object.keys(titles).forEach((k) => on(k, () => select(k)));
      $("#wiz-model").onchange = () => select(state.fw);
      select(fw);
    } else if (step === 1) {
      body.innerHTML =
        "<h2>" +
        t("Проверка разметки", "Check the layout", "检查分区") +
        "</h2><p>" +
        t(
          "Откройте терминал и введите ssh root@192.168.1.1, заменив адрес на IP роутера. После входа выполните команду ниже и вставьте только таблицу разделов. Браузер проверит её на этом устройстве",
          "In a terminal, run ssh root@192.168.1.1 using your router’s IP. Once connected, run the command below and paste only the partition table. Parsing stays in your browser.",
          "在终端中输入 ssh root@192.168.1.1，将地址替换为路由器 IP。登录后执行下方命令，仅粘贴分区表。解析仅在浏览器中进行。",
        ) +
        '</p><code>cat /proc/mtd</code><textarea aria-label="/proc/mtd" autocomplete="off" spellcheck="false" rows="5" placeholder="dev:    size   erasesize  name"></textarea><div class="wmanual"><p>' +
        t(
          "Если знаете разметку, выберите её вручную, для 111 МиБ нужна таблица",
          "Or choose a verified layout manually. 111 MiB requires the table.",
          "也可手动选择已确认的分区。111 MiB 必须粘贴分区表。",
        ) +
        '</p><div class="wpick">' +
        btn("stock", layouts.stock) +
        (upgrade ? btn("single", layouts.single) : "") +
        '</div></div><div role="status"></div>' +
        guide;
      function layout(k) {
        state.type = k || "";
        next.disabled = true;
        for (const b of body.querySelectorAll(".wpick button"))
          b.setAttribute("aria-pressed", String(b.dataset.act === k));
        const dest = $("[role=status]");
        if (!supports(fw, k)) {
          dest.innerHTML =
            "<aside>" +
            t(
              "Совместимость не подтверждена, не устанавливайте образ",
              "Compatibility could not be confirmed. Do not install.",
              "无法确认兼容性，请勿安装。",
            ) +
            "</aside>";
          return;
        }
        dest.innerHTML =
          "<p><strong>" +
          layouts[k] +
          "</strong></p>" +
          check(
            "boot",
            k === "stock"
              ? t(
                  "Проверил размеры разделов и заводской U-Boot",
                  "I verified the sizes and stock U-Boot",
                  "已确认分区大小和原厂 U-Boot",
                )
              : t(
                  "Проверил размеры, один слот и загрузчик по инструкции",
                  "I verified the sizes, single slot and bootloader against the guide",
                  "已按说明确认分区大小、单槽和引导程序",
                ),
          );
        gates();
      }
      const area = $("textarea");
      area.oninput = () => {
        const paste = !!area.value.trim();
        $(".wmanual").hidden = paste;
        if (paste) layout(parseMTD(area.value));
        else {
          state.type = "";
          next.disabled = true;
          $("[role=status]").replaceChildren();
          body
            .querySelectorAll(".wpick button")
            .forEach((b) => b.setAttribute("aria-pressed", "false"));
        }
      };
      on("stock", () => layout("stock"));
      on("single", () => layout("single"));
    } else if (step === 2) {
      body.innerHTML =
        "<h2>" +
        t("До установки", "Before installation", "安装前准备") +
        "</h2><p>" +
        instructions +
        " · " +
        backup +
        "</p>" +
        (fw === "xiaomi" && type === "stock" && route === "install"
          ? '<section data-installer-info hidden></section>'
          : "") +
        check(
          "backup",
          t(
            "Проверил модель RC06 и разметку, сохранил настройки и важные данные на компьютер",
            "I verified RC06 and the layout and saved settings and data to a computer",
            "已核对 RC06 和分区并将配置及重要数据备份到电脑",
          ),
        ) +
        (!upgrade
          ? check(
              "ssh",
              t(
                "Подключил кабель, проверил SSH и сделал копию MTD по инструкции",
                "Ethernet and SSH work, MTD is backed up according to the guide",
                "已连接网线，确认 SSH 可用并按指南备份 MTD",
              ),
            )
          : "") +
        (type !== "stock"
          ? "<aside>" +
            t(
              "Слот один, автоотката нет, при обновлении тома будут созданы заново",
              "No automatic rollback on a single slot. Upgrade recreates volumes.",
              "单槽不支持自动回滚。升级将重新创建卷。",
            ) +
            "</aside>" +
            check(
              "restore",
              t(
                "Сохранил MTD и подготовил рабочий образ для восстановления через U-Boot",
                "I have an MTD backup and a recovery image for U-Boot",
                "已备份 MTD 并准备 U-Boot 恢复镜像",
              ),
            )
          : "") +
        (type === "trial"
          ? guide +
            "<code>cat /etc/be7000-release<br>cat /proc/cmdline<br>ubinfo -a</code>" +
            check(
              "build",
              t(
                "Проверил Beam WRT 1.6.5, BUILD=qwrt111-local-test и ubi.mtd=rootfs",
                "I verified Beam WRT 1.6.5, BUILD=qwrt111-local-test and ubi.mtd=rootfs",
                "已确认 Beam WRT 1.6.5、BUILD=qwrt111-local-test 和 ubi.mtd=rootfs",
              ),
            ) +
            check(
              "ubi",
              t(
                "В ubi0 ровно три исправных динамических тома в порядке 0 kernel, 1 rootfs, 2 rootfs_data",
                "ubi0 has exactly three healthy dynamic volumes in order 0 kernel, 1 rootfs, 2 rootfs_data",
                "ubi0 仅含三个正常的动态卷，依次为 0 kernel、1 rootfs、2 rootfs_data",
              ),
            )
          : "");
      const info = body.querySelector("[data-installer-info]");
      if (info) loadDescription(info, ctx);
      gates();
    } else if (step === 3) {
      const hash = upgrade ? release.sha256 : release.zipSha256,
        url = upgrade ? release.bin : release.zip;
      body.innerHTML =
        "<h2>Beam WRT " +
        d.version +
        "</h2>" +
        (upgrade
          ? "<p>" +
            t(
              "В LuCI откройте Система → Обновление сборки, выберите нужную версию и следуйте подсказкам, для ручной установки скачайте файл ниже",
              "Open System → Firmware Update in LuCI. Follow the prompts if the correct release is offered. For manual upgrades use the file below.",
              "在 LuCI 系统 → 固件更新中确认目标版本并按提示操作。手动升级使用下方文件。",
            ) +
            '</p><div class="wpick">' +
            btn("auto", "LuCI") +
            btn("manual", "sysupgrade.bin") +
            "</div>"
          : "") +
        '<div class="wfile"><a class="btn primary" href="' +
        url +
        '">' +
        t("Скачать", "Download", "下载") +
        " " +
        (upgrade ? "sysupgrade.bin" : "ZIP") +
        "</a><code>" +
        url.split("/").pop() +
        "</code><p>SHA-256</p><code>" +
        hash +
        "</code><label>" +
        t(
          "Выберите скачанный файл для проверки в браузере",
          "Select the download for local verification",
          "选择已下载文件进行本地验证",
        ) +
        '<input type="file"></label><p role="status"></p></div><div class="winstructions"></div>';
      const actions = $(".winstructions"),
        input = $("input[type=file]");
      let sequence = 0;
      function instructionsReady(auto) {
        const advice =
          fw === "xiaomi"
            ? t(
                "Распакуйте ZIP, по инструкции используйте install-from-stock.sh и factory.ubi из этого же архива",
                "Extract the ZIP and follow the guide using its install-from-stock.sh and factory.ubi.",
                "解压 ZIP，按说明使用其中的 install-from-stock.sh 和 factory.ubi。",
              )
            : fw === "other"
              ? t(
                  "Сначала прочитайте инструкцию для другой OpenWrt, запускайте install-from-openwrt.sh только на указанной там разметке",
                  "Read the other OpenWrt section first. Only use install-from-openwrt.sh for the documented layout.",
                  "先阅读其他 OpenWrt 的说明，仅在指定分区使用 install-from-openwrt.sh。",
                )
              : auto
                ? ""
                : t(
                    "Загрузите sysupgrade.bin в разделе резервного копирования и прошивки LuCI",
                    "Upload sysupgrade.bin in LuCI Backup / Flash Firmware.",
                    "在 LuCI 备份与升级页面上传 sysupgrade.bin。",
                  );
        actions.innerHTML =
          "<p>" +
          advice +
          "</p>" +
          instructions +
          "<aside>" +
          t(
            "Если проверка не прошла, остановитесь, во время установки не отключайте питание",
            "Stop on verification errors. Do not disconnect power during installation.",
            "校验失败请停止。安装期间切勿断电。",
          ) +
          "</aside>" +
          check(
            "installed",
            t(
              "Прошивка установлена, роутер перезагрузился",
              "Firmware installed and router restarted",
              "固件已安装并重启",
            ),
          );
        gates();
      }
      function mode(auto) {
        sequence++;
        next.disabled = true;
        actions.replaceChildren();
        input.value = "";
        $("[role=status]").textContent = "";
        $(".wfile").hidden = auto;
        for (const b of body.querySelectorAll(".wpick button"))
          b.setAttribute(
            "aria-pressed",
            String((b.dataset.act === "auto") === auto),
          );
        if (auto) instructionsReady(true);
      }
      on("auto", () => mode(true));
      on("manual", () => mode(false));
      mode(upgrade);
      input.onchange = async () => {
        const id = ++sequence,
          status = $("[role=status]");
        next.disabled = true;
        actions.replaceChildren();
        status.textContent = t("Проверка…", "Checking…", "校验中…");
        try {
          const ok = await verify(input.files[0], hash);
          if (sequence !== id || !body.isConnected) return;
          status.textContent = ok
            ? t("SHA-256 совпадает", "SHA-256 matches", "SHA-256 一致")
            : t(
                "Файл не прошёл проверку, не устанавливайте его",
                "Verification failed. Do not install.",
                "文件校验失败，请勿安装。",
              );
          if (ok) instructionsReady(false);
        } catch {
          if (sequence === id)
            status.textContent = t(
              "Не удалось прочитать файл, не устанавливайте его",
              "Read error. Do not install.",
              "读取失败，请勿安装。",
            );
        }
      };
    } else {
      body.innerHTML =
        "<h2>" +
        t("После перезагрузки", "After reboot", "重启后") +
        "</h2>" +
        check(
          "version",
          t(
            "LuCI показывает Beam WRT",
            "LuCI shows Beam WRT",
            "LuCI 显示 Beam WRT",
          ) +
            " " +
            d.version,
        ) +
        check(
          "connection",
          t(
            "Проверил Wi-Fi и интернет",
            "Wi-Fi and internet work",
            "已验证 Wi-Fi 和互联网",
          ),
        ) +
        "<p>" +
        t(
          "Если используете extroot, проверьте, что /overlay подключён с USB, не форматируйте диск повторно",
          "If using extroot, verify /overlay is on USB. Do not format it again.",
          "若使用 extroot，请确认 /overlay 在 USB 上，切勿重新格式化。",
        ) +
        "</p><code>df -h /overlay</code>" +
        go("storage", "USB · extroot");
      gates();
    }
    if (step >= 2)
      body.insertAdjacentHTML("beforeend", "<p>" + recover + "</p>");
  }
  draw();
}
