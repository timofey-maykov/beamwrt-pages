function selectPolicy() {
  const sections = [...document.querySelectorAll("section[lang]")];
  const current = sections.find(s => "#"+s.id === location.hash) || sections[0];
  for (const s of sections) s.hidden = s !== current;
  document.documentElement.lang = current.lang;
  const heading = current.dataset.heading || current.querySelector("h2").textContent;
  document.querySelector("h1").textContent = heading;
  if (!current.dataset.heading) current.querySelector("h2").hidden = true;
  document.title = heading + " • Beam WRT";
  document.querySelector("header a").href = "./?lang=" + current.lang;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.lang === current.lang) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  }
  window.scrollTo(0,0);
}
window.addEventListener("hashchange",selectPolicy);
selectPolicy();
