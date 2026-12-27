import { siteRoot } from "./site-path.js";
import { installs } from "./installs.js";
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
  {
    const register = () => navigator.serviceWorker.register(siteRoot+"sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(reg => {
        if (navigator.onLine) reg.active?.postMessage("warm-offline");
      })
      .catch(() => {});
    // Keep the initial offline cache fill out of the first demo navigation.
    if (/^#demo(?:\/|$)/.test(location.hash) && !navigator.serviceWorker.controller) {
      const timer = setTimeout(finish, 8000);
      function finish() {
        clearTimeout(timer);
        document.removeEventListener("beam-demo-ready", finish);
        register();
      }
      document.addEventListener("beam-demo-ready", finish);
    } else register();
  }
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installer = e;
    document.dispatchEvent(new Event("beam-install"));
  });
}
export function dashboard(shadow, { device, icon, t, names, lang }) {
  installs(shadow, { t, lang, icon });
  const el = document.createElement("section");
  el.className = "block launch";
  el.innerHTML = `<div class="launch-title"><h2>${t("Настройка сети", "Network setup", "网络设置")}</h2><a href="#community">${names.community} ↗</a></div>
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
  map.innerHTML = `<div class="launch-title"><h2>${t("Как устроена сеть", "Explore the network", "探索网络")}</h2><a href="#demo">${names.demo} ↗</a></div><div class="topology"><div class="nodes">${entries.map(([k, i]) => `<button type="button" aria-pressed="false">${icon(i)}${k}</button>`).join("")}</div><img src="${siteRoot}assets/${device.art}" alt="${device.name}"><div class="port" aria-live="polite"></div></div>`;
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
  const enable = t("Уведомлять о релизах", "Notify me", "订阅通知");
  const retry = t("Повторить", "Retry", "重试");
  const blocked = t(
    "Уведомления заблокированы, откройте настройки сайта возле адресной строки и разрешите уведомления для beamwrt.cc",
    "Allow notifications for beamwrt.cc in site settings next to the address bar.",
    "请在地址栏旁的网站设置中允许 beamwrt.cc 的通知。",
  );
  const wait = async (promise, ms = 12000) => {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error("timeout")), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  const stop = (text) => {
    btn.hidden = true;
    msg.textContent = text;
  };
  if (!["beamwrt.cc", "localhost", "127.0.0.1"].includes(location.hostname)) {
    stop(
      t(
        "Подписка доступна на основном сайте",
        "Enable notifications on the main site",
        "请在主站订阅",
      ),
    );
    const a = document.createElement("a");
    a.href = "https://beamwrt.cc/?lang=" + lang + "#releases";
    a.textContent = "beamwrt.cc ↗";
    box.append(a);
    return;
  }
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return stop(
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
        ? t(
            "Добавьте сайт на экран Домой через меню Поделиться, откройте его с новой иконки и включите уведомления",
            "Add this site to your Home Screen from Share, then open it from the new icon.",
            "请通过分享菜单添加到主屏幕，再从图标打开并启用通知。",
          )
        : t(
            "Браузер не поддерживает уведомления, используйте RSS выше",
            "Push is unavailable, use RSS above.",
            "此浏览器不支持推送，请使用上方 RSS。",
          ),
    );
  }
  let reg, sub;
  const sync = () => {
    btn.disabled = false;
    btn.textContent = !reg
      ? retry
      : sub
        ? t("Отключить уведомления", "Unsubscribe", "取消订阅")
        : enable;
  };
  async function prepare() {
    btn.disabled = true;
    btn.textContent = t("Подготовка…", "Preparing…", "准备中…");
    msg.textContent = t(
      "Проверяем подписку в браузере",
      "Checking your browser subscription",
      "正在检查订阅",
    );
    try {
      const registration = await wait(navigator.serviceWorker.ready);
      const existing=await wait(registration.pushManager.getSubscription());
      sub=existing && (await call("release-status",{sub:existing})).active ? existing : null;
      reg = registration;
      msg.textContent =
        Notification.permission === "denied"
          ? blocked
          : sub
            ? t("Уведомления включены", "Notifications enabled", "已启用通知")
            : "";
    } catch {
      msg.textContent = t(
        "Браузер не подготовил уведомления, проверьте соединение и повторите, если не поможет, обновите страницу",
        "Notifications are not ready. Check your connection and retry or reload.",
        "通知尚未就绪，请检查网络并重试或刷新。",
      );
    } finally {
      sync();
    }
  }
  btn.onclick = async () => {
    if (btn.disabled) return;
    if (!reg) {
      navigator.serviceWorker.register(siteRoot+"sw.js").catch(() => {});
      return prepare();
    }
    if (!sub && Notification.permission === "denied") {
      msg.textContent = blocked;
      return;
    }
    btn.disabled = true;
    try {
      if (sub) {
        btn.textContent = t("Отключаем…", "Unsubscribing…", "正在取消…");
        msg.textContent = "";
        const result=await call("remove", { sub });
        if (!result.keep) await wait(sub.unsubscribe());
        sub = null;
        msg.textContent = t(
          "Уведомления отключены",
          "Notifications disabled",
          "已关闭通知",
        );
      } else {
        if (Notification.permission !== "granted") {
          btn.textContent = t(
            "Ждём разрешения…",
            "Waiting for permission…",
            "等待授权…",
          );
          msg.textContent = t(
            "Разрешите уведомления в запросе браузера, он может быть свёрнут возле адресной строки",
            "Allow notifications in your browser prompt. Check the address bar if it is hidden.",
            "请在浏览器提示中允许通知，提示可能位于地址栏。",
          );
          const state = await wait(Notification.requestPermission(), 45000);
          if (state !== "granted") {
            msg.textContent =
              state === "denied"
                ? blocked
                : t(
                    "Разрешение не получено, подписка не оформлена",
                    "Permission not granted, no subscription created.",
                    "未获得权限，尚未订阅。",
                  );
            return;
          }
        }
        btn.textContent = t("Подключаем…", "Subscribing…", "正在订阅…");
        msg.textContent = t(
          "Регистрируем подписку в браузере и на сайте",
          "Registering with your browser and Beam WRT",
          "正在注册订阅",
        );
        const { key } = await call("key");
        if (!key) throw Error();
        const existing = await wait(reg.pushManager.getSubscription());
        const next = existing || await wait(
          reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          }),
          20000,
        );
        try {
          await call("subscribe", { sub: next, lang });
          sub = next;
          msg.textContent = t(
            "Готово, уведомление придёт при выходе следующего стабильного релиза",
            "Subscribed. You will be notified about the next stable release.",
            "订阅成功，下个稳定版发布时将收到通知。",
          );
        } catch (e) {
          if (!existing) await wait(next.unsubscribe());
          throw e;
        }
      }
    } catch (e) {
      msg.textContent =
        Notification.permission === "denied"
          ? blocked
          : e.message === "timeout"
            ? t(
                "Браузер не ответил вовремя, проверьте разрешение и повторите",
                "Browser timed out. Check permissions and retry.",
                "浏览器响应超时，请检查权限后重试。",
              )
            : t(
                "Не удалось обновить подписку, проверьте подключение и повторите",
                "Could not update subscription, check your connection and retry.",
                "无法更新订阅，请检查连接后重试。",
              );
    } finally {
      sync();
    }
  };
  await prepare();
  if (!reg)
    navigator.serviceWorker.ready
      .then(() => {
        if (box.isConnected && !reg && !btn.disabled) prepare();
      })
      .catch(() => {});
}
export async function render(root, { route, t, device, signal, lang, args, icon }) {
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
    fetch(siteRoot+"stability.json", { signal })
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
    box.textContent = t("Загружаю вопросы с GitHub…","Loading GitHub issues…","正在加载 GitHub 问题…");
    box.setAttribute("aria-busy","true");
    async function showIssues() {
      try {
        const r = await fetch(
          "https://api.github.com/repos/" +
            device.repo +
            "/issues?state=open&per_page=40",
          { signal: AbortSignal.any([signal,AbortSignal.timeout(6000)]) },
        );
        if (!r.ok) throw Error();
        const items = (await r.json()).filter((j) => !j.pull_request);
        if (signal.aborted) return;
        box.replaceChildren();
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
      } finally {
        box.removeAttribute("aria-busy");
      }
    }
    void showIssues();
    return;
  }
  return (await import("./community.js")).community(root, {
    icon, t, device,
    lang,
    args,
    signal,
  });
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
  const timeout = setTimeout(() => message(false), 10000);
  // A late installation can still succeed without reopening SOS.
  navigator.serviceWorker.ready
    .then(async () => {
      if (!box.isConnected) return;
      const css = document.querySelector('link[rel="stylesheet"][href*="ui/app.css"]');
      const entries = await Promise.all(
        [import.meta.url, css.href, siteRoot+"index.html"].map(url=>caches.match(url)),
      );
      message(entries.every(Boolean));
    })
    .catch(() => message(false))
    .finally(() => clearTimeout(timeout));
}
