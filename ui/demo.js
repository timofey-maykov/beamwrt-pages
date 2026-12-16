import { siteRoot } from "./site-path.js";
let expanded = false;
let page = "admin/status/overview";
export function render(root, { args, lang, t, icon, device }) {
  if (
    args[1] === "admin" &&
    args.slice(1).every((s) => /^[a-z0-9_-]+$/i.test(s))
  )
    page = args.slice(1).join("/");
  const theme = args[0] === "nimbus" ? "nimbus" : "arrakis";
  const name = theme === "arrakis" ? "Arrakis" : "Nimbus";
  root.innerHTML = `<div class="livebar"><h1>LuCI · ${name}</h1><div class="flow">
 ${["Arrakis", "Nimbus"].map((n) => '<a class="btn ' + (n === name ? "primary" : "") + '" href="#demo/' + n.toLowerCase() + '">' + n + "</a>").join("")}
 <button class="btn" id="resetDemo">${icon("rotate-ccw")}${t("Сбросить", "Reset", "重置")}</button>
 <button class="btn" id="expandDemo">${icon("monitor")}${t("Развернуть", "Expand", "全屏")}</button></div></div>
 <p class="livenote">${t("Тема из Beam WRT " + device.version + ", это демо, настройки меняются только в этой вкладке", "Theme UI from Beam WRT " + device.version + ". Simulated network and settings, saved in this tab only.", "Beam WRT " + device.version + " 主题。模拟网络和设置仅保存在当前标签页。")}</p>
 <iframe class="livepanel" title="LuCI · ${name}" src="${siteRoot}ui/${theme}/?lang=${lang}&amp;page=${encodeURIComponent(page)}"></iframe>`;
  const frame = root.querySelector("iframe");
  frame.addEventListener("load", () => {
    if (!frame.isConnected) return;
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
    frame.src = siteRoot+"ui/" + theme + "/?lang=" + lang;
  };
}
