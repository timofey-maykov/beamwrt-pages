const $ = (s) => document.querySelector(s);
const lang = document.documentElement.lang;
const menu = $("#menu"),
  language = $(".tools details");
function toggle(open) {
  menu.setAttribute("aria-expanded", String(open));
  $("#nav").classList.toggle("open", open);
}
menu.onclick = () => {
  language.open = false;
  toggle(menu.getAttribute("aria-expanded") !== "true");
};
document.addEventListener("click", (e) => {
  if (!language.contains(e.target)) language.open = false;
  if (!menu.contains(e.target)) toggle(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (language.open) language.querySelector("summary").focus();
    if ($("#nav").classList.contains("open")) menu.focus();
    language.open = false;
    toggle(false);
  }
});
const wizard = $("#install");
if (wizard) {
  const { install } = await import("./" + wizard.dataset.module);
  install(wizard, lang, JSON.parse(wizard.dataset.release));
}
if ($(".docs")) import("./docs.js");
if ($("#results")) import("./store.js");
if ($("canvas")) import("./wave.js");
for (const gallery of document.querySelectorAll(".gallery")) {
  const shot = gallery.querySelector("a"),
    demo = gallery.querySelector("video");
  for (const btn of gallery.querySelectorAll("button")) {
    btn.onclick = () => {
      for (const item of gallery.querySelectorAll("button"))
        item.setAttribute("aria-pressed", String(btn === item));
      const video = btn.hasAttribute("data-video");
      shot.hidden = video;
      demo.hidden = !video;
      if (video) {
        demo.play().catch(() => {});
      } else {
        demo.pause();
        shot.href = shot.firstChild.src = btn.dataset.src;
        shot.firstChild.alt = gallery.id + " · " + btn.textContent;
      }
    };
  }
}
