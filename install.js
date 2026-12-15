const variants = {
  beam: ["Beam WRT", "Beam WRT", "Beam WRT"],
  xiaomi: ["Заводская Xiaomi", "Stock Xiaomi", "小米原厂固件"],
  other: ["Другая OpenWrt", "Other OpenWrt", "其他 OpenWrt"],
  unknown: ["QWRT / Не знаю", "QWRT / Not sure", "QWRT / 不确定"],
};
const layouts = {
  stock: [
    "Заводской U-Boot · 2 × 40 МиБ",
    "Stock U-Boot · 2 × 40 MiB",
    "原厂 U-Boot · 2 × 40 MiB",
  ],
  single: ["QWRT · 80 + 28 МиБ", "QWRT · 80 + 28 MiB", "QWRT · 80 + 28 MiB"],
  test: [
    "Тестовая 1.6.5 · 111 МиБ",
    "Test build 1.6.5 · 111 MiB",
    "测试版 1.6.5 · 111 MiB",
  ],
  unknown: ["Другая / Не знаю", "Other / Not sure", "其他 / 不确定"],
};
const messages = {
  question: [
    "Что сейчас на роутере?",
    "What is running on your router?",
    "路由器当前运行什么固件？",
  ],
  model: [
    "Сверьте модель на наклейке, эти файлы подходят только для Xiaomi BE7000 RC06",
    "Check the label on the router. These files are only for Xiaomi BE7000 RC06.",
    "请查看机身标签，以下文件仅适用于小米 BE7000 RC06。",
  ],
  layout: [
    "Какая разметка у RC06?",
    "Which partition layout does your RC06 use?",
    "RC06 使用哪种分区布局？",
  ],
  hint: [
    "По SSH выполните cat /proc/mtd и сравните размеры во второй колонке.",
    "Run cat /proc/mtd over SSH and compare the sizes in the second column.",
    "通过 SSH 运行 cat /proc/mtd，核对第二列的大小。",
  ],
  check: [
    "Как проверить разметку",
    "Check the partition layout",
    "检查分区布局",
  ],
  stop: [
    "Сначала уточните разметку",
    "Check compatibility before flashing",
    "请先确认兼容性",
  ],
  nofile: [
    "Если у вас QWRT или вы не знаете разметку, не запускайте установщик Xiaomi, на одном слоте можно только обновить уже установленную Beam WRT",
    "If you run QWRT or are unsure of your layout, do not run the Xiaomi installer. Single-slot support here is for upgrading an existing Beam WRT installation only.",
    "如果当前使用 QWRT 或不确定分区布局，请勿运行小米原厂安装脚本。这里的单槽镜像仅用于升级已安装的 Beam WRT。",
  ],
  single: [
    "На одном слоте автоотката нет, сохраните данные и копию MTD на компьютер, подготовьте рабочий образ и проверьте, как восстановить роутер через U-Boot",
    "Single-slot devices have no automatic rollback. Back up your data and MTD partitions to a computer and prepare a working image and a U-Boot recovery method.",
    "单槽无法自动回滚。请将数据和 MTD 分区备份至电脑，并准备好可用的镜像及 U-Boot 恢复方案。",
  ],
  mtd: ["Резервная копия MTD", "MTD backup", "备份 MTD"],
  test: [
    "Для 111 МиБ проверьте все условия из инструкции, включая BUILD=qwrt111-local-test и ровно три исправных динамических тома ubi0 в порядке kernel, rootfs, rootfs_data, при обновлении они будут созданы заново",
    "Check every requirement in the 111 MiB guide, including BUILD=qwrt111-local-test and exactly three healthy dynamic ubi0 volumes in order, kernel, rootfs, rootfs_data. Upgrading recreates the volumes.",
    "请核对 111 MiB 指南中的所有条件，包括 BUILD=qwrt111-local-test，且 ubi0 仅有三个正常的动态卷，依次为 kernel、rootfs、rootfs_data。升级时将重建这些卷。",
  ],
  confirm: [
    "Проверил все условия для 111 МиБ, копия и образ восстановления готовы",
    "I verified every 111 MiB requirement and prepared a backup and recovery image",
    "已核对全部 111 MiB 条件，备份和恢复镜像已准备好",
  ],
  update: ["Обновление Beam WRT", "Upgrade Beam WRT", "升级 Beam WRT"],
  first: ["Первая установка", "First installation", "首次安装"],
  xiaomi: [
    "Подключите компьютер по кабелю, проверьте вход по SSH под root и сделайте резервную копию по инструкции, затем распакуйте ZIP и возьмите install-from-stock.sh и factory.ubi из одного архива",
    "Connect over Ethernet, verify root SSH access and follow the backup steps in the guide. Extract the ZIP and use install-from-stock.sh and factory.ubi from that same archive.",
    "请使用网线连接，确认可通过 SSH 以 root 身份登录并按指南备份。解压 ZIP，使用同一压缩包内的 install-from-stock.sh 和 factory.ubi。",
  ],
  other: [
    "Сделайте резервную копию, для совместимых сборок OpenWrt с заводской разметкой используйте install-from-openwrt.sh из ZIP по инструкции для другой OpenWrt, install-from-stock.sh здесь не подходит",
    "Back up first. For compatible OpenWrt builds on the stock layout, follow the other OpenWrt section of the guide and use install-from-openwrt.sh from the ZIP. Do not use install-from-stock.sh.",
    "请先备份。对于原厂分区上的兼容 OpenWrt 固件，按指南中其他 OpenWrt 部分操作，使用 ZIP 内的 install-from-openwrt.sh。请勿使用 install-from-stock.sh。",
  ],
  beam: [
    "Сохраните настройки на компьютер, в LuCI откройте Система → Обновление сборки, для ручной установки выберите sysupgrade.bin в разделе резервного копирования и прошивки, если файл не прошёл проверку, остановитесь",
    "Back up your settings to a computer. Open System → Firmware Update in LuCI. For manual upgrades, upload sysupgrade.bin under Backup / Flash Firmware. Stop if validation fails.",
    "请先将设置备份到电脑。在 LuCI 中打开系统 → 固件更新。手动升级时，在备份与升级页面上传 sysupgrade.bin。验证失败时请停止操作。",
  ],
  download: ["Скачать", "Download", "下载"],
  guide: ["Инструкция", "Step-by-step guide", "操作指南"],
  verify: [
    "Проверить файл на этом устройстве",
    "Verify a file on this device",
    "在本机验证文件",
  ],
  local: [
    "Браузер проверит SHA-256 прямо на вашем устройстве, файл никуда не отправится",
    "The file stays on this device. Its SHA-256 is compared with the expected hash.",
    "文件仅在本机读取，将比对所选文件的 SHA-256。",
  ],
  match: ["SHA-256 совпадает", "SHA-256 matches", "SHA-256 一致"],
  mismatch: [
    "SHA-256 не совпадает, не устанавливайте этот файл",
    "SHA-256 mismatch. Do not flash this file.",
    "SHA-256 不一致。请勿刷入此文件。",
  ],
  failed: [
    "Не удалось проверить файл, сравните SHA-256 вручную",
    "Could not verify this file. Compare SHA-256 manually.",
    "无法验证文件，请手动比对 SHA-256。",
  ],
  busy: ["Проверяем…", "Checking…", "正在验证…"],
};

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function link(label, url, cls) {
  const node = el("a", label, cls);
  node.href = url;
  return node;
}

function verifier(hash, t) {
  const box = el("details");
  box.append(el("summary", t("verify")), el("code", hash));
  if (!globalThis.crypto?.subtle) return box;
  const input = el("input");
  input.type = "file";
  input.setAttribute("aria-label", t("verify"));
  const status = el("p");
  status.setAttribute("role", "status");
  input.onchange = async () => {
    const file = input.files[0];
    status.textContent = "";
    if (!file) return;
    input.disabled = true;
    status.textContent = t("busy");
    try {
      if (file.size > 128 * 1024 * 1024) throw new Error("size");
      const bytes = new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      );
      const actual = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      status.textContent = t(
        actual === hash.toLowerCase() ? "match" : "mismatch",
      );
    } catch {
      status.textContent = t("failed");
    } finally {
      input.disabled = false;
    }
  };
  box.append(el("p", t("local"), "muted"), input, status);
  return box;
}

export function install(root, lang, release) {
  const docs =
    "https://github.com/timofey-maykov/be7000-openwrt/blob/v" +
    release.version +
    "/docs/";
  const index = { ru: 0, en: 1, zh: 2 }[lang] ?? 0;
  const t = (key) => messages[key][index];
  const suffix = ["", "-en", "-zh"][index];
  const panel = el("div", "", "installer panel");
  const layout = el("div");
  const result = el("div");
  result.setAttribute("aria-live", "polite");
  const check = () => link(t("check"), docs + "qwrt-install.md");
  function choices(title, items, choose) {
    const group = el("fieldset");
    group.append(el("legend", title));
    const row = el("div", "", "pick");
    for (const [key, names] of Object.entries(items)) {
      const button = el("button", names[index]);
      button.type = "button";
      button.dataset.option = key;
      button.setAttribute("aria-pressed", "false");
      button.onclick = () => {
        for (const item of row.children)
          item.setAttribute("aria-pressed", String(item === button));
        choose(key);
      };
      row.append(button);
    }
    group.append(row);
    return group;
  }
  function show(fw, type) {
    const box = el("div", "", "recommendation");
    result.replaceChildren(box);
    if (type === "unknown" || (fw !== "beam" && type !== "stock")) {
      box.append(el("h2", t("stop")), el("p", t("nofile")), check());
      return;
    }
    const upgrade = fw === "beam";
    const url = upgrade ? release.bin : release.zip;
    const hash = upgrade ? release.sha256 : release.zipSha256;
    const guide =
      docs +
      "instruction/" +
      (upgrade ? "2-update" : "1-install") +
      suffix +
      ".txt";
    box.append(
      el("h2", t(upgrade ? "update" : "first") + " · " + release.version),
    );
    if (type !== "stock") {
      box.append(
        el("p", t("single"), "caution"),
        link(t("mtd"), docs + "mtd-backup.md"),
      );
    }
    const files = el("div");
    if (type === "test") {
      const label = el("label");
      const input = el("input");
      input.type = "checkbox";
      input.onchange = () => {
        files.hidden = !input.checked;
      };
      label.append(input, t("confirm"));
      files.hidden = true;
      box.append(el("p", t("test")), check(), label);
    }
    const actions = el("div", "", "actions");
    actions.append(
      link(
        t("download") + " " + (upgrade ? "sysupgrade.bin" : "ZIP"),
        url,
        "btn primary",
      ),
      link(t("guide"), guide, "btn"),
    );
    files.append(el("p", t(fw)), actions, el("code", url.split("/").pop()));
    if (upgrade) files.append(link("sha256sums.txt", release.sums));
    if (/^[a-f0-9]{64}$/i.test(hash)) files.append(verifier(hash, t));
    box.append(files);
  }
  function select(fw) {
    result.replaceChildren();
    layout.replaceChildren();
    if (fw === "unknown") return show(fw, "unknown");
    const options =
      fw === "beam"
        ? layouts
        : { stock: layouts.stock, unknown: layouts.unknown };
    layout.append(
      choices(t("layout"), options, (type) => show(fw, type)),
      el("p", t("hint"), "muted"),
      check(),
    );
  }
  panel.append(
    el("p", t("model"), "muted"),
    choices(t("question"), variants, select),
    layout,
    result,
  );
  root.replaceChildren(panel);
}
