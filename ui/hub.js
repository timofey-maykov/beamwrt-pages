const api = "https://api.beamwrt.cc/site/";
// Only the site API is retried. Its writes replace the same record by ID.
const call = async (path, data, retry = true) => {
  const res = await fetch(api + path, {
    signal: AbortSignal.timeout(4000),
    ...(data
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  }).catch((err) => {
    if (!retry || !navigator.onLine) throw err;
    return null;
  });
  if (retry && (!res || res.status >= 500)) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return call(path, data, false);
  }
  if (!res.ok) throw Error("HTTP " + res.status);
  return res.json();
};
let installer;
export function start() {
  const badge = document.createElement("div");
  badge.className = "offline";
  badge.setAttribute("role", "status");
  const status = () => {
    badge.hidden = navigator.onLine;
    badge.textContent =
      document.documentElement.lang === "ru"
        ? "Нет сети, сохранённые инструкции есть в SOS, информация о версиях могла устареть"
        : document.documentElement.lang === "zh"
          ? "离线。SOS 指南可用，版本信息可能已过期。"
          : "Offline. SOS is available. Release details may be outdated.";
  };
  document.body.prepend(badge);
  status();
  addEventListener("online", status);
  addEventListener("offline", status);
  if (
    "serviceWorker" in navigator &&
    (location.hostname === "beamwrt.cc" ||
      ["localhost", "127.0.0.1"].includes(location.hostname))
  )
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installer = e;
    document.dispatchEvent(new Event("beam-install"));
  });
}
export function dashboard(shadow, { device, icon, t, names }) {
  const el = document.createElement("section");
  el.className = "block launch";
  el.innerHTML = `<div class="launch-title"><h2>${t("Моя сеть", "My network", "我的网络")}</h2><a href="#community">${names.community} ↗</a></div>
 <div class="launch-links">${[
   [
     "routers",
     "router",
     t("Сравнить снимки состояния", "Compare local snapshots", "比较本地快照"),
   ],
   [
     "build",
     "boxes",
     t(
       "Подобрать тему и пакеты",
       "Choose a theme and packages",
       "选择主题和软件包",
     ),
   ],
   [
     "learn",
     "book-open",
     t("Настроить сеть по шагам", "Follow a guided setup", "逐步设置网络"),
   ],
   [
     "sos",
     "rotate-ccw",
     t("Подготовиться к сбою", "Prepare for an outage", "为断网做好准备"),
   ],
 ]
   .map(
     ([key, i, desc]) =>
       `<a href="#${key}"><span class="ico">${icon(i)}</span><strong>${names[key]}</strong><small>${desc}</small></a>`,
   )
   .join("")}</div>`;
  shadow.querySelector(".features").after(el);
  const map = document.createElement("section");
  map.className = "block netlab";
  const entries = [
    ["WAN", "globe", t("Интернет", "Internet", "互联网"), "network/network"],
    [
      "LAN",
      "cable",
      t("Проводные устройства", "Wired clients", "有线设备"),
      "status/clients",
    ],
    [
      "Wi-Fi",
      "wifi",
      t("Сети и каналы", "Networks and channels", "网络与信道"),
      "network/wireless",
    ],
    [
      "USB",
      "usb",
      t("Диски и extroot", "Drives and extroot", "磁盘与 extroot"),
      "system/mounts",
    ],
  ];
  map.innerHTML = `<div class="launch-title"><h2>${t("Как устроена сеть", "Explore the network", "探索网络")}</h2><a href="#demo">${names.demo} ↗</a></div><div class="topology"><div class="nodes">${entries.map(([k, i]) => `<button type="button" aria-pressed="false">${icon(i)}${k}</button>`).join("")}</div><img src="./assets/${device.art}" alt="${device.name}"><div class="port" aria-live="polite"></div></div>`;
  const buttons = map.querySelectorAll("button");
  buttons.forEach(
    (btn, i) =>
      (btn.onclick = () => {
        buttons.forEach((b) =>
          b.setAttribute("aria-pressed", String(b === btn)),
        );
        const [k, , label, target] = entries[i];
        map.querySelector(".port").innerHTML =
          `<small>${device.name} · ${k}</small><strong>${label}</strong><a href="#demo/arrakis/admin/${target}">${t("Открыть в демо", "Open demo", "打开演示")} ↗</a>`;
        map
          .querySelector(".topology")
          .style.setProperty("--pin", 12.5 + 25 * i + "%");
      }),
  );
  buttons[2].click();
  shadow.querySelector(".metrics").before(map);
}
export async function notifications(root, { t, lang, device }) {
  const holder = root.querySelector(".subscribe");
  if (!holder || device.id !== "rc06") return;
  const box = document.createElement("div");
  box.className = "push-box";
  box.innerHTML = `<p>${t("Для уведомлений о новых стабильных версиях сохраняем адрес подписки, ключи доставки и язык браузера, отписаться можно здесь же", "Release alerts store the push endpoint, delivery keys and language. Unsubscribe here.", "版本通知会保存浏览器推送地址、推送密钥及语言，可在此取消。")}</p><button class="btn" disabled></button><small role="status"></small>`;
  holder.append(box);
  const btn = box.querySelector("button"),
    msg = box.querySelector("small");
  const fail = () => {
    msg.textContent = t(
      "Не удалось обновить подписку, проверьте интернет и разрешения браузера",
      "Check network and browser permissions.",
      "请检查网络和浏览器权限。",
    );
  };
  btn.textContent = t("Уведомления", "Notifications", "通知");
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    btn.hidden = true;
    msg.textContent = t(
      "В этом браузере используйте RSS.",
      "Use RSS in this browser.",
      "请在此浏览器中使用 RSS。",
    );
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    function sync() {
      btn.textContent = sub
        ? t("Отключить уведомления", "Unsubscribe", "取消订阅")
        : t("Уведомлять о релизах", "Notify me", "订阅通知");
      btn.disabled = false;
    }
    sync();
    btn.onclick = async () => {
      btn.disabled = true;
      msg.textContent = "";
      try {
        if (sub) {
          await call("remove", { sub });
          await sub.unsubscribe();
          sub = null;
        } else {
          if ((await Notification.requestPermission()) !== "granted")
            throw Error();
          const { key } = await call("key");
          if (!key) throw Error();
          const next = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          });
          try {
            await call("subscribe", { sub: next, lang });
            sub = next;
          } catch (e) {
            await next.unsubscribe();
            throw e;
          }
        }
      } catch {
        fail();
      } finally {
        sync();
      }
    };
  } catch {
    fail();
  }
}
export async function render(root, { route, t, device, signal, lang }) {
  const repo = "https://github.com/" + device.repo;
  if (route === "stability") {
    root.innerHTML = `<p class="description">${t("Здесь собраны вопросы по вашей модели, не все ошибки подтверждены на текущей версии", "Open reports for this model. They may concern earlier versions.", "本机型的公开问题可能涉及旧版本。")}</p><div class="issues"></div>
 <h2>${t("Отчёты о падениях", "Crash reports", "崩溃报告")}</h2><div id="trend"></div>
 <div class="acts"><a class="btn" href="#help/crash">${t("Проверить роутер", "Check router", "检查设备")}</a><a class="btn" href="#docs/crash-reports">${t("Какие данные отправляются", "Data sent", "发送的数据")}</a><a class="btn" href="${repo}/issues">GitHub ↗</a></div>`;
    const trend = root.querySelector("#trend");
    trend.textContent = t(
      "Публичная сводка пока недоступна.",
      "No public summary available.",
      "暂时没有公开汇总。",
    );
    fetch("./stability.json", { signal })
      .then((r) => r.json())
      .then((data) => {
        if (signal.aborted || device.id !== data.device) return;
        trend.textContent =
          t("По сводкам на ", "Summaries as of ", "汇总日期 ") +
          data.date +
          " · " +
          t(
            "Показываем группы от пяти устройств, по числу отчётов нельзя понять, как часто происходят сбои",
            "Only groups of five or more devices. Counts do not measure crash rates.",
            "仅显示至少五台设备的分组。报告数不代表故障率。",
          );
        if (!data.groups.length)
          trend.append(
            " " +
              t(
                "Пока недостаточно данных.",
                "Not enough data yet.",
                "数据尚不足。",
              ),
          );
        data.groups.forEach((g) => {
          const p = document.createElement("p");
          p.textContent = g.tag + " · " + g.count;
          trend.append(p);
        });
      })
      .catch(() => {});
    const box = root.querySelector(".issues");
    try {
      const r = await fetch(
        "https://api.github.com/repos/" +
          device.repo +
          "/issues?state=open&per_page=40",
        { signal },
      );
      if (!r.ok) throw Error();
      const items = (await r.json()).filter((j) => !j.pull_request);
      for (const j of items) {
        const a = document.createElement("a");
        a.className = "rowlink";
        a.href = repo + "/issues/" + Number(j.number);
        a.textContent = "#" + j.number + " · " + j.title + " ↗";
        box.append(a);
      }
      if (!items.length)
        box.textContent = t(
          "Нет открытых вопросов в выборке",
          "No open reports in this sample",
          "当前没有公开问题",
        );
    } catch {
      box.textContent = t(
        "Откройте список на GitHub",
        "View issues on GitHub",
        "请在 GitHub 查看问题",
      );
    }
    return;
  }
  const topics = {
    devices: t("Новые модели", "More devices", "更多设备"),
    builder: t("Своя сборка", "Custom firmware", "自定义固件"),
    monitor: t("Мониторинг", "Monitoring", "监控"),
    mesh: "Mesh Wi-Fi",
    vpn: "VPN",
    mobile: t("Мобильный интерфейс", "Mobile UI", "移动界面"),
  };
  root.innerHTML = `<p class="description">${t("Что сделать дальше? С одного браузера можно проголосовать один раз, выбор можно поменять, для подсчёта отправляем выбранную тему и случайный номер браузера", "What should we work on next? One changeable vote per browser. We send a random browser ID and your choice.", "希望优先开发什么？每个浏览器可投一票，可更改。发送随机浏览器标识及选项。")}</p>
 <div class="poll">${Object.entries(topics)
   .map(
     ([key, v]) =>
       `<button type="button" data-topic="${key}" aria-pressed="false"><span>${v}</span><b>…</b></button>`,
   )
   .join("")}</div><p role="status"></p>
 <div class="acts"><a class="btn" href="${repo}/discussions/categories/ideas">${t("Предложить идею", "Suggest an idea", "提交建议")} ↗</a><a class="btn" href="${repo}/issues/new">${t("Предложить устройство", "Request a device", "申请适配")} ↗</a><a class="btn" href="#releases">${t("История версий", "Release history", "版本历史")}</a><a class="btn" href="#support">${t("Поддержать", "Donate", "支持")}</a></div>`;
  const btns = root.querySelectorAll("[data-topic]"),
    note = root.querySelector("[role=status]");
  async function refresh(k) {
    btns.forEach((b) => (b.disabled = true));
    try {
      if (k) {
        let id = localStorage.getItem("beam-voter") || crypto.randomUUID();
        localStorage.setItem("beam-voter", id);
        await call("vote", { id, topic: k });
        localStorage.setItem("beam-vote", k);
      }
      const rows = await call("votes");
      btns.forEach((b) => {
        const key = b.dataset.topic;
        b.setAttribute(
          "aria-pressed",
          String(localStorage.getItem("beam-vote") === key),
        );
        b.querySelector("b").textContent =
          rows.find((v) => v.topic === key)?.n || 0;
      });
      note.textContent = k ? t("Голос учтён", "Vote saved", "已保存") : "";
    } catch {
      note.textContent = t(
        "Не удалось получить результаты, попробуйте позже",
        "Results unavailable, try later",
        "请稍后重试",
      );
    } finally {
      btns.forEach((b) => (b.disabled = false));
    }
  }
  btns.forEach((b) => (b.onclick = () => refresh(b.dataset.topic)));
  await refresh();
}
export function offlineInfo(root, t) {
  const box = document.createElement("div");
  box.className = "install-beam";
  box.innerHTML = `<span role="status">${t("Проверяю доступ без сети…", "Checking offline access…", "正在检查离线访问…")}</span><button class="btn" hidden>${t("Установить приложение", "Install app", "安装应用")}</button><details><summary>${t("Как сохранить на телефон", "Save to phone", "添加到手机")}</summary>${t("В Safari выберите Поделиться → На экран Домой, в Chrome откройте меню → Установить приложение, перед отключением интернета дождитесь загрузки SOS", "In Safari choose Share → Add to Home Screen. In Chrome choose Install app. Wait for offline SOS before disconnecting.", "在 Safari 中选择分享 → 添加到主屏幕。在 Chrome 中选择安装应用。请等待 SOS 离线就绪。")}</details>`;
  root.prepend(box);
  const b = box.querySelector("button");
  const ready = () => (b.hidden = !installer);
  ready();
  if (!installer)
    document.addEventListener("beam-install", ready, { once: true });
  b.onclick = async () => {
    await installer.prompt();
    installer = null;
    ready();
  };
  const message = (ok) =>
    (box.querySelector("span").textContent = ok
      ? t(
          "SOS сохранён для работы без сети на этом устройстве",
          "SOS saved for offline use",
          "SOS 已离线保存",
        )
      : t(
          "Не удалось проверить, откроется ли инструкция без интернета, сохраните её в PDF",
          "Offline access unconfirmed. Save a PDF.",
          "离线访问未确认，请保存为 PDF。",
        ));
  if (!navigator.serviceWorker) return message(false);
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(resolve, 10000)),
  ])
    .then(async (r) =>
      message(
        Boolean(
          r &&
          (await caches.match("./ui/academy.js")) &&
          (await caches.match("./index.html")),
        ),
      ),
    )
    .catch(() => message(false));
}
