// This file has no RPC transport. Controls operate on the tab's simulated network only.
const opts = (state.options ??= {});
const sets = (state.lists ??= {});
const tr = (ru, en, zh) => t(ru, en, zh);
const input = (title, value, type = "text") =>
  E("input", {
    class: "cbi-input-text",
    type,
    value,
    required: true,
    "aria-label": title,
    maxlength: 90,
  });
function setting([id, name, def]) {
  const value = opts[id] ?? (Array.isArray(def) ? def[0] : def);
  const control =
    typeof def === "boolean"
      ? E("input", { type: "checkbox", checked: value })
      : Array.isArray(def)
        ? E(
            "select",
            {},
            def.map((v) => E("option", { value:v, selected: v === value }, labels[v] || v)),
          )
        : input(name, value, typeof def === "number" ? "number" : "text");
  control.id = id;
  control.setAttribute("aria-label", name);
  if (typeof def === "number") {
    control.min = 0;
    control.max = 65535;
  }
  return field(name, control);
}
function collect(rows) {
  for (const [id] of rows) {
    const el = document.getElementById(id);
    if (!el.reportValidity()) return false;
    opts[id] = el.type === "checkbox" ? el.checked : el.value;
  }
  return true;
}
const channels = [
  ["chan0", tr("Канал", "Channel", "信道"), ["6", "1", "11"]],
  ["chan1", tr("Канал", "Channel", "信道"), ["36", "44", "48", "100", "149"]],
];
function renderExtra(view, names, title, info, list) {
  const route = path.slice(6);
  if (
    (route === "services/hybrid-failover" &&
      opts["appHybrid Failover"] === false) ||
    (route === "services/be7000-docker" && opts.appDocker === false)
  ) {
    view.append(
      E(
        "a",
        { class: "cbi-button", href: url("admin/services/be7000-addons") },
        t("Установить в Дополнениях", "Install from Add-ons", "前往扩展安装"),
      ),
    );
    return true;
  }
  const [group, part, tab] = route.split("/");
  if (["overview", "clients"].includes(part) || route === "network/wireless")
    return false;
  const add = (...nodes) => view.append(...nodes);
  const box = (name, ...nodes) => add(section(name, nodes));
  const save = () => persist(title + " · " + apply);
  const form = (rows, name = title, after = () => {}) =>
    box(
      name,
      ...rows.map(setting),
      E(
        "div",
        { class: "cbi-page-actions" },
        action(apply, () => {
          if (collect(rows)) {
            after();
            save();
          }
        }),
      ),
    );
  const del = tr("Удалить", "Remove", "删除"),
    plus = tr("Добавить", "Add", "添加"),
    edit = tr("Изменить", "Edit", "编辑");
  const launch = (label, fn) =>
    action(label, () => {
      if (
        confirm(
          tr(
            "Попробовать в демо? На вашем роутере ничего не изменится",
            "Apply to the demo only?",
            "仅在演示中执行？",
          ),
        )
      ) {
        if (fn() === false) return;
        persist(title + " · " + label);
      }
    });
  const jump = (target, label) =>
    E(
      "a",
      { class: "cbi-button", href: url("admin/" + target) },
      label || routes.get("admin/" + target),
    );
  const show = (name, head, rows) =>
    box(name, E("div", { class: "simscroll" }, table(head, rows)));
  const ip = "192.0.2.1";
  const address = opts.lan || ip;
  const rules = (id, head, initial, sample) => {
    const rows = (sets[id] ??= initial);
    const controls = sample.map((v, i) => input(head[i], v));
    let index = -1;
    const commit = action(plus, () => {
      if (!controls.every((c) => c.reportValidity() && c.value.trim())) return;
      const item = controls.map((c) => c.value.trim());
      if (index < 0) rows.push(item);
      else rows[index] = item;
      save();
    });
    if (rows.length)
      show(
        title,
        [...head, ""],
        rows.map((r, i) => [
          ...r,
          E("div", { class: "simactions" }, [
            action(edit, () => {
              index = i;
              controls.forEach((c, k) => (c.value = r[k]));
              commit.textContent = apply;
              controls[0].focus();
            }),
            action(del, () => {
              rows.splice(i, 1);
              save();
            }),
          ]),
        ]),
      );
    box(plus, ...controls.map((el, i) => field(head[i], el)), commit);
  };
  const name = tr("Имя", "Name", "名称"),
    port = tr("Порт", "Port", "端口"),
    target = tr("Назначение", "Destination", "目标"),
    mode = tr("Режим", "Mode", "模式");
  const record = tr("Запись", "Entry", "记录");
  const available = state.wan ? "PPPoE · 198.51.100.10" : "Offline";
  if (group === "status") {
    switch (part) {
      case "routesj":
      case "routes":
        show(
          "IPv4",
          [tr("Сеть", "Network", "网络"), tr("Шлюз", "Gateway", "网关"), tr("Устройство", "Device", "设备"), tr("Метрика", "Metric", "跃点数")],
          [
            [address + "/24", "-", "br-lan", "0"],
            ...(state.wan
              ? [["default", "198.51.100.1", "pppoe-wan", "10"]]
              : []),
            ...(sets.routes || []),
          ],
        );
        show(
          "ARP",
          ["IP", "MAC", tr("Узел", "Host", "主机")],
          names.map((c) => [c.ip, c.mac, c.name]),
        );
        add(jump("network/routes"));
        break;
      case "nftables":
      case "iptables":
        show(
          "inet fw4",
          [tr("Цепочка", "Chain", "链"), tr("Политика", "Policy", "策略"), tr("Пакеты", "Packets", "数据包")],
          ["input", "forward", "output"].map((k, i) => [
            k,
            opts[k] || ["ACCEPT", "REJECT", "ACCEPT"][i],
            String(4822 + i * 348),
          ]),
        );
        for (const id of ["rules", "forwards", "snats", "ipsets", "custom"])
          if (sets[id]?.length)
            show(
              id,
              sets[id][0].map((_, i) => record + " " + (i + 1)),
              sets[id],
            );
        add(jump("network/firewall"));
        break;
      case "logs": {
        const lines =
          tab === "dmesg"
            ? [
                "Linux " + profile.kernel,
                tr("EDMA готов", "EDMA ready", "EDMA 已就绪"),
                "ath11k · 2.4 GHz",
                "ath12k · 5 GHz",
                "br-lan UP",
              ]
            : [
                ...state.logs,
                "Beam WRT " + profile.version,
                tr("Система готова", "System ready", "系统已就绪"),
                available,
                ...names.map((c) => c.name + " DHCP " + c.ip),
              ];
        const search = input("Filter", ""),
          pre = E("pre", { class: "simlog" });
        search.placeholder = tr("Фильтр", "Filter", "筛选");
        search.oninput = () =>
          (pre.textContent = lines
            .filter((x) => x.toLowerCase().includes(search.value.toLowerCase()))
            .join("\n"));
        search.oninput();
        box(tab === "dmesg" ? "dmesg" : "logread", search, pre);
        break;
      }
      case "processes": {
        show(
          title,
          ["PID", name, "RAM", "CPU", ""],
          ["netifd", "dnsmasq", "uhttpd", "hostapd", "logd"].map((n, i) => [
            String(421 + i),
            n,
            2 + i + " MB",
            opts["stop" + n] ? "-" : i + ".2%",
            action(opts["stop" + n] ? tr("▶ Запустить", "▶ Start", "▶ 启动") : tr("Ⅱ Пауза", "Ⅱ Pause", "Ⅱ 暂停"), () => {
              opts["stop" + n] = !opts["stop" + n];
              save();
            }),
          ]),
        );
        break;
      }
      case "channel_analysis": {
        const chart = E("div", { class: "simchart" });
        const draw = (i) => {
          chart.replaceChildren(
            ...channels[i][2].map((channel) => {
              const occupancy = 10 + Math.round(Math.random() * 75);
              return field(
                channel,
                E("div", {}, [
                  E("progress", { max: 100, value: occupancy }),
                  " " + occupancy + "%",
                ]),
              );
            }),
          );
        };
        box(
          title,
          ...bands.map((b, i) => action(b, () => draw(i))),
          chart,
          jump("network/wireless"),
        );
        draw(0);
        break;
      }
      case "realtime": {
        const graph = E("canvas", {
            width: 980,
            height: 240,
            class: "simgraph",
          }),
          value = E("strong"),
          unit =
            { bandwidth: "Mbps", wireless: "dBm", connections: "TCP" }[tab] ||
            "%";
        const draw = () => {
          const ctx = graph.getContext("2d");
          ctx.clearRect(0, 0, 980, 240);
          const k = Date.now() / 1000;
          ctx.beginPath();
          let y;
          for (let i = 0; i <= 140; i++) {
            const x = k + i;
            y =
              tab === "wireless"
                ? 54 + Math.sin(x) * 3
                : tab === "connections"
                  ? names.length * 7 + Math.cos(x * 0.14) * 6
                  : tab === "bandwidth"
                    ? state.wan
                      ? 10 + 75 * Math.sin(x * 0.08) ** 4
                      : 0
                    : 14 + 10 * Math.cos(x * 0.31) ** 2;
            ctx.lineTo(i * 7, 229 - y * 2.4);
          }
          ctx.strokeStyle = document.querySelector("#ar-rail")
            ? "#eba552"
            : "#5487fa";
          ctx.lineWidth = 4;
          ctx.stroke();
          value.textContent =
            (tab === "wireless" ? "-" : "") + Math.round(y) + " " + unit;
        };
        box("60 s", value, graph);
        draw();
        setInterval(draw, 500);
        break;
      }
      case "wireguard":
        form(
          [
            ["wg", "WireGuard", false],
            ["wgport", port, 51820],
            ["wgip", "IP", "192.0.2.254/32"],
          ],
          "wg0",
        );
        break;
      default:
        return false;
    }
    return true;
  }
  switch (part) {
    case "network":
    case "hybrid-failover": {
      const wan = part === "network",
        prop = wan ? "wan" : "hf";
      if (wan)
        show(
          "LAN / WAN",
          [name, "IPv4", "MTU"],
          [
            ["br-lan", address, "1500"],
            ["WAN", available, opts.mtu || "1492"],
          ],
        );
      const fields = wan
        ? [
            ["lan", "LAN IPv4", ip],
            ["mtu", "MTU", 1492],
            ["v6", "IPv6", true],
          ]
        : [
            ["strategy", mode, ["Failover", "Balance"]],
            ["backup", tr("Резервный канал", "Backup", "备用线路"), ["USB", "Wi-Fi"]],
            ["interval", tr("Интервал проверки, с", "Health check · s", "检查间隔（秒）"), 15],
          ];
      box(
        title,
        field(
          wan ? "WAN" : "Hybrid Failover",
          check("enabled", yes, state[prop]),
        ),
        ...fields.map(setting),
        action(apply, () => {
          if (!collect(fields)) return;
          state[prop] = document.querySelector("#enabled").checked;
          save();
        }),
      );
      if (!wan)
        rules("routing", [tr("Домен", "Domain", "域名"), tr("Туннель", "Tunnel", "隧道")], [], ["example.org", "WG"]);
      break;
    }
    case "dhcp":
      form(
        [
          ["dhcp", "DHCP", true],
          ["first", tr("Начало", "Start", "开始"), 100],
          ["count", tr("Лимит", "Limit", "上限"), 150],
          ["ttl", tr("Срок аренды", "Lease", "租期"), "12h"],
        ],
        "LAN",
      );
      add(list);
      rules(
        "leases",
        [name, "MAC", "IPv4"],
        [],
        ["Laptop", clients[4].mac, clients[4].ip],
      );
      break;
    case "dns":
      form([
        ["dns", "DNS", "1.1.1.1"],
        ["dns2", "DNS 2", "9.9.9.9"],
        ["local", tr("Домен", "Domain", "域名"), "lan"],
        ["dnssec", "DNSSEC", false],
      ]);
      rules("hosts", [tr("Узел", "Host", "主机"), "IP"], [], ["nas.lan", "192.0.2.20"]);
      break;
    case "switch":
    case "switch-vlan":
      show(
        "Ethernet",
        [port, "Link", "VLAN"],
        ["WAN", "LAN1", "LAN2", "LAN3"].map((s, i) => [
          s,
          i === 3 ? "-" : "2.5 Gbps",
          i ? "1" : "2",
        ]),
      );
      rules(
        "vlan",
        ["VLAN ID", tr("С тегом", "Tagged", "带标签"), tr("Без тега", "Untagged", "无标签")],
        [["1", "CPU", "LAN1, LAN2"]],
        ["10", "LAN1", "LAN3"],
      );
      break;
    case "routes":
      rules(
        "routes",
        [target, tr("Шлюз", "Gateway", "网关"), tr("Устройство", "Device", "设备"), tr("Метрика", "Metric", "跃点数")],
        [],
        ["203.0.113.0/24", "198.51.100.1", "WAN", "20"],
      );
      break;
    case "offload":
      form([
        ["ppe", "PPE", true],
        ["bridge", tr("Мост PPE", "PPE bridge", "PPE 桥接"), true],
        ["bql", "BQL", true],
        ["aql", "AQL", true],
      ]);
      break;
    case "diagnostics": {
      const host = input(tr("Узел", "Host", "主机"), "example.org"),
        result = E("pre", { class: "simlog" });
      box(
        tr(
          "Демо работает без запросов к роутеру",
          "Simulation only, no network requests",
          "仅模拟，不发送网络请求",
        ),
        host,
        ...["Ping", "Traceroute", "Nslookup"].map((label, i) =>
          action(label, () => {
            if (host.reportValidity())
              result.textContent =
                label +
                " · " +
                host.value +
                "\n" +
                (state.wan
                  ? [
                      "4/4 · 18 ms",
                      address + " → 198.51.100.1 → 203.0.113.2",
                      (opts.dns || "1.1.1.1") + " → 203.0.113.2",
                    ][i]
                  : "WAN offline");
          }),
        ),
        result,
      );
      break;
    }
    case "firewall": {
      const defs = {
        forwards: [
          [name, "WAN", target, "LAN"],
          ["Web", "443", "192.0.2.20", "443"],
        ],
        rules: [
          [name, tr("Откуда", "From", "来源"), tr("Куда", "To", "目标"), tr("Действие", "Action", "操作")],
          ["Guest", "guest", "lan", "REJECT"],
        ],
        snats: [
          [name, tr("Источник", "Source", "来源"), target],
          ["LAN", "192.0.2.0/24", "WAN"],
        ],
        ipsets: [
          [name, "IP"],
          ["TV", "192.0.2.14"],
        ],
        custom: [
          [name, record],
          [tr("Демо", "Demo", "演示"), "LAN → WAN"],
        ],
      };
      if (defs[tab]) rules(tab, defs[tab][0], [], defs[tab][1]);
      else {
        form(
          ["input", "forward", "output"].map((k) => [
            k,
            k,
            k === "forward"
              ? ["REJECT", "ACCEPT", "DROP"]
              : ["ACCEPT", "REJECT", "DROP"],
          ]),
          "fw4",
        );
        rules(
          "zones",
          [name, tr("Сеть", "Network", "网络")],
          [
            ["LAN", "br-lan"],
            ["WAN", "pppoe-wan"],
          ],
          ["Guest", "guest"],
        );
      }
      break;
    }
    case "beam-store":
    case "package-manager": {
      const src = E("script", { src: "../packages.js" }),
        output = E("div"),
        search = input(tr("Пакет","Package","软件包"), ""),
        total = E("small");
      search.placeholder = tr("Найти пакет", "Search packages", "搜索软件包");
      let installed = false,
        offset = 0;
      const update = () => {
        const rows = catalogRows.filter(
          ([pkg, , ready]) =>
            (!installed || state.packages.includes(pkg)) &&
            (part === "beam-store" ||
              ready ||
              state.built?.includes(pkg) ||
              state.packages.includes(pkg)) &&
            pkg.includes(search.value.trim().toLowerCase()),
        );
        total.textContent = rows.length
          ? offset +
            1 +
            "-" +
            Math.min(rows.length, offset + 12) +
            " / " +
            rows.length
          : "0";
        output.replaceChildren(
          ...rows
            .slice(offset, offset + 12)
            .map(([pkg, version, ready, allowed, size, deps]) => {
              ready = ready || state.built?.includes(pkg);
              const has = state.packages.includes(pkg);
              const button = action(
                has
                  ? del
                  : ready
                    ? tr("Установить", "Install", "安装")
                    : allowed
                      ? tr("Собрать", "Build", "构建")
                      : tr("Только рецепт", "Recipe only", "仅配方"),
                () => {
                  if (has) {
                    state.packages = state.packages.filter((n) => n !== pkg);
                    persist("− " + pkg);
                    return;
                  }
                  if (!ready) {
                    button.disabled = true;
                    button.textContent = "…";
                    setTimeout(() => {
                      (state.built ??= []).push(pkg);
                      persist(pkg + " ✓");
                    }, 900);
                    return;
                  }
                  state.packages.push(pkg);
                  persist("+ " + pkg);
                },
              );
              button.disabled = !has && !allowed && !ready;
              return E("div", { class: "pkgrow" }, [
                E("div", {}, [
                  E("strong", {}, pkg),
                  E("small", {}, [
                    version || "",
                    size ? " · " + Math.ceil(size / 1024) + " KiB" : "",
                  ]),
                  deps?.length
                    ? E("details", {}, [
                        E(
                          "summary",
                          {},
                          tr("Зависимости", "Dependencies", "依赖"),
                        ),
                        deps.join(", "),
                      ])
                    : null,
                ]),
                button,
              ]);
            }),
        );
        prev.disabled = !offset;
        next.disabled = offset + 12 >= rows.length;
      };
      const prev = action("←", () => {
          offset -= 12;
          update();
        }),
        next = action("→", () => {
          offset += 12;
          update();
        });
      search.oninput = () => {
        offset = 0;
        update();
      };
      const toggle = action(tr("Установленные", "Installed", "已安装"), () => {
        installed = !installed;
        toggle.textContent = installed
          ? tr("Все", "All", "全部")
          : tr("Установленные", "Installed", "已安装");
        search.oninput();
      });
      const bar = E("div", { class: "simactions" }, [
        search,
        toggle,
        prev,
        total,
        next,
      ]);
      box(
        tr(
          "Демо · без установки на устройство",
          "Simulation · no device changes",
          "演示 · 不修改设备",
        ),
        bar,
        output,
      );
      src.onload = update;
      src.onerror = () => (output.textContent = "Catalog unavailable");
      document.head.append(src);
      break;
    }
    case "be7000-addons":
    case "plugins": {
      const enabled = tr("Включить", "Enable", "启用");
      const port = tr("Порт", "Port", "端口");
      const configs = {
        OpenVPN: [
          ["vpnProto", tr("Протокол", "Protocol", "协议"), ["UDP", "TCP"]],
          ["vpnPort", port, 1194],
        ],
        AmneziaWG: [
          ["awgPort", port, 51820],
          ["awgMtu", "MTU", 1420],
        ],
        roamd: [
          [
            "roamSignal",
            tr("Порог сигнала", "Signal threshold", "信号阈值"),
            ["-75 dBm", "-70 dBm", "-80 dBm"],
          ],
        ],
        "AdGuard Home": [
          [
            "aghFilter",
            tr("Фильтрация DNS", "DNS filtering", "DNS 过滤"),
            true,
          ],
          ["aghStats", tr("Статистика", "Statistics", "统计"), false],
        ],
        Netdata: [
          ["netPort", port, 19999],
          [
            "netInterval",
            tr("Интервал, с", "Interval, s", "间隔（秒）"),
            ["1", "5", "10"],
          ],
        ],
        Vantage: [
          [
            "vantageRefresh",
            tr("Обновление, с", "Refresh, s", "刷新（秒）"),
            ["5", "10", "30"],
          ],
        ],
      };
      const apps = [
        "Hybrid Failover",
        "Docker",
        "OpenVPN",
        "AmneziaWG",
        "roamd",
        "AdGuard Home",
        "Netdata",
        "Vantage",
      ];
      show(
        title,
        [name, ""],
        apps.map((n) => {
          const has =
            opts["app" + n] ?? (n === "Hybrid Failover" || n === "Docker");
          return [
            n,
            action(has ? del : tr("Установить", "Install", "安装"), () => {
              opts["app" + n] = !has;
              if (n === "Hybrid Failover") state.hf = !has;
              persist(n + (has ? " −" : " +"));
            }),
          ];
        }),
      );
      for (const [app, rows] of Object.entries(configs)) {
        if (opts["app" + app])
          form(
            [["enabled" + app.replaceAll(" ", ""), enabled, false], ...rows],
            app,
          );
      }
      for (const [app, page] of [
        ["Docker", "be7000-docker"],
        ["Hybrid Failover", "hybrid-failover"],
      ]) {
        if (opts["app" + app] !== false) add(jump("services/" + page, app));
      }
      break;
    }
    case "be7000-docker":
      form([
        ["docker", "Docker", true],
        ["dockerRoot", tr("Каталог данных", "Root", "数据目录"), "/mnt/usb/docker"],
      ]);
      rules(
        "stacks",
        [name, tr("Образ", "Image", "镜像"), port],
        [],
        ["Web", "nginx:alpine", "8080"],
      );
      break;
    case "nfc":
      form([
        ["nfc", "NFC", false],
        ["nfcBand", "Wi-Fi", state.ssid],
      ]);
      break;
    case "system":
      form([
        ["hostname", tr("Имя хоста", "Hostname", "主机名"), "BeamWRT"],
        [
          "zone",
          tr("Часовой пояс", "Time zone", "时区"),
          ["Europe/Moscow", "UTC", "Asia/Shanghai", "Asia/Almaty"],
        ],
        ["ntp", "NTP", true],
        ["timeserver", tr("Сервер NTP", "NTP server", "NTP 服务器"), "pool.ntp.org"],
      ]);
      add(info);
      break;
    case "admin":
      if (tab === "pwpolicy")
        form([
          ["length", "Min", 12],
          ["digits", "0-9", true],
          ["letters", "A-Z", true],
        ]);
      else if (tab === "dropbear")
        form([
          ["ssh", "SSH", true],
          ["sshport", port, 22],
          ["iface", tr("Интерфейс", "Interface", "接口"), ["LAN", "VPN"]],
        ]);
      else if (tab === "uhttpd")
        form([
          ["https", "HTTPS", true],
          ["httpport", "HTTP", 80],
          ["httpsport", "HTTPS", 443],
        ]);
      else if (tab === "sshkeys" || tab === "repokeys")
        rules(tab, [name, "ID"], [], [tr("Демо", "Demo", "演示"), "example-01"]);
      else
        box(
          title,
          E(
            "p",
            {},
            tr(
              "Попробуйте сменить пароль в демо, вводить настоящий пароль не нужно",
              "No credentials needed. Simulate a password change.",
              "无需真实密码，可模拟更改。",
            ),
          ),
          launch(tr("Сменить в демо", "Simulate change", "模拟更改"), () => {
            opts.passwordChange = true;
          }),
        );
      break;
    case "startup":
      show(
        title,
        [name, tr("Авто","Auto","自动"), ""],
        ["dnsmasq", "network", "firewall", "uhttpd", "cron", "dropbear"].map(
          (n) => [
            n,
            action(opts["svc" + n] === false ? "OFF" : "ON", () => {
              opts["svc" + n] = opts["svc" + n] === false;
              save();
            }),
            action(tr("Перезапустить", "Restart", "重启"), () =>
              persist(n + " ↻"),
            ),
          ],
        ),
      );
      break;
    case "crontab":
      rules("tasks", ["Cron", name], [], ["0 3 * * *", tr("Резервная копия","Backup","备份")]);
      break;
    case "mounts":
      show(
        title,
        [tr("Устройство", "Device", "设备"), tr("Точка монтирования", "Mount", "挂载点"), tr("Файловая система", "FS", "文件系统")],
        [
          ["ubi0", "/rom", "squashfs"],
          ["sda1", opts.extroot ? "/overlay" : "/mnt/usb", "ext4"],
        ],
      );
      rules(
        "mount",
        [tr("Устройство", "Device", "设备"), tr("Точка монтирования", "Mount", "挂载点"), tr("Файловая система", "FS", "文件系统")],
        [],
        ["sdb1", "/mnt/data", "ext4"],
      );
      break;
    case "leds":
      form([
        ["led", mode, ["Auto", "Night", "Off"]],
        ["ledFrom", tr("Начало", "Start", "开始"), "23:00"],
        ["ledTo", tr("Конец", "End", "结束"), "07:00"],
      ]);
      break;
    case "storage":
      box(
        "USB 3.0 · sda1",
        E("progress", { max: 32, value: 9 }),
        " 9 / 32 GiB",
        jump("system/mounts"),
      );
      form([
        ["extroot", "Extroot · sda1", false],
        ["automount", tr("Автомонтирование", "Auto mount", "自动挂载"), true],
      ]);
      break;
    case "slots":
      show(
        "A / B",
        [tr("Слот", "Slot", "槽位"), tr("Система", "System", "系统"), ""],
        [0, 1].map((i) => [
          String(i),
          i ? "Beam WRT " + profile.version : "Stock",
          (opts.slot ?? 1) === i
            ? "● " + tr("Активен", "Active", "当前")
            : launch(tr("Выбрать", "Select", "选择"), () => (opts.slot = i)),
        ]),
      );
      break;
    case "beam-profile": {
      box(profile.name, E("p", {}, "Beam WRT " + profile.version + " · Linux " + profile.kernel),
        E("p", {}, opts.beamLinked
          ? tr("Привязан к профилю", "Linked to profile", "已关联账户")
          : tr("Роутер не привязан", "Router not linked", "尚未关联路由器")),
        launch(opts.beamLinked
          ? tr("Отвязать", "Unlink", "解除关联")
          : tr("Привязать к профилю", "Link to profile", "关联账户"),
          () => { opts.beamLinked = !opts.beamLinked; }),
        E("p", {}, tr("В демо привязка и статистика сохраняются только в этом браузере, данные на сайт не отправляются",
          "Demo linking and statistics stay in this browser. No data is sent to the website.",
          "演示绑定和统计设置仅保存在本浏览器中，不会向网站发送数据。")));
      form([["beamStats", tr("Участвовать в статистике", "Share installation statistics", "参与安装统计"), false]],
        tr("Статистика установок", "Installation statistics", "安装统计"));
      box(tr("Быстрые ссылки", "Quick links", "快捷链接"),
        jump("services/beam-store"), jump("system/be7000-update"),
        E("a", {class:"cbi-button", href:"https://beamwrt.cc/#routers", target:"_blank", rel:"noopener noreferrer"},
          tr("Мои роутеры", "My routers", "我的路由器")));
      break;
    }
    case "crash":
      form(
        [
          ["send", tr("Отправлять отчёты", "Send reports", "发送报告"), false],
          ["full", tr("Полный лог", "Full log", "完整日志"), false],
        ],
        "Crashstash",
        () => {
          if (!opts.send) opts.full = false;
        },
      );
      box(
        tr("Демо", "Demo", "演示"),
        E(
          "p",
          {},
          tr(
            "Отчёты не отправляются",
            "No reports leave this browser",
            "不会发送任何报告",
          ),
        ),
        jump("status/logs/dmesg"),
      );
      break;
    case "credits": {
      const output = E("div", {role:"status"}, tr("Загрузка…", "Loading…", "加载中…"));
      view.append(output);
      import("../credits.js?v=" + profile.credits).then(({default: renderCredits}) => {
        output.removeAttribute("role");
        output.replaceChildren(renderCredits(profile.version));
      }).catch(() => {
        output.replaceChildren(
          tr("Не удалось загрузить благодарности", "Could not load credits", "无法加载致谢页面"),
          action(tr("Повторить", "Retry", "重试"), () => location.reload()),
        );
      });
      break;
    }
    case "be7000-update":
    case "flash": {
      const status = E(
        "p",
        {},
        "Beam WRT " + profile.version + " · Linux " + profile.kernel,
      );
      box(
        title,
        status,
        action(tr("Проверить версию", "Check version", "检查版本"), () => {
          status.textContent =
            tr("Стабильная версия", "Stable version", "稳定版本") +
            " · " +
            profile.version;
        }),
        jump("system/slots"),
      );
      box(
        tr(
          "Резервная копия в этой вкладке",
          "Backup in this tab",
          "标签页备份",
        ),
        action(tr("Создать", "Create", "创建"), () => {
          sessionStorage.setItem(key + ".backup", JSON.stringify(state));
          persist("Backup ✓");
        }),
        launch(tr("Восстановить", "Restore", "恢复"), () => {
          const copy = sessionStorage.getItem(key + ".backup");
          if (!copy) {
            alert(
              tr(
                "Сначала создайте копию",
                "Create a backup first",
                "请先创建备份",
              ),
            );
            return false;
          }
          for (const k of Object.keys(state)) delete state[k];
          Object.assign(state, JSON.parse(copy));
        }),
      );
      add(
        launch(
          tr("Имитировать обновление", "Simulate upgrade", "模拟更新"),
          () => {
            opts.slot = 1;
          },
        ),
      );
      break;
    }
    case "reboot":
      box(
        profile.name,
        launch(
          tr("Имитировать перезагрузку", "Simulate reboot", "模拟重启"),
          () => {
            state.boot = Date.now();
          },
        ),
      );
      break;
    default:
      throw Error("No demo for " + route);
  }
  return true;
}
