// Interactive replica for the local LuCI simulator. No rpcd or router access.
(() => {
  const theme = document.documentElement.dataset.skin;
  const mobile = matchMedia("(max-width: 800px)");
  document.body.className =
    "lang_" + lang + " logged-in node-" + path.replaceAll("/", "-");
  document.body.dataset.page = path.replaceAll("/", "-");
  if (path === "admin/logout") {
    document.body.append(
      E("main", { class: "demo-login" }, [
        E("h1", {}, "Beam WRT"),
        E("p", {}, profile.name + " · LuCI"),
        E(
          "a",
          { class: "btn cbi-button", href: url(home) },
          t("Войти в демо", "Enter demo", "进入演示"),
        ),
      ]),
    );
    return;
  }
  const brand = E(
    "a",
    { class: theme === "footstrap" ? "fs-brand" : "brand", href: url(home) },
    "Beam WRT",
  );
  if (theme === "maofan")
    brand.prepend(
      E("img", { src: "cat-logo.svg", alt: "", width: 32, height: 32 }),
    );
  const nav = E("ul", { class: "nav", id: "topmenu" });
  const view = E("div", { id: "view" });
  const main = E("main", { id: "maincontent", class: "container" }, view);
  const toggle = E(
    "button",
    {
      class: "demo-toggle",
      "aria-controls": "topmenu",
      "aria-expanded": "false",
    },
    t("☰ Меню", "☰ Menu", "☰ 菜单"),
  );
  toggle.onclick = () => {
    const open = document.body.classList.toggle("demo-open");
    toggle.setAttribute("aria-expanded", String(open));
  };
  const header = E("header", {}, [brand, nav]);
  const box = (cls, children) => E("div", { class: cls }, children);
  const side = E("div", { id: "mainmenu" }, nav);
  const horizontal = theme === "bootstrap";
  switch (theme) {
    case "bootstrap":
      header.append(box("fill", box("container", [brand, nav])));
      document.body.append(header, main);
      break;
    case "maofan":
      header.append(nav);
      document.body.append(header, main);
      break;
    case "footstrap":
      main.className = "fs-main";
      main.append(box("fs-content", view));
      document.body.append(
        box("fs-shell", [
          E("nav", { class: "fs-sidebar", "data-fs-chrome": "" }, [
            box("fs-brandrow", brand),
            nav,
          ]),
          main,
        ]),
      );
      break;
    case "material":
      side.className = "main-left";
      header.append(box("container", brand));
      document.body.append(
        header,
        box("main", [side, box("main-right", main)]),
      );
      break;
    default:
      document.body.append(
        E("div", { id: "menubar" }, E("span", { class: "hostname" }, brand)),
        E("div", { id: "maincontainer" }, [side, main]),
      );
  }
  document.body.prepend(toggle);
  const items = [];
  function expand(el) {
    for (const { a, li, sub } of items) {
      const open = a === el;
      li.classList.toggle("active", open);
      li.classList.toggle("mf-open", open);
      a.setAttribute("aria-expanded", String(open));
      sub.hidden = !open;
    }
  }
  const [, current, leaf] = path.split("/");
  for (const g of Object.values(groups)) {
    const active = g.name === current;
    const a = E("a", { href: url("admin", g.name), class: "menu" }, g.title);
    const li = E(
      "li",
      { class: (active ? "selected mf-current " : "") + "dropdown slide" },
      a,
    );
    nav.append(li);
    if (g.name === "logout") continue;
    const sub = E("ul", { class: "dropdown-menu", hidden: true });
    li.append(sub);
    for (const page of Object.values(g.children)) {
      const link = url("admin", g.name, page.name);
      const child = E("a", { href: link }, page.title);
      const isCurrent = active && page.name === leaf;
      if (isCurrent) child.setAttribute("aria-current", "page");
      sub.append(E("li", { class: isCurrent ? "active selected" : "" }, child));
      if (isCurrent && Object.keys(page.children).length) {
        const tabs = E("ul", { class: "cbi-tabmenu" });
        for (const entry of [page, ...Object.values(page.children)]) {
          const dest = entry === page ? link : link + "/" + entry.name;
          tabs.append(
            E(
              "li",
              { class: dest === url(path) ? "cbi-tab" : "cbi-tab-disabled" },
              E("a", { href: dest }, entry.title),
            ),
          );
        }
        view.before(tabs);
      }
    }
    a.href = sub.querySelector("a")?.href || url(home);
    a.setAttribute("aria-expanded", "false");
    a.onclick = (ev) => {
      ev.preventDefault();
      expand(sub.hidden ? a : null);
    };
    items.push({ a, li, sub });
    if (active && (!horizontal || mobile.matches)) expand(a);
  }
  if (horizontal)
    document.addEventListener("click", (e) => {
      if (!nav.contains(e.target)) expand(null);
    });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      expand(null);
      if (document.body.classList.contains("demo-open")) toggle.click();
    }
  });
  if (path === home) view.append(E("h2", {}, routes.get(home)));
  renderPage(view);
})();
