// These are entry points into the live catalog, not complete installation recipes.
export function collections(t) {
  return [
    [
      "usb",
      t("Принтер по USB", "USB printer", "USB 打印机"),
      "kmod-usb-printer p910nd luci-app-p910nd",
    ],
    [
      "hard-drive",
      t("Общий диск", "File sharing", "文件共享"),
      "kmod-usb-storage kmod-fs-ext4 samba4-server luci-app-samba4",
    ],
    [
      "boxes",
      t("Контейнеры", "Containers", "容器"),
      "docker dockerd luci-app-dockerman",
    ],
    [
      "activity",
      t("Диагностика сети", "Network tests", "网络测试"),
      "iperf3 tcpdump mtr-json",
    ],
    [
      "shield-check",
      t("Фильтрация DNS", "DNS filtering", "DNS 过滤"),
      "adguardhome adblock luci-app-adblock",
    ],
    [
      "network",
      "VPN",
      "openvpn-openssl luci-proto-wireguard tailscale kmod-amneziawg",
    ],
    [
      "cpu",
      t("Мониторинг", "Monitoring", "监控"),
      "netdata htop luci-app-statistics",
    ],
    ["wifi", t("Роуминг", "Roaming", "漫游"), "usteer luci-app-usteer roamd"],
    [
      "monitor",
      t("Темы LuCI", "LuCI themes", "LuCI 主题"),
      "luci-theme-arrakis luci-theme-nimbus luci-theme-material luci-theme-bootstrap",
    ],
  ].map(([icon, title, names]) => ({ icon, title, names: names.split(" ") }));
}
// On-demand LuCI packages may not have APK metadata yet.
const roamingApps = new Map([["luci-app-usteer", "usteer"], ["luci-app-dawn", "dawn"]]);
export function plan(packages, index, abi, base = new Set()) {
  const visited = new Set(),
    pending = [...packages],
    unknown = new Set(),
    conflicts = new Set();
  let installed = 0,
    download = 0,
    known = 0;
  for (const name of pending) {
    if (visited.has(name) || base.has(name)) continue;
    visited.add(name);
    const p = index.get(name),
      a = p?.ready && p.apk;
    if (roamingApps.has(name)) pending.push(roamingApps.get(name));
    if (!a || !Array.isArray(a.depends)) unknown.add(name);
    if (!a) continue;
    if (
      [a["file-size"], a["installed-size"]].every(
        (x) => Number.isSafeInteger(x) && x >= 0,
      )
    ) {
      installed += a["installed-size"];
      download += a["file-size"];
      known++;
    } else unknown.add(name);
    for (const dep of a.depends || []) {
      if (dep.startsWith("kernel=")) {
        if (!abi?.includes("~")) unknown.add(dep);
        else if (dep.slice(7) !== abi) conflicts.add(name + " → " + dep);
        continue;
      }
      if (dep.startsWith("!")) continue;
      const id = dep.split(/[=<>~]/)[0];
      if (dep === id) pending.push(id);
      else if (
        dep.startsWith(id + "=") &&
        index.get(id)?.apk?.version === dep.slice(id.length + 1)
      )
        pending.push(id);
      else unknown.add(dep);
    }
  }
  const present = (name) => visited.has(name) || base.has(name);
  for (const name of [...visited, ...base]) {
    const deps = index.get(name)?.apk?.depends || [];
    for (const dep of deps) {
      if (!dep.startsWith("!")) continue;
      // APK uses >=0 for an unconditional exclusion. Other bounds need
      // the actual version, so do not strip arbitrary comparisons.
      const other = dep.slice(1).replace(/>=0$/, "");
      if (present(other) && (visited.has(name) || visited.has(other)))
        conflicts.add(name + " !" + other);
    }
  }
  if (present("roamd")) {
    for (const other of roamingApps.values())
      if (present(other) && (visited.has("roamd") || visited.has(other)))
        conflicts.add("roamd !" + other);
  }
  return {
    installed,
    download,
    known,
    dependencies: [...visited].filter((n) => !packages.includes(n)),
    unknown: [...unknown],
    conflicts: [...conflicts],
  };
}
export function conflictText(conflicts, t) {
  return conflicts.map((pair) => {
    const match = /^roamd !(usteer|dawn)$/.exec(pair);
    if (!match) return pair;
    const service = match[1];
    return t(
      `Чтобы оставить ${service}, уберите roamd. Чтобы оставить roamd, уберите ${service} и luci-app-${service}`,
      `Choose one roaming service, roamd or ${service}. To keep roamd, remove ${service} and luci-app-${service} from the list.`,
      `roamd 和 ${service} 只能选择一个。若要保留 roamd，请从清单中移除 ${service} 和 luci-app-${service}。`,
    );
  }).join(" · ");
}
const max = 64;
export function validate(names, index) {
  if (
    !Array.isArray(names) ||
    names.length > max ||
    !names.every((x) => typeof x === "string" && index.has(x))
  )
    throw Error("packages");
  return [...new Set(names)];
}
export function parseFile(raw, device, index) {
  if (typeof raw !== "string" || raw.length > 32768) throw Error("file");
  const obj = JSON.parse(raw);
  if (
    obj?.schema !== "beam-packages-v1" ||
    obj.device !== device.id ||
    obj.version !== device.version ||
    !obj.packages?.length
  )
    throw Error("profile");
  return validate(obj.packages, index);
}
const memory = new Map();
export function planner(
  root,
  { device, t, lang, link, icon, signal },
  list,
  { size, esc, availability },
) {
  const index = new Map(list.map((p) => [p.name, p])),
    key = "beam-packages-" + device.id;
  const host = root.querySelector(".pack-plan"),
    count = host.querySelector("summary"),
    body = host.querySelector(".pack-body"),
    message = host.querySelector("output");
  let chosen = new Set(),
    local = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(saved))
      chosen = new Set(
        validate(
          saved.filter((x) => index.has(x)),
          index,
        ),
      );
  } catch {
    chosen = new Set(memory.get(key) || []);
    local = false;
  }
  const add = t("Добавить в список", "Add to list", "加入清单"),
    del = t("Убрать из списка", "Remove from list", "移出清单");
  const pkgLink = (name) =>
    index.has(name)
      ? '<a href="' + link("store/" + name) + '">' + esc(name) + "</a>"
      : "<code>" + esc(name) + "</code>";
  function sync() {
    for (const b of root.querySelectorAll("[data-select-pkg]")) {
      const name = b.dataset.selectPkg,
        has = chosen.has(name);
      b.setAttribute("aria-pressed", String(has));
      b.title = has ? del : add;
      b.setAttribute("aria-label", b.title + " " + name);
      b.textContent = b.classList.contains("pack-pick") && !b.closest(".packageRows")
        ? has
          ? "✓"
          : "+"
        : b.title;
    }
  }
  const report = (text) =>
    (message.textContent =
      text ||
      (!local
        ? t(
            "Список хранится до перезагрузки страницы",
            "List only kept until reload",
            "刷新页面后将清空清单",
          )
        : ""));
  function draw() {
    sync();
    report("");
    const names = [...chosen],
      info = plan(names, index, device.status?.kernel);
    count.textContent =
      t("Мой список", "My list", "我的清单") + " · " + names.length;
    host.querySelector("[data-export]").disabled = !names.length;
    if (!names.length) {
      body.textContent = t(
        "Нажмите + рядом с пакетом или загрузите свой список",
        "Use + beside a package or load a saved list.",
        "点击软件包旁的 + 或导入已保存的清单。",
      );
      return;
    }
    const block = (label, rows) =>
      rows.length
        ? "<details><summary>" +
          label +
          " · " +
          rows.length +
          '</summary><div class="tags">' +
          rows.map(pkgLink).join("") +
          "</div></details>"
        : "";
    body.innerHTML =
      '<div class="plan-selected">' +
      names
        .map(
          (n) =>
            "<div>" +
            pkgLink(n) +
            "<small>" +
            availability(index.get(n)) +
            '</small><button class="pack-pick" aria-label="' +
            del +
            " " +
            esc(n) +
            '" data-remove-pkg="' +
            esc(n) +
            '">×</button></div>',
        )
        .join("") +
      "</div>" +
      (info.conflicts.length
        ? "<p><strong>" +
          t(
            "Конфликт пакетов или ABI",
            "Package or ABI conflict",
            "软件包或 ABI 冲突",
          ) +
          "</strong> " +
          esc(conflictText(info.conflicts, t)) +
          "</p>"
        : "") +
      "<p>" +
      t("Учтено пакетов", "Packages counted", "已计入软件包") +
      " · " +
      info.known +
      "　" +
      t("Загрузка", "Download", "下载") +
      " · " +
      (info.known ? size(info.download, lang) : "-") +
      "　" +
      t("На диске", "On disk", "占用") +
      " · " +
      (info.known ? size(info.installed, lang) : "-") +
      "</p>" +
      block(t("Зависимости", "Dependencies", "依赖"), info.dependencies) +
      block(
        t("Нет полных данных", "Missing details", "数据不完整"),
        info.unknown,
      ) +
      "<small>" +
      t(
        "Общие зависимости считаем один раз, в JSON сохраняем только ваш выбор, перед установкой проверьте совместимость и свободное место в LuCI",
        "Estimates count known sizes and shared dependencies once. Check conflicts and free space in LuCI. JSON contains only your selections.",
        "仅统计已知大小，共用依赖只计一次。请在 LuCI 检查冲突与空间。JSON 仅包含手动选择的软件包。",
      ) +
      "</small>";
  }
  function save(next) {
    if (next.size > max) {
      host.open = true;
      report(
        t("Максимум 64 пакета", "Limit of 64 packages", "最多 64 个软件包"),
      );
      return;
    }
    chosen = next;
    memory.set(key, [...chosen]);
    try {
      localStorage.setItem(key, JSON.stringify([...chosen]));
    } catch {
      local = false;
    }
    draw();
  }
  const rail = root.querySelector(".pack-collections");
  if (rail) {
    for (const c of collections(t)) {
      const names = c.names.filter((n) => index.has(n));
      if (!names.length) continue;
      const card = document.createElement("details");
      card.innerHTML =
        "<summary>" +
        icon(c.icon) +
        "<span>" +
        c.title +
        "</span>" +
        icon("chevron-down") +
        "</summary>" +
        names
          .map(
            (n) =>
              "<div>" +
              pkgLink(n) +
              '<button class="pack-pick" data-select-pkg="' +
              esc(n) +
              '"></button></div>',
          )
          .join("");
      rail.append(card);
    }
  }
  host.querySelector("[data-export]").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              schema: "beam-packages-v1",
              device: device.id,
              version: device.version,
              packages: [...chosen],
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = "beam-" + device.id + "-" + device.version + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const file = host.querySelector("input");
  host.querySelector("[data-import]").onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    file.value = "";
    try {
      if (f.size > 32768) throw Error();
      const names = parseFile(await f.text(), device, index);
      if (signal?.aborted) return;
      save(new Set([...chosen, ...names]));
    } catch {
      report(
        t(
          "Выберите список для этой модели и версии, в нём может быть до 64 пакетов из текущего каталога",
          "Use a list for this device and release with up to 64 catalog packages.",
          "请导入当前型号与版本的清单，最多 64 个目录内软件包。",
        ),
      );
    }
  };
  root.querySelector(".shop").onclick = (e) => {
    const btn = e.target.closest("[data-select-pkg],[data-remove-pkg]");
    if (!btn) return;
    const n = btn.dataset.selectPkg || btn.dataset.removePkg;
    if (!index.has(n)) return;
    const next = new Set(chosen);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    save(next);
    if (btn.dataset.removePkg) count.focus();
  };
  draw();
  return sync;
}
export function panel(t) {
  return `<details class="pack-plan"><summary></summary><div class="pack-body"></div><div class="tags"><button data-export>${t("Скачать JSON", "Export JSON", "导出 JSON")}</button><button data-import>${t("Добавить из JSON", "Add from JSON", "从 JSON 添加")}</button><input type="file" accept=".json" hidden></div><output aria-live="polite"></output></details>`;
}
