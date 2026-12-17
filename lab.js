const $ = (s) => document.querySelector(s),
  params = new URLSearchParams(location.search);
const lang = ["ru", "en", "zh"].includes(params.get("lang"))
  ? params.get("lang")
  : "ru";
document.documentElement.lang = lang;
const t = (ru, en, zh) => ({ ru, en, zh })[lang];
const web = $("#web"),
  shell = $("#console"),
  frame = $("iframe"),
  display = $("#display"),
  status = $("#status"),
  intro = $("#intro"),
  start = $("#start");
$("h1").textContent = t(
  "Ваш виртуальный роутер",
  "Your virtual router",
  "您的虚拟路由器",
);
$("p").textContent = t(
  "Попробуйте LuCI и консоль в своей вкладке. Изменения исчезнут при закрытии страницы или через 10 минут бездействия. Загрузка около 24 МБ.",
  "Try LuCI and the console in this tab. Changes disappear on close or after 10 idle minutes. About 24 MB to download.",
  "在当前标签页中体验 LuCI 和终端。关闭标签页或闲置 10 分钟后更改将丢失。下载约 24 MB。",
);
start.textContent = t("Запустить роутер", "Start router", "启动路由器");
shell.textContent = t("Консоль", "Console", "终端");
$("#stop").textContent = t("Завершить", "Stop", "结束");
$("footer").textContent = t(
  "Вход в LuCI · root без пароля. Изолированный Beam WRT 1.6.8 x86, без физического Wi-Fi и интернета. Не вводите личные данные.",
  "LuCI login · root with a blank password. Isolated Beam WRT 1.6.8 x86 without physical Wi-Fi or internet. Do not enter private data.",
  "LuCI 登录 · root，无密码。独立 Beam WRT 1.6.8 x86，无实体 Wi-Fi 和互联网。请勿输入个人信息。",
);
let vm, term, last, started, timer, ready;
const touch = () => {
  if (ready && last && Date.now() - last >= 600000)
    return stop(t("Сессия завершена", "Session ended", "会话已结束"));
  last = Date.now();
};
document.addEventListener("visibilitychange", () => {
  if (vm && ready && Date.now() - last >= 600000)
    stop(t("Сессия завершена", "Session ended", "会话已结束"));
});
function show(luci) {
  display.hidden = luci;
  frame.hidden = !luci;
  shell.setAttribute("aria-pressed", !luci);
  web.setAttribute("aria-pressed", luci);
  if (!luci) term.focus();
}
function stop(msg = "") {
  clearInterval(timer);
  if (vm) navigator.serviceWorker.controller?.postMessage({ stop: true });
  vm?.terminate();
  vm = null;
  term?.dispose();
  term = null;
  frame.src = "about:blank";
  display.hidden = frame.hidden = $("nav").hidden = true;
  intro.hidden = false;
  start.disabled = false;
  web.disabled = true;
  status.textContent = msg;
}
$("#stop").onclick = () => stop();
web.onclick = () => show(true);
shell.onclick = () => show(false);
window.addEventListener("pagehide", () => stop());
frame.onload = () => {
  if (!vm || !ready) return;
  for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
    frame.contentDocument?.addEventListener(event, touch, {
      capture: true,
      passive: true,
    });
};
const error = () =>
  stop(
    t(
      "Ошибка запуска. Попробуйте в свежем Chrome",
      "Launch failed. Try an updated Chrome",
      "启动失败，请尝试新版 Chrome",
    ),
  );
async function launch() {
  start.disabled = true;
  try {
    const sw = navigator.serviceWorker;
    await sw.register("/sw.js");
    await sw.ready;
    if (!sw.controller)
      await new Promise((r) =>
        sw.addEventListener("controllerchange", r, { once: true }),
      );
    const id = crypto.randomUUID();
    sw.onmessage = (e) => {
      if (
        vm &&
        e.data.session === id &&
        e.source === sw.controller &&
        e.ports[0]
      )
        vm.postMessage(e.data, [e.ports[0], e.data.body]);
    };
    ready = false;
    started = Date.now();
    intro.hidden = true;
    $("nav").hidden = false;
    term = new Terminal({
      cols: 80,
      rows: 26,
      fontSize: 13,
      theme: { background: "#050910" },
    });
    term.open($("#term"));
    show(false);
    vm = new Worker("/vm.js", { type: "module" });
    term.onData((input) => {
      if (ready) {
        touch();
        vm?.postMessage({ input });
      }
    });
    vm.onerror = error;
    vm.onmessage = async ({ data }) => {
      if (data.error) {
        console.error(data.error);
        error();
        return;
      }
      if (data.serial) term.write(data.serial);
      if (data.ready) {
        const bind = new MessageChannel();
        sw.controller.postMessage({ init: id }, [bind.port2]);
        await new Promise((r) => (bind.port1.onmessage = r));
        last = Date.now();
        ready = true;
        web.disabled = false;
        frame.src = "/cgi-bin/luci/?vm=" + id;
        show(true);
      }
    };
    vm.postMessage({ start: true, theme: params.get("theme"), lang });
    const tick = () => {
      const now = Date.now(),
        elapsed = Math.floor((now - started) / 1000);
      if (!ready) {
        if (elapsed > 590) return error();
        status.textContent =
          t("Запуск", "Starting", "启动中") +
          " · " +
          elapsed +
          t(
            " с, обычно 1–4 минуты",
            " s, usually 1–4 min",
            " 秒，通常 1–4 分钟",
          );
        return;
      }
      const left = 600 - Math.floor((now - last) / 1000);
      if (left <= 0)
        return stop(t("Сессия завершена", "Session ended", "会话已结束"));
      status.textContent =
        t("До остановки", "Stops in", "倒计时") +
        " " +
        Math.floor(left / 60) +
        ":" +
        String(left % 60).padStart(2, "0");
    };
    tick();
    timer = setInterval(tick, 1000);
  } catch (e) {
    console.error(e);
    error();
  }
}
start.onclick = launch;
if (params.has("start")) launch();
