import { siteRoot } from "./site-path.js";

export function attachPreview(root, themes, t, icon) {
  const buttons = [...root.querySelectorAll("[data-enlarge-skin]")];
  if (!buttons.length) return;
  const pane = document.createElement("dialog");
  pane.className = "skin-preview";
  pane.setAttribute("aria-labelledby", "skin-name");
  pane.innerHTML = `<div class="skin-bar">
    <strong id="skin-name" aria-live="polite"></strong>
    <button type="button" aria-label="${t("Предыдущая тема", "Previous theme", "上一主题")}">${icon("chevron-left")}</button>
    <button type="button" aria-label="${t("Следующая тема", "Next theme", "下一主题")}">${icon("chevron-right")}</button>
    <button type="button" autofocus aria-label="${t("Закрыть", "Close", "关闭")}">${icon("x")}</button></div>
    <div class="skin-canvas"><button type="button" aria-pressed="false" aria-label="${t("Масштаб", "Zoom", "缩放")}"><img alt=""></button></div>
    <div class="skin-bar"><a></a><button type="button" class="btn primary">${t("Выбрать тему", "Select theme", "选择主题")}</button></div>`;
  root.append(pane);
  const [prev, next, close, zoom, choose] = pane.querySelectorAll("button");
  const canvas = zoom.parentElement;
  const link = pane.querySelector("a");
  const img = pane.querySelector("img");
  let index = 0;
  function show(i) {
    index = (i + themes.length) % themes.length;
    const { name, id, src } = themes[index];
    pane.querySelector("strong").textContent = name;
    img.alt = name + " · LuCI";
    img.src = siteRoot + "assets/" + src;
    choose.hidden = buttons[index].closest(".theme-choice").querySelector("input").disabled;
    link.href = "#demo/" + id;
    link.textContent = t("Открыть демо", "Open demo", "打开演示");
    zoom.setAttribute("aria-pressed", "false");
    canvas.scrollTo(0, 0);
  }
  buttons.forEach(
    (button, i) =>
      (button.onclick = () => {
        show(i);
        pane.showModal();
      }),
  );
  prev.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  close.onclick = link.onclick = () => pane.close();
  pane.onclick = (e) => {
    if (e.target === pane && !pane.matches(":hover")) pane.close();
  };
  pane.onkeydown = (e) => {
    if (zoom.getAttribute("aria-pressed") === "true") return;
    if (e.key === "ArrowLeft") prev.click();
    if (e.key === "ArrowRight") next.click();
  };
  zoom.onclick = () => {
    const enlarged = zoom.getAttribute("aria-pressed") === "true";
    zoom.setAttribute("aria-pressed", String(!enlarged));
    canvas.scrollTo(0, 0);
  };
  choose.onclick = () => {
    pane.close();
    buttons[index].closest(".theme-choice").querySelector("input").click();
  };
}
