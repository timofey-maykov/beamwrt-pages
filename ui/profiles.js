import { bindMibib } from "./profiles-mibib.js";
import { parseMTD } from "./wizard.js";

const schema = "beam-profile-v1";
const maxBytes = 65536;
const key = "beam-profile-library-v1";
const numeric = [
  "uptime",
  "ramTotalKiB",
  "tcpOut",
  "tcpRetrans",
  "hwConns",
  "ramKiB",
  "freeKiB",
  "totalKiB",
  "packages",
  "updates",
  "aps",
];
const flags = ["crash", "bql", "ppe", "pppoe", "nat", "bridgeActive"];
const stable = /^\d{1,4}\.\d{1,4}\.\d{1,5}$/;
// Only print facts required for the snapshot. Do not collect hostnames, IPs,
// peer identifiers, package names, session data or contents of logs.
export const command = `(
echo 'BEAM_PROFILE_1'
printf 'board='; cat /tmp/sysinfo/board_name
sed -n 's/^VERSION=/version=/p;s/^KERNEL=/abi=/p' /etc/be7000-release
printf 'kernel='; uname -r
awk '{print "uptime=" int($1)}' /proc/uptime
awk '/^MemAvailable:/ {print "ramKiB=" $2}' /proc/meminfo
awk '/^MemTotal:/ {print "ramTotalKiB=" $2}' /proc/meminfo
awk '/^Tcp:/ {if($2=="RtoAlgorithm"){for(i=2;i<=NF;i++)col[$i]=i}else if(col["OutSegs"]&&col["RetransSegs"]){print "tcpOut=" $(col["OutSegs"]); print "tcpRetrans=" $(col["RetransSegs"])}}' /proc/net/snmp
for net in /sys/class/net/lan[0-9] /sys/class/net/wan /sys/class/net/wan[0-9] /sys/class/net/eth[0-9]; do
 [ -r "$net/carrier" ] || continue
 carrier=$(cat "$net/carrier") || continue
 speed=$(cat "$net/speed") || speed=0
 echo "link_$(basename "$net")=$carrier,$speed"
done
if hw=$(/usr/libexec/be7000-ppe status); then
 echo "$hw" | jsonfilter -e '@.nat' | sed 's/^/nat=/'
 echo "$hw" | jsonfilter -e '@.bridge_active' | sed 's/^/bridgeActive=/'
 if [ -r /proc/net/nf_conntrack ]; then echo "$hw" | jsonfilter -e '@.hw_conns' | sed 's/^/hwConns=/'; fi
fi
df -Pk /overlay | awk '$NF=="/overlay" {print "totalKiB=" $2;print "freeKiB=" $4;if($1~/^\\/dev\\/sd[a-z][0-9]+$/) print "overlay=disk";else if($1~/^(\\/dev\\/)?ubi[0-9]+[:_]/) print "overlay=ubi"}'
apk info | awk 'END {if(NR) print "packages=" NR}'
if upgrades=$(apk --no-network list --upgradable); then echo "$upgrades" | awk 'NF{n++} END {print "updates=" n+0}'; fi
if [ "$(ubus call network.interface.wan status | jsonfilter -e '@.proto')" = pppoe ]; then
case "$(ubus call network.interface.wan status | jsonfilter -e '@.up')" in true) echo pppoe=1;; false) echo pppoe=0;; esac
fi
if radios=$(iw dev); then echo "$radios" | awk '$1=="type" && $2=="AP"{n++} END {print "aps=" n+0}'; fi
if [ -s /etc/be7000-crash/last.log ]; then echo crash=1; else echo crash=0; fi
if [ -d /sys/module/qcom_ppe ]; then echo ppe=1; else echo ppe=0; fi
if [ -r /sys/module/qcom_ppe/parameters/tx_bql ]; then printf 'bql='; cat /sys/module/qcom_ppe/parameters/tx_bql; fi
cat /proc/mtd
echo END_BEAM_PROFILE
) 2>/dev/null`;

export function parseReport(text, model = "rc06") {
  if (
    typeof text !== "string" ||
    text.length > maxBytes ||
    !/^[a-z0-9-]{1,32}$/.test(model)
  )
    throw Error("size");
  let src;
  text = text.trim();
  if (
    text.startsWith("BEAM_PROFILE_1\n") ||
    text.startsWith("BEAM_PROFILE_1\r\n")
  ) {
    const lines = text.split(/\r?\n/);
    if (lines.pop() !== "END_BEAM_PROFILE") throw Error("partial");
    src = Object.create(null);
    const mtd = [];
    for (const line of lines.slice(1)) {
      if (/^(dev:|mtd\d+:)/.test(line)) {
        mtd.push(line);
        continue;
      }
      const m = /^([a-zA-Z0-9_]+)=(.*)$/.exec(line);
      if (!m) continue;
      if (Object.hasOwn(src, m[1])) throw Error("duplicate");
      src[m[1]] = m[2];
    }
    if (model !== "rc06" || src.board !== "xiaomi,be7000")
      throw Error("device");
    src.layout = parseMTD(mtd.join("\n"));
  } else {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw Error("format");
    if (raw.schema === schema && raw.device === model) src = raw;
    else if (
      !raw.schema &&
      model === "rc06" &&
      raw.board_name === "xiaomi,be7000"
    ) {
      // OpenWrt release.version is not necessarily a Beam build number.
      src = { kernel: raw.kernel };
    } else throw Error("device");
  }
  const data = { schema, device: model };
  if (validAbi(src.abi)) data.abi = src.abi;
  for (const id of Object.keys(src)) {
    if (
      /^link_(?:lan[0-9]|wan[0-9]?|eth[0-9])$/.test(id) &&
      typeof src[id] === "string" &&
      /^[01],(?:-1|[0-9]{1,6})$/.test(src[id])
    )
      data[id] = src[id];
  }
  if (
    typeof src.version === "string" &&
    /^v?\d{1,4}\.\d{1,4}\.\d{1,5}(?:-rc\d{1,3})?$/.test(src.version)
  )
    data.version = src.version.replace(/^v/, "");
  if (typeof src.kernel === "string" && stable.test(src.kernel))
    data.kernel = src.kernel;
  for (const field of numeric) {
    const x = src[field];
    if (
      (Number.isSafeInteger(x) && x >= 0 && x <= 999999999999) ||
      (typeof x === "string" && /^\d{1,12}$/.test(x))
    )
      data[field] = Number(x);
  }
  for (const field of flags) {
    if ([1, true, "1", "Y", "true"].includes(src[field])) data[field] = true;
    if ([0, false, "0", "N", "false"].includes(src[field])) data[field] = false;
  }
  if (["stock", "single", "trial"].includes(src.layout) && model === "rc06")
    data.layout = src.layout;
  if (["disk", "ubi"].includes(src.overlay)) data.overlay = src.overlay;
  if (
    data.freeKiB > data.totalKiB ||
    data.totalKiB === 0 ||
    Object.keys(data).length === 2
  )
    throw Error("format");
  return data;
}

export function compareVersions(v, latest) {
  if (!stable.test(v) || !stable.test(latest)) return "unknown";
  const a = v.split(".").map(Number),
    b = latest.split(".").map(Number);
  for (let i = 0; i < 3; i++)
    if (a[i] !== b[i]) return a[i] < b[i] ? "older" : "newer";
  return "same";
}
function validAbi(abi) {
  return (
    typeof abi === "string" &&
    /^\d{1,4}\.\d{1,4}\.\d{1,5}~[a-f0-9]{32}-r\d{1,4}$/.test(abi)
  );
}
export function compatibility(p, device) {
  const abi = device.status?.kernel;
  if (!validAbi(abi) || p.device !== device.id || !p.kernel) return "unknown";
  if (p.kernel !== abi.split("~")[0]) return "kernel";
  if (!validAbi(p.abi)) return "unknown";
  return p.abi === abi ? "match" : "mismatch";
}
export function findings(p, device) {
  const facts = [];
  if (compareVersions(p.version, device.version) === "older")
    facts.push("older");
  if (p.crash) facts.push("crash");
  if (p.aps === 0) facts.push("wifi");
  if (p.ramKiB < 65536) facts.push("memory");
  if (p.freeKiB < 4096 || p.freeKiB / p.totalKiB < 0.05) facts.push("space");
  if (p.uptime < 600) facts.push("boot");
  if (!p.layout && device.id === "rc06") facts.push("layout");
  return facts;
}
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function render(root, { device, t, lang }) {
  const find = (q) => root.querySelector(q);
  const name = t("Снимок", "Snapshot", "快照");
  const missing = t("Нет данных", "Unknown", "无数据");
  const labels = {
    version: t("Прошивка", "Firmware", "固件"),
    kernel: t("Ядро", "Kernel", "内核"),
    layout: t("Разметка по MTD", "MTD layout", "MTD 分区"),
    uptime: t("Время работы", "Uptime", "运行时间"),
    ramKiB: t("Доступно ОЗУ", "Available RAM", "可用内存"),
    overlay: t("Носитель /overlay", "Storage for /overlay", "/overlay 存储"),
    freeKiB: t("Свободно на /overlay", "Free on /overlay", "/overlay 剩余"),
    totalKiB: t("Объём /overlay", "Total /overlay", "/overlay 总容量"),
    packages: t("Пакеты", "Packages", "软件包"),
    updates: t(
      "Обновления по местному индексу",
      "Updates in local index",
      "本地索引中的更新",
    ),
    aps: t(
      "Интерфейсы Wi-Fi в режиме AP",
      "Wi-Fi AP interfaces",
      "Wi-Fi AP 接口",
    ),
    ppe: t("Модуль PPE загружен", "PPE module loaded", "PPE 模块已加载"),
    bql: "TX BQL",
    pppoe: "PPPoE · WAN",
    crash: t("Сохранён журнал сбоя", "Saved crash log", "已保存崩溃日志"),
  };
  Object.assign(labels, {
    ramTotalKiB: t("Всего ОЗУ", "Total RAM", "内存总量"),
    nat: t(
      "Аппаратный NAT в настройках",
      "Hardware NAT configured",
      "硬件 NAT 配置",
    ),
    bridgeActive: t(
      "Ускорение моста активно",
      "Bridge offload active",
      "桥接加速已启用",
    ),
    hwConns: t(
      "Потоки с HW_OFFLOAD",
      "Flows marked HW_OFFLOAD",
      "标有 HW_OFFLOAD 的连接",
    ),
    tcpOut: "TCP · OutSegs",
    tcpRetrans: "TCP · RetransSegs",
    abi: t("ABI ядра в образе", "Image kernel ABI", "固件内核 ABI"),
  });
  const abiText = {
    unknown: t(
      "Для сравнения ABI не хватает данных",
      "Not enough data to compare ABI",
      "没有足够的数据比较 ABI",
    ),
    kernel: t(
      "Ядро отличается от текущего фида, не устанавливайте его модули вручную",
      "Different kernel from the current feed, do not manually install its modules",
      "内核与当前软件源不同，请勿手动安装其内核模块",
    ),
    mismatch: t(
      "Версия ядра та же, но ABI другой, модули фида несовместимы",
      "Same kernel version, different ABI. Feed kernel modules are incompatible.",
      "内核版本相同，但 ABI 不同，内核模块不兼容",
    ),
    match: t(
      "ABI образа совпадает с фидом, зависимости проверит LuCI",
      "Image ABI matches the feed. LuCI checks dependencies.",
      "固件 ABI 与软件源一致，依赖由 LuCI 检查",
    ),
  };
  const notices = {
    older: [
      t(
        "Есть более новая версия, сначала проверьте совместимость",
        "Newer release available, check compatibility first",
        "有新版本，请先检查兼容性",
      ),
      "update",
    ],
    crash: [
      t(
        "Есть журнал сбоя, он мог остаться от прошлой загрузки",
        "Saved log found, possibly from a previous boot",
        "发现崩溃日志，可能来自之前的启动",
      ),
      "help/crash",
    ],
    wifi: [
      t(
        "Не видно интерфейсов точки доступа",
        "No AP interface listed",
        "未检测到 AP 接口",
      ),
      "help/wifi",
    ],
    memory: [
      t(
        "Доступно меньше 64 МиБ ОЗУ, сравните с более поздним снимком",
        "Under 64 MiB RAM available, compare with a later snapshot",
        "可用内存不足 64 MiB，请稍后再次比较",
      ),
      "help/space",
    ],
    space: [
      t(
        "На /overlay осталось меньше 5% или 4 МиБ",
        "Less than 5% or 4 MiB free on /overlay",
        "/overlay 剩余不足 5% 或 4 MiB",
      ),
      "help/usb",
    ],
    boot: [
      t(
        "Прошло меньше 10 минут с запуска",
        "Booted under 10 minutes ago",
        "启动不足 10 分钟",
      ),
      "help/boot",
    ],
    layout: [
      t(
        "Разметка не определена, проверьте перед прошивкой",
        "Unknown layout, verify before flashing",
        "分区未知，刷机前请确认",
      ),
      "devices/" + device.id,
    ],
  };
  const values = {
    stock: t("Два слота", "Dual slot", "双分区"),
    single: t("Один слот, 80 МиБ", "Single slot, 80 MiB", "单分区 80 MiB"),
    trial: "111 MiB",
    disk: t("Диск USB/SCSI", "USB/SCSI disk", "USB/SCSI 磁盘"),
    ubi: "UBI",
  };
  const fmt = (id, v) => {
    if (v === undefined) return "-";
    if (typeof v === "boolean")
      return v ? t("Да", "Yes", "是") : t("Нет", "No", "否");
    if (id.startsWith("link_")) {
      const [up, rate] = v.split(",");
      return up === "0"
        ? t("Нет линка", "No link", "未连接")
        : Number(rate) > 0
          ? rate + " Mbps"
          : t("Есть линк", "Link up", "已连接");
    }
    if (id.endsWith("KiB"))
      return (
        (v / 1024).toLocaleString(lang, { maximumFractionDigits: 1 }) + " MiB"
      );
    if (id === "uptime")
      return (
        Math.floor(v / 86400) +
        t(" д ", "d ", "天 ") +
        Math.floor((v % 86400) / 3600) +
        t(" ч ", "h ", "时 ") +
        Math.floor((v % 3600) / 60) +
        t(" мин", "m", "分")
      );
    return values[v] || v;
  };
  let list = [],
    active = 0,
    second = -1;
  try {
    const all = JSON.parse(localStorage.getItem(key + "-" + device.id) || "[]");
    for (const row of all.slice(0, 20)) {
      try {
        const p = parseReport(JSON.stringify(row.p), device.id);
        if (
          Number.isSafeInteger(row.at) &&
          row.at > 0 &&
          row.at <= 8640000000000000
        )
          list.push({
            p,
            at: row.at,
            unit:
              Number.isInteger(row.unit) && row.unit > 0 && row.unit <= 20
                ? row.unit
                : 1,
          });
      } catch {}
    }
  } catch {}
  const router = t("Роутер", "Router", "路由器");
  const title = (i) =>
    router +
    " " +
    list[i].unit +
    " · " +
    name +
    " " +
    (list.length - i) +
    " · " +
    new Date(list[i].at).toLocaleString(lang);
  root.innerHTML = `<div class="profiles router-tools"><h2>${t("Снимки и диагностика","Snapshots and diagnostics","快照与诊断")}</h2><p class="description">${t("Сравните состояние роутера до и после обновления или показатели разных устройств", "Compare routers or check one before and after an upgrade. These are offline snapshots, not a live connection.", "可比较多台设备或同一设备升级前后的状态，网页不会连接路由器。")}</p>
 <details class="panel"><summary>${t("Добавить снимок", "Add a snapshot", "添加快照")} · ${esc(device.name)}</summary>
 ${device.id === "rc06" ? `<p>${t("Выполните команду на роутере по SSH и вставьте весь вывод ниже, настройки не изменятся, по одной команде ubus call system board увидим только модель и ядро", "Run this read-only command over SSH on your router and paste all output below. Plain ubus call system board only provides the model and kernel.", "在路由器 SSH 中执行此只读命令并粘贴全部结果。单独的 ubus call system board 仅提供型号与内核。")}</p><details><summary>${t("Показать команду", "Show command", "显示命令")}</summary><pre>${esc(command)}</pre></details><button class="btn" data-copy>${t("Скопировать команду", "Copy command", "复制命令")}</button>` : ""}
 <label>${t("Метка в браузере", "Local device label", "本地设备标签")}<select data-unit>${Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}">${router} ${i + 1}</option>`).join("")}</select></label>
 <label>${t("Вывод команды или файл Beam JSON до 64 КиБ", "Output or Beam JSON file up to 64 KiB", "命令输出或 Beam JSON 文件，最大 64 KiB")}<textarea maxlength="65536" rows="4" spellcheck="false"></textarea></label>
 <input type="file" accept=".json,.txt" aria-label="Beam JSON">
 <p class="muted">${t("Браузер запомнит только название, показатели и время импорта, исходный текст никуда не отправится и не сохранится, не вставляйте настройки и пароли", "Only labels, metrics and import times are stored in this browser. Raw input is never sent or saved. Do not paste configs or passwords.", "仅在此浏览器中保存标签、指标和导入时间。不会上传或保存原文。请勿粘贴密码和配置。")}</p>
 <button class="btn primary" data-add>${t("Добавить", "Import", "导入")}</button></details>
 <div role="status"></div><div data-report></div></div>`;
  const note = (s) => (find(".router-tools > [role=status]").textContent = s);
  const save = () => {
    try {
      localStorage.setItem(key + "-" + device.id, JSON.stringify(list));
      note("");
    } catch {
      note(
        t(
          "Хранилище браузера недоступно, изменения не сохранены",
          "Browser storage unavailable, changes not saved",
          "浏览器存储不可用，未保存更改",
        ),
      );
    }
  };
  const error = t(
    "Проверьте модель, формат и размер отчёта",
    "Check report model, format and size",
    "请检查型号、格式与大小",
  );
  const files = find("input[type=file]"),
    field = find("textarea");
  files.onchange = () => {
    if (files.files.length) field.value = "";
  };
  field.oninput = () => (files.value = "");
  if (find("[data-copy]"))
    find("[data-copy]").onclick = async (e) => {
      const b = e.currentTarget;
      try {
        await navigator.clipboard.writeText(command);
        b.textContent = t("Скопировано", "Copied", "已复制");
      } catch {
        find("pre").parentElement.open = true;
        find("pre").scrollIntoView();
      }
    };
  find("[data-add]").onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      if (list.length >= 20) {
        note(
          t(
            "Уже 20 снимков, удалите ненужные",
            "20 snapshots saved. Delete one first",
            "已达 20 个快照，请先删除一个",
          ),
        );
        return;
      }
      const file = files.files[0];
      if (file?.size > maxBytes) throw Error();
      const p = parseReport(file ? await file.text() : field.value, device.id);
      list.unshift({
        p,
        at: Date.now(),
        unit: Number(find("[data-unit]").value),
      });
      active = 0;
      second = -1;
      save();
      draw();
      find("details").open = false;
    } catch {
      note(error);
    } finally {
      field.value = "";
      files.value = "";
      b.disabled = false;
    }
  };
  function draw() {
    const out = find("[data-report]");
    if (!list.length) {
      out.innerHTML = "";
      return;
    }
    const p = list[active].p,
      q = list[second]?.p;
    const pick = (id, label, idx) =>
      `<label>${label}<select id="${id}">${id === "against" ? '<option value="-1">-</option>' : ""}${list.map((_, i) => `<option value="${i}" ${idx === i ? "selected" : ""} ${id === "against" && i === active ? "disabled" : ""}>${title(i)}</option>`).join("")}</select></label>`;
    const issues = findings(p, device);
    const ports = Array.from(
      new Set(
        [...Object.keys(p), ...Object.keys(q || {})].filter((k) =>
          k.startsWith("link_"),
        ),
      ),
    ).sort();
    const metrics = {
      ...labels,
      ...Object.fromEntries(ports.map((k) => [k, k.slice(5)])),
    };
    out.innerHTML = `<div class="panel"><div class="pf-grid">${pick("current", t("Импортирован", "Imported", "导入时间"), active)}${pick("against", t("Сравнить с", "Compare with", "对比"), second)}</div>
 <h2>${esc(device.name)} · ${esc(device.model)}</h2>
 <a class="textlink" href="#releases">${t("Стабильная версия", "Stable release", "稳定版")} · ${esc(device.version)} ↗</a>
 <p>${abiText[compatibility(p, device)]}</p>
 ${issues.map((k) => `<a class="pf-note" href="#${notices[k][1]}">${notices[k][0]} ↗</a>`).join("")}
 <div class="pf-row pf-header"><span>${t("Показатели", "Metrics", "指标")}</span><b>${name} ${list.length - active}</b>${q ? `<b>${name} ${list.length - second}</b>` : ""}</div>
 ${Object.keys(metrics)
   .map(
     (id) =>
       `<div class="pf-row ${q && q[id] !== p[id] ? "changed" : ""}"><span>${metrics[id]}</span><b>${esc(fmt(id, p[id]))}</b>${q ? `<b>${esc(fmt(id, q[id]))}</b>` : ""}</div>`,
   )
   .join("")}
 <p class="muted">${t("Здесь видны только TCP-соединения самого роутера с момента запуска, трафик клиентов не учитывается, по одной метке HW_OFFLOAD нельзя понять, идёт ли трафик через PPE", "TCP counters cover local connections since boot, not forwarded traffic. HW_OFFLOAD flags do not prove PPE transmission.", "TCP 计数器只包含启动以来的本机连接，不含转发流量。HW_OFFLOAD 标记无法证明数据已通过 PPE。")}</p>
 <p class="muted">${missing} · ${t("Экспорт содержит только показатели выбранного снимка и код модели.", "Export contains only selected metrics and model code.", "仅导出所选快照的指标和型号代码。")}</p>
 <div class="acts"><button class="btn" data-export>${t("Скачать JSON", "Download JSON", "下载 JSON")}</button><a class="btn" href="#help">${t("Диагностика", "Troubleshoot", "诊断")}</a><button class="btn" data-remove>${t("Удалить снимок", "Delete snapshot", "删除快照")}</button></div></div>`;
    find("#current").onchange = (e) => {
      active = +e.target.value;
      if (second === active) second = -1;
      draw();
    };
    find("#against").onchange = (e) => {
      second = +e.target.value;
      draw();
    };
    find("[data-export]").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
      );
      a.download = "beam-profile.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    };
    find("[data-remove]").onclick = () => {
      if (
        confirm(
          t(
            "Удалить снимок из браузера?",
            "Remove this snapshot from the browser?",
            "从浏览器删除此快照？",
          ) +
            " " +
            title(active),
        )
      ) {
        list.splice(active, 1);
        active = 0;
        second = -1;
        save();
        draw();
      }
    };
  }
  draw();
  if (device.id === "rc06") bindMibib(find(".profiles"), t);
}
