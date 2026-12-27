import { themes as skins } from "./theme-list.js";
import { siteRoot } from "./site-path.js";
const themes=[...skins,{id:"vantage",name:"Vantage"}];
let expanded = false;
let page = "admin/status/overview";
export function render(root, { args, lang, t, icon, device, signal }) {
  if (
    args[1] === "admin" &&
    args.slice(1).every((s) => /^[a-z0-9_-]+$/i.test(s))
  )
    page = args.slice(1).join("/");
  const { id: theme, name } = themes.find((x) => x.id === args[0]) ?? themes[0];
  root.innerHTML = `<div class="livebar"><h1>LuCI · ${name}</h1><div class="flow">
 <span class="lab-link"><a class="btn primary" title="${t('Beam WRT 1.6.8 с LuCI и консолью · Linux 7.3.8 · 24 МБ','Beam WRT 1.6.8 with LuCI and console · Linux 7.3.8 · 24 MB','Beam WRT 1.6.8 · LuCI 和终端 · Linux 7.3.8 · 24 MB')}" href="https://lab.beamwrt.cc/?lang=${lang}&amp;theme=${theme}&amp;start=1" target="_blank" rel="noopener noreferrer">${icon("play")}${t("Запустить прошивку","Start router","启动路由器")} · 1.6.8 x86</a></span>
 <select aria-label="${t("Тема LuCI", "LuCI theme", "LuCI 主题")}" id="demo-skin">${themes.map((x) => `<option value="${x.id}" ${x.id === theme ? "selected" : ""}>${x.id==="volna"&&lang==="ru"?"Волна · Volna":x.name}</option>`).join("")}</select>
 <button class="btn" id="resetDemo">${icon("rotate-ccw")}${t("Сбросить", "Reset", "重置")}</button>
 <button class="btn" id="expandDemo">${icon("monitor")}${t("Развернуть", "Expand", "全屏")}</button></div></div>
 <p class="livenote">${t("Ниже показан интерфейс Beam WRT","Interface preview for Beam WRT","下方为 Beam WRT 界面预览")} ${device.version}. ${t("Кнопка запуска откроет отдельную виртуальную машину с 1.6.8 x86 в новой вкладке. Вход root без пароля.","Launch opens a separate 1.6.8 x86 virtual machine in a new tab. Log in as root without a password.","启动按钮会在新标签页中打开独立的 1.6.8 x86 虚拟机。使用 root 登录，无需密码。")}</p>
 <div class="demo-wait" role="status" hidden><span>${t("Демо загружается дольше обычного", "The demo is taking longer than usual", "演示加载时间较长")}</span> <button class="btn">${t("Повторить", "Retry", "重试")}</button></div>
 <iframe class="livepanel" title="LuCI · ${name}" src="${siteRoot}ui/${theme}/?lang=${lang}&amp;page=${encodeURIComponent(page)}"></iframe>`;
  if(theme==="vantage"){
    root.querySelector(".lab-link").remove();
    root.querySelector(".livenote").textContent=t("Vantage работает с любой темой LuCI. В демо показана вымышленная сеть.","Vantage works with any LuCI theme. The network shown is simulated.","Vantage 兼容所有 LuCI 主题，演示数据为模拟数据。");
  }
  root.querySelector("#demo-skin").onchange = (e) => {
    location.hash = "demo/" + e.target.value;
  };
  const frame = root.querySelector("iframe");
  const wait = root.querySelector(".demo-wait");
  const rendered = () =>
    frame.contentDocument?.querySelector(
      "#view > *, .demo-login, .ar-login, .nb-login, .v-login",
    );
  let timer;
  function watch() {
    clearTimeout(timer);
    wait.hidden = true;
    timer = setTimeout(() => {
      if (!frame.isConnected) return;
      wait.hidden = !!rendered();
    }, 4000);
  }
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  wait.querySelector("button").onclick = () => {
    watch();
    frame.src = frame.src;
  };
  watch();
  frame.addEventListener("load", () => {
    if (!frame.isConnected) return;
    if (!rendered()) {
      wait.hidden = false;
      return;
    }
    wait.hidden = true;
    clearTimeout(timer);
    document.dispatchEvent(new Event("beam-demo-ready"));
    const current = new URL(frame.contentWindow.location.href).searchParams.get(
      "page",
    );
    page = current?.startsWith("admin/") ? current : "admin/status/overview";
  });
  const expand = root.querySelector("#expandDemo");
  function setExpanded(open) {
    expanded = open;
    root.classList.toggle("wide-demo", open);
    expand.lastChild.textContent = open
      ? t("Свернуть", "Collapse", "退出全屏")
      : t("Развернуть", "Expand", "全屏");
    expand.setAttribute("aria-pressed", open);
  }
  expand.onclick = () => setExpanded(!expanded);
  setExpanded(expanded);
  root.querySelector("#resetDemo").onclick = () => {
    sessionStorage.removeItem("beam.demo." + device.version);
    sessionStorage.removeItem("beam.demo." + device.version + ".backup");
    watch();
    frame.src = siteRoot + "ui/" + theme + "/?lang=" + lang;
  };
}
