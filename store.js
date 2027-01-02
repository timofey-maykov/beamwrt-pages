const lang = document.documentElement.lang;
const t = (ru, en, zh) => ({ ru, en, zh })[lang];
const root = document.querySelector("#results"),
  input = document.querySelector("[name=q]"),
  select = document.querySelector(".filters select"),
  ready = document.querySelector(".filters [type=checkbox]");
const list = root.querySelector(".list"),
  more = root.querySelector("button"),
  count = root.querySelector("p");
function element(tag, txt, cls = "") {
  const e = document.createElement(tag);
  e.textContent = txt;
  e.className = cls;
  return e;
}
function row(item) {
  const box = element("div", "", "package");
  const name = element("strong", item.name);
  const info = element("div", "");
  info.append(name, element("span", item.description, "muted"));
  const label = element(
    "small",
    item.ready
      ? t("Есть APK", "APK available", "已有 APK")
      : t("Проверить в LuCI", "Check in LuCI", "请在 LuCI 检查"),
    item.ready ? "live" : "muted",
  );
  const action = t("Копировать", "Copy", "复制");
  const copy = element("button", action, "btn");
  copy.setAttribute("aria-label", action + " " + item.name);
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(item.name);
      copy.textContent = t("Готово", "Copied", "已复制");
    } catch {
      const selection = getSelection();
      selection.selectAllChildren(name);
      copy.textContent = t("Вручную", "Select & copy", "手动复制");
    }
    setTimeout(() => (copy.textContent = action), 1800);
  };
  box.append(info, label, copy);
  return box;
}
async function load() {
  const res = await fetch(root.dataset.file);
  if (!res.ok) throw Error("Catalog unavailable");
  const items = (await res.json()).map(p => p.routerReady ? { ...p, ready: true } : p);
  for (const c of [...new Set(items.map((i) => i.category))].sort())
    select.add(new Option(c, c));
  if (!items.some((i) => i.ready)) {
    ready.closest("label").hidden = true;
    root.before(
      element(
        "p",
        t(
          "Не удалось узнать статус пакетов, проверьте их в LuCI",
          "Package availability is temporarily unavailable. Check LuCI.",
          "暂时无法获取软件包状态，请在 LuCI 中查看。",
        ),
        "muted",
      ),
    );
  }
  const params = new URLSearchParams(location.search);
  input.value = params.get("q") || "";
  let filtered, offset;
  function render() {
    for (const i of filtered.slice(offset, offset + 32)) list.append(row(i));
    offset += 32;
    more.hidden = offset >= filtered.length;
  }
  function update() {
    const q = input.value.toLowerCase().trim();
    filtered = items.filter(
      (i) =>
        (!ready.checked || i.ready) &&
        (!select.value || select.value === i.category) &&
        (!q ||
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)),
    );
    if (q)
      filtered.sort(
        (a, b) =>
          Number(b.name.toLowerCase() === q) -
          Number(a.name.toLowerCase() === q),
      );
    count.textContent = filtered.length
      ? t("Найдено", "Results", "结果") +
        " · " +
        filtered.length.toLocaleString(lang)
      : t(
          "Ничего не найдено, измените запрос или фильтры",
          "No matches, try different filters",
          "无结果，请更改搜索条件",
        );
    list.replaceChildren();
    offset = 0;
    render();
  }
  input.oninput = select.onchange = ready.onchange = update;
  more.onclick = render;
  update();
}
load().catch(() => {
  count.textContent = t(
    "Каталог не загрузился, обновите страницу",
    "Could not load the catalog. Refresh the page.",
    "加载失败，请刷新页面。",
  );
});
