// All LuCI data in this frame is synthetic. Never contact a device.
"use strict";
const params = new URLSearchParams(location.search);
const lang = ["ru", "en", "zh"].includes(params.get("lang"))
  ? params.get("lang")
  : "ru";
document.documentElement.lang = lang;
const t = (ru, en, zh) => ({ ru, en, zh })[lang];
const _ = (s) =>
  ({
    Wireless: t("Беспроводная сеть", "Wireless", "无线网络"),
    Running: t("Работает", "Running", "运行中"),
    Stopped: t("Остановлен", "Stopped", "已停止"),
    "Not connected": t("Нет подключения", "Not connected", "未连接"),
  })[s] || s;
const key = "beam.demo." + profile.version;
let state = {
  ssid: ["Beam-2G", "Beam-5G"],
  on: [true, true],
  wan: true,
  hf: true,
  packages: [],
  logs: [],
};
try {
  Object.assign(state, JSON.parse(sessionStorage.getItem(key)));
} catch {}

const bands = ["2.4 GHz", "5 GHz"];
const devices = [
  "Kitchen",
  "Printer",
  "Phone",
  "Laptop",
  "Smart TV",
  "Tablet",
  "PC",
  "Speaker",
];
const now = Math.floor(Date.now() / 1000);
const clients = devices.map((name, i) => ({
  name,
  mac: "02:00:00:00:01:0" + i,
  ip: "192.0.2." + (10 + i),
  band: i < 3 ? 0 : 1,
  signal: -35 - i * 4,
  connected_time: 550 + i * 271,
  rx: { rate: 162000 + i * 18000 },
  tx: { rate: 288000 + i * 24000 },
}));
const wan = {
  isUp: () => state.wan,
  getI18n: () => "PPPoE",
  getUptime: () => 3450 + (now % 900),
  getProtocol: () => "pppoe",
  getL3Device: () => ({ getName: () => "pppoe-wan" }),
};
const network = {
  flushCache: async () => {},
  getWANNetworks: async () => [wan],
  getWAN6Networks: async () => [],
  getWifiNetworks: async () =>
    bands.map((_, i) => ({
      isUp: () => state.on[i],
      getMode: () => "ap",
      getSSID: () => state.ssid[i],
      getChannel: () => Number(state.options?.["chan" + i] || (i ? 36 : 6)),
      getFrequency: () => (i ? 5.18 : 2.437),
      getName: () => "phy" + i,
      getAssocList: async () =>
        clients.filter((c) => c.band === i && state.on[i]),
    })),
  getHostHints: async () => ({
    getHostnameByMACAddr: (m) => clients.find((c) => c.mac === m)?.name,
    getIPAddrByMACAddr: (m) => clients.find((c) => c.mac === m)?.ip,
  }),
};
function traffic() {
  const stamp = Math.floor(Date.now() / 1000);
  let rx = 0,
    tx = 0;
  return Array.from({ length: 302 }, (_, i) => {
    const x = stamp - 301 + i;
    rx +=
      125000 *
      (34 + 100 * Math.sin(x * 0.051) ** 6 + 32 * Math.sin(x * 0.14) ** 4);
    tx += 125000 * (6 + 19 * Math.cos(x * 0.074) ** 8);
    return [x, rx, 0, tx];
  });
}
const rpc = {
  declare:
    ({ object, method }) =>
    async () =>
      method === "getRealtimeStats"
        ? traffic()
        : object === "system"
          ? {
              memory: { total: 1024, available: 591 },
              uptime: state.boot
                ? Math.floor((Date.now() - state.boot) / 1000)
                : (now % 900) + 3600,
              load: [14200],
            }
          : object === "hybrid-failover"
            ? { engine_running: state.hf }
            : {},
};
const poll = {
  add(fn, sec) {
    fn();
    setInterval(
      () => {
        if (!document.hidden) fn();
      },
      Math.min(sec, 4) * 1000,
    );
  },
};
const baseclass = { extend: (x) => x };
function E(tag, attrs = {}, children = []) {
  if (Array.isArray(tag)) {
    const fragment = document.createDocumentFragment();
    fragment.append(...tag);
    return fragment;
  }
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (typeof v === "function") el.addEventListener(k, v);
    else if (v != null && v !== false) el.setAttribute(k, String(v));
  }
  for (const child of [children].flat(Infinity))
    if (child != null && child !== false) el.append(child);
  return el;
}
String.format = (_, sec) =>
  Math.floor(sec / 3600) +
  t(" ч ", " h ", " 小时 ") +
  Math.floor((sec % 3600) / 60) +
  t(" мин", " min", " 分钟");
String.prototype.format = function (...args) {
  return this.replace(/%(?:0?\d+)?(?:\.(\d+))?([sdf%])/g, (_,decimals,type) => {
    if(type==="%")return "%";
    const value=args.shift();
    return type==="f" ? Number(value).toFixed(Number(decimals||0)) : String(value);
  });
};
const labels = {};
for (const row of `Crash reports|Отчёты о падениях|崩溃报告
Switch/VLAN config|Коммутатор и VLAN|交换机与 VLAN
Auto|Авто|自动
Night|Ночной|夜间
Off|Выкл|关闭
Failover|Переключение на резерв|故障切换
Balance|Балансировка|负载均衡
Firewall|Межсетевой экран|防火墙
General Settings|Общие настройки|基本设置
Port Forwards|Проброс портов|端口转发
Traffic Rules|Правила трафика|通信规则
NAT Rules|Правила NAT|NAT 规则
IP Sets|Наборы IP|IP 集
Custom Rules|Свои правила|自定义规则
Software|Пакеты|软件包
Switch|Коммутатор|交换机
Wireless|Wi-Fi|无线
Interfaces|Интерфейсы|接口
Routing|Маршрутизация|路由
Diagnostics|Диагностика|诊断
Overview|Обзор|概览
System Log|Системный журнал|系统日志
Kernel Log|Журнал ядра|内核日志
Processes|Процессы|进程
Channel Analysis|Анализ каналов|信道分析
Realtime Graphs|Графики|实时图表
Load|Нагрузка|负载
Bandwidth|Трафик|流量
Connections|Соединения|连接
System|Система|系统
Administration|Администрирование|管理
Router Password|Пароль роутера|路由器密码
Password Policy|Политика паролей|密码策略
SSH Access|Доступ по SSH|SSH 访问
SSH-Keys|SSH-ключи|SSH 密钥
HTTP(S) Access|Доступ по HTTP(S)|HTTP(S) 访问
Repo Public Keys|Ключи репозитория|仓库公钥
Plugins|Плагины|插件
Startup|Автозагрузка|启动项
Scheduled Tasks|Расписание|计划任务
Mount Points|Точки монтирования|挂载点
LED Configuration|Индикаторы|LED 配置
Backup / Flash Firmware|Резервная копия и прошивка|备份与升级
Reboot|Перезагрузка|重启
Add-ons|Дополнения|扩展
Credits|Благодарности|致谢
Docker stacks|Docker: стеки|Docker 堆栈
Slots|Слоты|系统槽位
Storage|Накопитель|存储
Hardware offload|Аппаратная разгрузка|硬件加速
Firmware update|Обновление сборки|固件更新
Beam WRT store|Магазин пакетов Beam WRT|Beam WRT 软件商店`.split("\n")) {
  const [en, ru, zh] = row.split("|");
  labels[en] = labels[ru] = t(ru, en, zh);
}
const groups = {},
  routes = new Map();
for (const [name, title] of Object.entries({
  status: t("Статус", "Status", "状态"),
  system: t("Система", "System", "系统"),
  services: t("Службы", "Services", "服务"),
  network: t("Сеть", "Network", "网络"),
  vpn: "VPN",
  logout: t("Выйти", "Log out", "退出"),
}))
  groups[name] = { name, title, children: {}, satisfied: true };
const entries = Object.entries({
  ...profile.menu,
  "admin/status/clients": [t("Устройства", "Devices", "设备"), 2],
  "admin/services/hybrid-failover": ["Hybrid Failover", 10],
});
for (const [route, [label]] of entries.sort(
  (a, b) =>
    a[0].split("/").length - b[0].split("/").length || a[1][1] - b[1][1],
)) {
  const [, , page, tab] = route.split("/"),
    name = tab || page;
  if (
    ["routes", "iptables"].includes(page) &&
    route.startsWith("admin/status/") &&
    profile.menu[
      page === "routes" ? "admin/status/routesj" : "admin/status/nftables"
    ]
  )
    continue;
  const group = groups[route.split("/")[1]];
  const translated = profile.titles[route]?.[["ru","en","zh"].indexOf(lang)];
  const title = translated && translated !== label ? translated : labels[label] || label;
  const parent = tab ? group.children[page] : group;
  if (parent) {
    parent.children[name] = { name, title, children: {}, satisfied: true };
    routes.set(route, title);
  }
}
if (!Object.keys(groups.vpn.children).length) delete groups.vpn;
const ui = {
  menu: {
    getChildren: (n) => Object.values(n?.children || {}),
    load: async () => ({
      children: { admin: { name: "admin", title: "LuCI", children: groups } },
    }),
  },
};
const home = "admin/status/overview",
  requested =
    {
      "admin/system/software": "admin/system/package-manager",
      "admin/status/routes": "admin/status/routesj",
      "admin/status/iptables": "admin/status/nftables",
    }[params.get("page")] || params.get("page"),
  path =
    routes.has(requested) || requested === "admin/logout" ? requested : home;
const url = (...parts) => "?lang=" + lang + "&page=" + parts.join("/");
const L = {
  env: { dispatchpath: path.split("/"), requestpath: path.split("/") },
  url,
  resolveDefault: (v, d) => Promise.resolve(v).catch(() => d),
};
const field = (title, child) =>
  E("div", { class: "cbi-value" }, [
    E("label", { class: "cbi-value-title" }, title),
    E("div", { class: "cbi-value-field" }, child),
  ]);
const section = (title, children) =>
  E("section", { class: "cbi-section" }, [E("h3", {}, title), ...children]);
const check = (id, label, checked) =>
  E("label", {}, [E("input", { type: "checkbox", id, checked }), " " + label]);
const yes = t("Включено", "Enabled", "打开"),
  apply = t("Сохранить и применить", "Save & Apply", "保存并应用");
function persist(message) {
  state.logs.unshift(new Date().toLocaleTimeString(lang) + "  " + message);
  state.logs = state.logs.slice(0, 12);
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
  } catch {
    return alert(
      t(
        "Хранилище браузера недоступно",
        "Browser storage unavailable",
        "存储不可用",
      ),
    );
  }
  location.replace(url(path) + "&saved=1");
}
function action(label, fn) {
  return E(
    "button",
    { class: "cbi-button cbi-button-apply", type: "button", click: fn },
    label,
  );
}
function table(head, rows) {
  return E(
    "table",
    { class: "table" },
    [head, ...rows].map((r, i) =>
      E(
        "tr",
        { class: "tr" },
        r.map((c) => E(i ? "td" : "th", { class: i ? "td" : "th" }, c)),
      ),
    ),
  );
}
function renderPage(view) {
  const names = clients.filter((c) => state.on[c.band]);
  const info = section(t("Система", "System", "系统"), [
    field(t("Имя хоста","Hostname","主机名"), state.options.hostname || "BeamWRT"),
    field(t("Модель", "Model", "型号"), profile.name),
    field(t("Версия", "Version", "版本"), "Beam WRT " + profile.version),
    field("Linux", profile.kernel),
    field("WAN", state.wan ? "PPPoE · 192.0.2.1" : "-"),
    field("Wi-Fi", state.ssid.filter((s, i) => state.on[i]).join(" · ") || "-"),
  ]);
  const list = section(routes.get("admin/status/clients"), [
    table(
      [t("Узел","Host","主机"), "IP", "Wi-Fi", "RSSI"],
      names.map((c) => [c.name, c.ip, bands[c.band], c.signal + " dBm"]),
    ),
  ]);
  const title = routes.get(path);
  if (path !== home && !profile.views[path]?.[1]) view.append(E("h2", {}, title));
  if (params.has("saved"))
    view.append(
      E(
        "div",
        { class: "alert-message success" },
        t(
          "Изменения применены в демо",
          "Demo changes applied",
          "已应用演示设置",
        ),
      ),
    );
  const spec = profile.views[path];
  if (spec) {
    const output=E("div",{class:"firmware-view"});
    const task=import("../"+spec[0]);
    if (spec[1]) {
      view.append(output);
      Promise.all([task,import("../simulate.js?v="+profile.simulator)])
        .then(([module,sim])=>sim.mount(module,output))
        .catch(e=>{
          console.error(e);
          output.replaceChildren(action(t("Повторить загрузку","Retry","重试"),()=>location.reload()));
        });
      if(path===home)view.append(info,list);
      return;
    }
    task.then(({fields})=>{
      if(!fields.length)return;
      const search=E("input",{type:"search",placeholder:t("Поиск","Search","搜索")});
      const list=E("dl");
      for(const [id,text] of fields)list.append(E("div",{},[E("dt",{},t(...text)),E("dd",{},E("code",{},id))]));
      search.oninput=()=>{for(const row of list.children)row.hidden=!row.textContent.toLowerCase().includes(search.value.trim().toLowerCase())};
      const label=t("Параметры в прошивке","Firmware options","固件参数");
      search.setAttribute("aria-label",label);
      view.append(E("details",{class:"firmware-options"},[
        E("summary",{},label+" · "+fields.length),
        E("p",{},t("Поля из LuCI, часть видна только при определённых настройках","Fields from LuCI, some depend on your settings","部分 LuCI 参数仅在特定设置下显示")),search,list
      ]));
    });
  }
  if (renderExtra(view, names, title, info, list)) return;
  switch (path.split("/").pop()) {
    case "wireless": {
      const ssids = [];
      bands.forEach((band, i) => {
        const el = E("input", {
          class: "cbi-input-text",
          id: "ssid" + i,
          value: state.ssid[i],
          maxlength: 32,
          "aria-label": "SSID " + band,
        });
        ssids.push(el);
        view.append(
          section(band, [
            field("Wi-Fi", check("radio" + i, yes, state.on[i])),
            field("SSID", el),
            setting(channels[i]),
          ]),
        );
      });
      view.append(
        E(
          "div",
          { class: "cbi-page-actions" },
          action(apply, () => {
            for (const el of ssids) {
              el.setCustomValidity(
                el.value.trim() &&
                  new TextEncoder().encode(el.value.trim()).length <= 32
                  ? ""
                  : "SSID 1-32 bytes",
              );
              if (!el.reportValidity()) return;
            }
            if (!collect(channels)) return;
            state.ssid = ssids.map((el) => el.value.trim());
            state.on = bands.map(
              (_, i) => document.getElementById("radio" + i).checked,
            );
            persist("Wi-Fi · " + apply);
          }),
        ),
      );
      break;
    }
    case "clients":
      view.append(list);
      break;
    case "overview":
      view.append(info, list);
      break;
    default:
      view.append(info);
  }
}
function start(menu, overview, skin) {
  const wave = skin === "volna";
  document.body.className = "lang_" + lang;
  document.body.dataset.page = path.replaceAll("/", "-");
  const arr = !overview && !wave;
  if (path === "admin/logout") {
    const box = E(
      "form",
      {
        class: wave ? "v-auth" : arr ? "ar-auth" : "nb-login-card",
        submit: (e) => {
          e.preventDefault();
          location.href = url(home);
        },
      },
      [
        E("h1", { class: arr ? "ar-name" : "" }, arr ? "" : "Beam WRT"),
        E("p", {}, "OpenWrt · LuCI · "+t("Демо","Demo","演示")),
        E(
          "button",
          { class: wave ? "v-primary" : arr ? "ar-primary" : "nb-login-submit", type: "submit" },
          t("Войти в демо", "Enter demo", "进入演示"),
        ),
      ],
    );
    if (!arr && !wave)
      box.prepend(
        E("img", {
          class: "nb-login-logo",
          src: "./logo.svg",
          width: 56,
          height: 56,
          alt: "",
        }),
      );
    for (const [label, value] of [
      [t("Пользователь", "Username", "用户名"), "demo"],
      [t("Пароль", "Password", "密码"), "••••••••"],
    ]) {
      const field = E("input", {
        disabled: true,
        readonly: true,
        type: "text",
        value,
        autocomplete: "off",
      });
      box.lastChild.before(
        E("label", { class: arr || wave ? "" : "nb-login-field" }, [
          E("span", {}, label),
          arr ? E("span", { class: "ar-field" }, field) : field,
        ]),
      );
    }
    document.body.append(
      E("main", { class: wave ? "v-login" : arr ? "ar-login" : "nb-login" }, [
        E(
          "div",
          { class: wave ? "v-scenery" : arr ? "ar-auth-art" : "nb-login-glow" },
          wave ? [E("div", {class:"v-logo"},[E("img",{src:"./logo.svg",width:42,alt:""}),"Volna"]), E("div",{class:"v-sign"},[E("strong",{},profile.name),E("span",{},"Beam WRT "+profile.version)])] : arr
            ? [
                E("div", { class: "ar-corona" }, E("i")),
                E("div", { class: "ar-sirocco" }, [E("i"), E("i"), E("i")]),
              ]
            : [],
        ),
        box,
      ]),
    );
    return;
  }
  document.body.append(
    document.querySelector("#shell").content.cloneNode(true),
  );
  for (const [key,label] of [["Navigation",t("Навигация","Navigation","导航")],["Breadcrumb",t("Путь к странице","Breadcrumb","面包屑导航")]]) {
    document.querySelector('[aria-label="'+key+'"]')?.setAttribute("aria-label",label);
  }
  const view = document.querySelector("#view");
  document.querySelector(wave ? ".v-logo" : arr ? ".ar-emblem" : ".nb-brand").href = url(home);
  if (path === home) {
    const host = E(
      "section",
      wave ? { id:"v-home", hidden:true } : arr
        ? { id: "ar-home", hidden: true }
        : { id: "nb-overview", class: "nb-overview" },
    );
    Object.assign(host.dataset, {
      model: profile.name,
      device: profile.name,
      kernel: profile.kernel,
      firmware: "Beam WRT " + profile.version,
      wifiUrl: url("admin/network/wireless"),
      logUrl: url("admin/status/logs"),
      failoverUrl: url("admin/services/hybrid-failover"),
    });
    view.before(host);
    overview?.mount(host);
  }
  renderPage(view);
  menu.__init__();
}
