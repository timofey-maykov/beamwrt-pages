import { draw } from "./beam.js";

// Keep the two preferences independent. A compact desktop never hides drawer links.
export function attachRail(rail, {t, signal}) {
  const nav = rail.querySelector("nav") || rail;
  const desktop = matchMedia(nav === rail ? "(min-width:1120px)" : "(min-width:961px)");
  const key = "beam-site-fold-" + rail.id;
  let folded = false;
  try { folded = localStorage.getItem(key) === "1"; } catch {}

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "rail-toggle";
  toggle.setAttribute("aria-controls",rail.id);
  toggle.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="16" rx="3"/><path d="M9 4v16m7-11-3 3 3 3"/></svg>';
  rail.querySelector(".beam-signature,.desk-brand").after(toggle);
  function render() {
    const compact = desktop.matches && folded;
    rail.classList.toggle("rail-compact",compact);
    toggle.hidden = !desktop.matches;
    toggle.title = compact ? t("Развернуть меню","Expand menu","展开菜单") : t("Свернуть меню","Collapse menu","收起菜单");
    toggle.setAttribute("aria-label",toggle.title);
    toggle.setAttribute("aria-expanded",String(!compact));
  }
  function change(value) {
    folded = value;
    try { localStorage.setItem(key, value ? "1" : "0"); } catch {}
    render();
  }
  toggle.onclick = () => change(!folded);
  desktop.addEventListener("change",render,{signal});
  for (const item of rail.querySelectorAll("a,summary")) {
    item.title = item.textContent.trim();
    item.setAttribute("aria-label",item.title);
    if (item.matches("summary")) item.addEventListener("click",event=>{
      if (!rail.classList.contains("rail-compact")) return;
      event.preventDefault();
      change(false);
      item.parentElement.open = true;
    });
  }
  render();

  const wave = document.createElement("div");
  wave.className = "radio-wave";
  wave.setAttribute("aria-hidden","true");
  nav.append(wave);
  // Avoid allocating a canvas for guests, closed drawers or short viewports.
  const observer = new IntersectionObserver(entries=>{
    if (!entries.some(e=>e.intersectionRect.height>0)) return;
    observer.disconnect();
    const canvas = document.createElement("canvas");
    draw(canvas);
    wave.append(canvas);
  });
  observer.observe(wave);
  signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
}
