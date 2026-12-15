// Only enums from this local parser can reach the issue template.
const commands = {
  boot: "cat /proc/uptime",
  crash:
    "if [ -s /etc/be7000-crash/last.log ]; then echo saved; else echo absent; fi",
  wifi: 'iw dev | awk \'$1 == "type" && $2 == "AP" {n++} END {print n+0}\'',
  usb: "df -h /overlay",
  space: "awk '/^MemAvailable:/ {print $2, $3}' /proc/meminfo",
  store:
    "grep -Ei 'no space left|unsatisfiable|unable to select packages|temporary error|checksum|signature' /tmp/beam-store/last.log | tail -n 5",
};
export function classify(id, text) {
  if (typeof text !== "string" || !text.trim()) return "none";
  if (text.length > 4096) return "unknown";
  const x = text.trim();
  if (id === "boot" && /^\d{1,10}(?:\.\d+)?\s+\d{1,12}(?:\.\d+)?$/.test(x))
    return Number(x.split(/\s/)[0]) < 600 ? "recent" : "running";
  if (id === "crash" && /^(saved|absent)$/.test(x)) return x;
  if (id === "wifi" && /^\d{1,3}$/.test(x)) return Number(x) ? "ap" : "noap";
  if (id === "usb") {
    const matches = x
      .split(/\r?\n/)
      .filter((l) => /\s\d{1,3}%\s+\/overlay$/.test(l.trim()));
    if (matches.length !== 1) return "unknown";
    const dev = matches[0].trim().split(/\s/)[0];
    if (/^\/dev\/sd[a-z]+\d*$/.test(dev)) return "disk";
    if (/^(?:\/dev\/)?ubi\d+(?:_\d+|:[\w-]+)$/.test(dev)) return "ubi";
  }
  if (id === "space" && /^\d{1,10}\s+kB$/.test(x))
    return parseInt(x, 10) < 65536 ? "low" : "memory";
  if (id === "store") {
    if (/signature|checksum/i.test(x)) return "integrity";
    if (/no space left/i.test(x)) return "full";
    if (/unsatisfiable|unable to select packages/i.test(x)) return "deps";
    if (/temporary error/i.test(x)) return "retry";
  }
  return "unknown";
}
const facts = {
  none: "No output supplied",
  unknown: "Inconclusive",
  recent: "Uptime under 10 minutes",
  running: "Uptime at least 10 minutes",
  saved: "A saved crash report exists",
  absent: "No saved crash report found",
  ap: "AP interface present",
  noap: "No AP interface listed",
  disk: "Disk mounted at /overlay",
  ubi: "UBI mounted at /overlay",
  memory: "MemAvailable at least 64 MiB",
  low: "MemAvailable below 64 MiB",
  integrity: "Signature or checksum message",
  full: "Out of space message",
  deps: "Dependency resolution message",
  retry: "Temporary error message",
};
const prompts = {
  boot: "Can you reach LuCI by Ethernet?",
  crash: "Did uptime reset?",
  wifi: "Are all clients affected?",
  usb: "Was extroot previously enabled?",
  space: "Is available RAM falling at idle?",
  store: "Is this an installation failure after the build?",
};
export function report(id, answer, finding) {
  if (
    !Object.hasOwn(prompts, id) ||
    !["yes", "no", "unsure"].includes(answer) ||
    !Object.hasOwn(facts, finding)
  )
    throw Error("Unknown diagnostic option");
  return [
    "Beam WRT · " + id,
    "Device and hardware revision: [add model]",
    "Installed version: [add version]",
    "",
    prompts[id] + " " + answer,
    "Local check: " + facts[finding],
    "",
    "Steps to reproduce:",
    "Expected behavior:",
    "Actual behavior:",
  ].join("\n");
}
export function render(root, { t, link, icon, args, device }) {
  const topics = {
    boot: [
      "router",
      t("Роутер не загрузился", "Boot problems", "无法启动"),
      "3-rollback-and-problems",
      t(
        "LuCI открывается по кабелю?",
        "Can you reach LuCI by Ethernet?",
        "通过网线能访问 LuCI 吗？",
      ),
      t(
        "Посмотрите версию на странице Обзор, возможно, роутер загрузился с другого слота",
        "Check the version in Overview. The previous slot may have booted.",
        "请在概览中核对版本，可能已回到之前的槽位。",
      ),
      t(
        "Проверьте кабель и адрес шлюза, если SSH недоступен, пропустите команду, не переключайте слоты наугад",
        "Check the cable and gateway address. Skip the command if SSH is unavailable. Do not switch slots blindly.",
        "请检查网线和网关地址，无法连接 SSH 时跳过命令。请勿盲目切换槽位。",
      ),
    ],
    crash: [
      "bug",
      t("Случайная перезагрузка", "Unexpected reboot", "意外重启"),
      "crash-reports",
      t("Время работы сбросилось?", "Did uptime reset?", "运行时间归零了吗？"),
      t(
        "До отключения питания проверьте, есть ли отчёт, и сохраните его командой be7000-last-crash",
        "Check for a report. Before powering off, save the output of be7000-last-crash privately.",
        "断电前检查报告，运行 be7000-last-crash 并私下保存输出。",
      ),
      t(
        "Посмотрите время работы в LuCI, если роутер не перезагружался, проверьте связь отдельно по кабелю и Wi-Fi",
        "Check uptime in LuCI. If unchanged, test Ethernet and Wi-Fi separately.",
        "请在 LuCI 核对运行时间，如未归零请分别测试有线和无线。",
      ),
    ],
    wifi: [
      "wifi-off",
      t("Пропал Wi-Fi", "Wi-Fi disconnected", "无线断开"),
      "debugging",
      t(
        "Отключились все устройства?",
        "Are all clients affected?",
        "所有设备都断开了吗？",
      ),
      t(
        "Подключитесь по кабелю и проверьте состояние обоих диапазонов в LuCI.",
        "Use Ethernet to check both bands in LuCI.",
        "通过网线连接，在 LuCI 检查两个频段的状态。",
      ),
      t(
        "Сравните другое устройство на том же диапазоне и отметьте время обрыва.",
        "Compare another device on the same band and note the time of the drop.",
        "请对比同一频段的其他设备并记录断开时间。",
      ),
    ],
    usb: [
      "usb",
      t("USB и extroot", "USB and extroot", "USB 与 extroot"),
      "storage",
      t(
        "Extroot уже был настроен?",
        "Was extroot previously enabled?",
        "之前配置了 extroot 吗？",
      ),
      t(
        "До проверки /overlay не форматируйте диск и не восстанавливайте бэкап.",
        "Check /overlay before doing anything else. Do not format the disk or restore backups yet.",
        "检查 /overlay 之前不要格式化硬盘或恢复备份。",
      ),
      t(
        "USB-диск может быть подключён, но не использоваться для /overlay, проверьте это в LuCI",
        "An ordinary USB drive can mount elsewhere. Check Storage in LuCI.",
        "普通 USB 硬盘可能挂载在其他目录。请在 LuCI 检查存储页面。",
      ),
    ],
    space: [
      "cpu",
      t("Не хватает памяти", "Memory pressure", "内存不足"),
      "storage",
      t(
        "Доступная ОЗУ убывает в простое?",
        "Is available RAM falling at idle?",
        "空闲时可用内存持续下降吗？",
      ),
      t(
        "Сравните несколько замеров через пять минут и список процессов в top.",
        "Compare samples five minutes apart and inspect processes with top.",
        "每隔五分钟对比数据，使用 top 查看进程。",
      ),
      t(
        "Здесь проверяем только оперативную память, место под пакеты покажет команда df -h /overlay",
        "For package storage check df -h /overlay. The check below measures RAM only.",
        "安装软件包前请用 df -h /overlay 检查磁盘空间。下方仅检查内存。",
      ),
    ],
    store: [
      "package",
      t("Пакет не ставится", "Package install failed", "软件包安装失败"),
      "store",
      t(
        "Сборка завершена, ошибка при установке?",
        "Is this an installation error after a successful build?",
        "构建成功后安装失败吗？",
      ),
      t(
        "Проверьте план установки, зависимости и свободное место, журнал можно посмотреть до перезагрузки",
        "Review the install plan, free space and dependencies. The log lasts until reboot.",
        "请检查安装计划、可用空间和依赖项，日志将在重启时清除。",
      ),
      t(
        "Откройте Мои сборки в LuCI, в журнале ниже видно только установку на роутере",
        "Open My builds in LuCI. The log below covers only local installation.",
        "在 LuCI 打开我的构建，下方日志仅涉及本地安装。",
      ),
    ],
  };
  const results = {
    none: t(
      "Если нет SSH, пропустите этот шаг, весь лог сюда вставлять не нужно",
      "Skip if SSH is unavailable. Do not paste full logs.",
      "没有 SSH 时可跳过。请勿粘贴完整日志。",
    ),
    unknown: t(
      "Не удалось разобрать вывод, вставьте только результат команды без строки приглашения",
      "Unrecognized output. Paste only the result without the shell prompt.",
      "无法识别，请仅粘贴结果，不含命令提示符。",
    ),
    recent: t(
      "Роутер работает меньше 10 минут, проверьте ещё раз попозже",
      "Uptime under 10 minutes. Check again later.",
      "启动不足 10 分钟，请稍后再检查。",
    ),
    running: t(
      "Роутер работает уже 10 минут или дольше, проверьте версию и сеть",
      "Uptime is at least 10 minutes. Check the version and network.",
      "运行时间已超过或等于 10 分钟，请检查版本及网络。",
    ),
    saved: t(
      "Отчёт есть, посмотрите дату, он мог остаться от прошлого сбоя",
      "A report exists. Check its date, it could be from an earlier crash.",
      "已有报告，请核对日期，可能来自之前的故障。",
    ),
    absent: t(
      "Отчёта нет или он пустой, это ещё не значит, что сбоя не было",
      "The file is absent or empty. A crash is still possible.",
      "文件为空或不存在，不能排除崩溃。",
    ),
    ap: t(
      "Точка доступа есть, проверьте диапазон и подключение устройства",
      "An AP interface exists. Check the band and client association separately.",
      "存在 AP 接口，请单独确认频段和客户端连接。",
    ),
    noap: t(
      "Команда не нашла точек доступа, проверьте ошибки iw и состояние Wi-Fi",
      "No AP listed. Check for iw errors and inspect the radios.",
      "未列出 AP。请检查 iw 错误和无线状态。",
    ),
    disk: t(
      "Диск подключён к /overlay, если пакеты пропали, проверьте logread -e be7000-romsync",
      "A disk backs /overlay. For missing packages check logread -e be7000-romsync.",
      "/overlay 已挂载磁盘。若包缺失请检查 logread -e be7000-romsync。",
    ),
    ubi: t(
      "Роутер использует внутреннюю память, если настраивали extroot, проверьте USB в LuCI",
      "Internal storage is active. If you expected extroot, check USB in LuCI.",
      "当前使用内部存储。若已配置 extroot 请在 LuCI 检查 USB。",
    ),
    memory: t(
      "Доступно не меньше 64 МиБ ОЗУ, по одному замеру утечку не определить",
      "At least 64 MiB available. One sample cannot exclude a leak.",
      "可用内存至少 64 MiB，单次读数无法排除泄漏。",
    ),
    low: t(
      "Доступно меньше 64 МиБ ОЗУ, проверьте нагрузку и повторите замер в простое",
      "Less than 64 MiB available. Check load and measure again at idle.",
      "可用内存不足 64 MiB，请检查负载并在空闲时重测。",
    ),
    integrity: t(
      "Проверьте, откуда скачан пакет, не отключайте проверку подписи и контрольной суммы",
      "Signature or checksum mentioned. Verify the source and keep checks enabled.",
      "涉及签名或校验和。核对来源，不要关闭验证。",
    ),
    full: t(
      "Не хватает места, проверьте через df -h разделы /tmp и /overlay",
      "Out of space. Check df -h for /tmp and /overlay.",
      "空间不足，请用 df -h 检查 /tmp 和 /overlay。",
    ),
    deps: t(
      "Сверьте зависимости и версию ядра, не ставьте модуль принудительно",
      "Check dependencies and kernel version. Do not force the module installation.",
      "核对依赖和内核版本，不要强制安装。",
    ),
    retry: t(
      "Попробуйте ещё раз, проверьте интернет и доступность фида",
      "Temporary error. Check internet access and feed availability.",
      "临时错误。检查网络和软件源状态。",
    ),
  };
  const id = args[0],
    base = document.createElement("div");
  base.className = "diag";
  root.replaceChildren(base);
  if (!Object.hasOwn(topics, id)) {
    base.innerHTML =
      '<div class="cards">' +
      Object.entries(topics)
        .map(
          ([key, [ico, title, , q]]) =>
            '<a class="tile" href="' +
            link("help/" + key) +
            '"><span class="ico">' +
            icon(ico) +
            "</span><h3>" +
            title +
            "</h3><p>" +
            q +
            "</p></a>",
        )
        .join("") +
      "</div>";
    return;
  }
  const [, title, doc, q, yes, no] = topics[id];
  base.innerHTML =
    '<a href="' +
    link("help") +
    '">← ' +
    t("Все проблемы", "All topics", "所有问题") +
    '</a><h2 class="subhead">' +
    title +
    '</h2><div class="panel"><h3>' +
    q +
    '</h3><div class="flow">' +
    [
      t("Да", "Yes", "是"),
      t("Нет", "No", "否"),
      t("Не знаю", "Not sure", "不确定"),
    ]
      .map(
        (v, i) =>
          '<button class="btn" data-answer="' +
          i +
          '" aria-pressed="false">' +
          v +
          "</button>",
      )
      .join("") +
    '</div><div class="advice" role="status"></div><div class="detail" hidden><p>' +
    t(
      "Выполните команду по SSH, сайт к роутеру не подключается",
      "Run this command yourself over SSH. The site does not connect to your router.",
      "请自行通过 SSH 执行此命令，网站不会连接路由器。",
    ) +
    "</p><pre></pre><label>" +
    t(
      "Результат команды, необязательно",
      "Command output, optional",
      "命令结果，可选",
    ) +
    '<textarea rows="3" autocomplete="off" spellcheck="false"></textarea></label><small>' +
    t(
      "До 4096 символов, текст остаётся в браузере и в отчёт не попадает",
      "Up to 4096 characters. Input stays in your browser and is excluded from the report.",
      "最多 4096 字符。内容仅在浏览器中处理，不写入报告。",
    ) +
    '</small><p role="status" class="verdict"></p></div><a href="' +
    link("docs/" + doc) +
    '">' +
    t("Открыть инструкцию", "Read the guide", "阅读说明") +
    '</a><div class="detail" hidden><details><summary>' +
    t(
      "Подготовить обращение на GitHub",
      "Prepare a GitHub issue",
      "准备 GitHub 问题模板",
    ) +
    "</summary><p>" +
    t(
      "Проверьте текст, добавьте модель и версию, без вас ничего не отправится",
      "Review the template and add your model and version manually. Nothing is sent automatically.",
      "检查模板并手动填写型号和版本。不会自动提交。",
    ) +
    '</p><pre></pre><div class="flow"><button class="btn">' +
    t("Копировать шаблон", "Copy template", "复制模板") +
    '</button><a href="https://github.com/' +
    device.repo +
    '/issues/new" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div></details></div></div>';
  const $ = (s) => base.querySelector(s);
  $("pre").textContent = commands[id];
  let answer;
  function refresh() {
    const finding = classify(id, $("textarea").value);
    $(".verdict").textContent = results[finding];
    $("details pre").textContent = report(id, answer, finding);
  }
  $("textarea").oninput = refresh;
  const buttons = base.querySelectorAll("[data-answer]");
  buttons.forEach(
    (b, i) =>
      (b.onclick = () => {
        answer = ["yes", "no", "unsure"][i];
        buttons.forEach((el) =>
          el.setAttribute("aria-pressed", String(el === b)),
        );
        $(".advice").textContent =
          i === 0
            ? yes
            : i === 1
              ? no
              : t(
                  "Сначала сверьтесь с инструкцией.",
                  "Start with the guide.",
                  "请先查阅说明。",
                ) +
                " " +
                no;
        base.querySelectorAll(".detail").forEach((el) => (el.hidden = false));
        refresh();
      }),
  );
  $("details button").onclick = async (e) => {
    const b = e.currentTarget,
      txt = b.textContent;
    try {
      await navigator.clipboard.writeText($("details pre").textContent);
      b.textContent = t("Скопировано", "Copied", "已复制");
    } catch {
      getSelection().selectAllChildren($("details pre"));
      b.textContent = t("Выделено", "Selected", "已选中");
    }
    setTimeout(() => (b.textContent = txt), 1600);
  };
}
