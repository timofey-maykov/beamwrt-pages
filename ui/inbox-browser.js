import { fileButton } from "./inbox-rich.js";

// One panel per open conversation. Ignore late responses after changing chat or query.
export function browserTools({
  top,
  log,
  button,
  element,
  input,
  t,
  id,
  jump,
  request,
  problem,
  signal,
  date,
}) {
  const panel = element("div", "ib-browser"),
    query = input(t("Найти в переписке", "Find in chat", "搜索聊天记录"), 100),
    count = element("span", "ib-count"),
    files = element("div", "ib-files"),
    search = button(t("Поиск", "Search", "搜索"), () => show("find")),
    media = button(t("Файлы", "Files", "文件"), () => show("attachments")),
    close = button("×", () => show(""));
  close.setAttribute(
    "aria-label",
    t("Закрыть панель", "Close panel", "关闭面板"),
  );
  count.role = "status";
  query.type = "search";
  const older = button("↑", () => move(1)),
    newer = button("↓", () => move(-1));
  older.setAttribute("aria-label", t("Ранее", "Earlier", "更早"));
  newer.setAttribute("aria-label", t("Позже", "Later", "更晚"));
  let mode = "",
    revision = 0,
    timer,
    ids = [],
    pos = 0,
    cursor = 0;
  const active = (n) => n === revision && panel.isConnected && !signal.aborted;
  const clear = () => log.querySelector(".ib-hit")?.classList.remove("ib-hit");
  function show(next) {
    mode = mode === next ? "" : next;
    clearTimeout(timer);
    revision++;
    clear();
    panel.hidden = !mode;
    search.setAttribute("aria-expanded", String(mode === "find"));
    media.setAttribute("aria-expanded", String(mode === "attachments"));
    if (!mode) return;
    if (mode === "find") {
      panel.replaceChildren(query, count, older, newer, close);
      query.focus();
      query.select();
      reset();
    } else {
      files.replaceChildren();
      panel.replaceChildren(files, close);
      loadFiles();
    }
  }
  async function loadFiles(before, trigger) {
    const n = revision;
    if (trigger) trigger.disabled = true;
    try {
      const page = await request("attachments", { id, before });
      if (!active(n)) return;
      trigger?.remove();
      for (const f of page.rows) {
        const row = element("div", "ib-row");
        row.append(
          fileButton(f, { request, problem, signal, t }),
          button(date(f.created), () => {
            show("");
            jump(f.mid);
          }),
        );
        files.append(row);
      }
      if (page.more) {
        const more = button(t("Показать ещё", "Show more", "查看更多"), () =>
          loadFiles(page.rows.at(-1).mid, more),
        );
        files.append(more);
      }
      if (!files.children.length)
        files.textContent = t("Вложений пока нет", "No files yet", "暂无文件");
    } catch (e) {
      if (trigger) trigger.disabled = false;
      if (active(n)) problem(e);
    }
  }
  function reset() {
    const n = ++revision;
    clearTimeout(timer);
    clear();
    ids = [];
    pos = cursor = 0;
    count.textContent = "";
    older.disabled = newer.disabled = true;
    if (query.value.trim())
      timer = setTimeout(() => {
        if (active(n)) move(0);
      }, 300);
  }
  async function move(delta) {
    const n = ++revision;
    older.disabled = newer.disabled = true;
    count.textContent = "…";
    try {
      const target = ids.length ? pos + delta : 0;
      if (!delta || (target >= ids.length && cursor)) {
        const page = await request("find", {
          id,
          query: query.value.trim(),
          before: cursor,
        });
        if (!active(n)) return;
        ids.push(...page.ids);
        cursor = page.before;
      }
      if (target < ids.length) pos = target;
      else if (!cursor) pos = 0;
      if (ids.length) {
        pos = (pos + ids.length) % ids.length;
        clear();
        await jump(ids[pos], () => active(n));
        if (!active(n)) return;
        log
          .querySelector('[data-mid="' + ids[pos] + '"]')
          ?.classList.add("ib-hit");
      }
      count.textContent =
        (ids.length ? pos + 1 + "/" + ids.length : "0") + (cursor ? "+" : "");
      older.disabled = ids.length < 2 && !cursor;
      newer.disabled = ids.length < 2;
      older.title = cursor
        ? t("Искать дальше", "Search older messages", "继续搜索")
        : t("Ранее", "Earlier", "更早");
      older.setAttribute("aria-label", older.title);
    } catch (e) {
      if (active(n)) {
        count.textContent = "";
        problem(e);
      }
    }
  }
  query.oninput = reset;
  query.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      (e.shiftKey ? newer : older).click();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      show("");
      search.focus();
    }
  };
  top.append(search, media);
  panel.hidden = true;
  log.before(panel);
}
