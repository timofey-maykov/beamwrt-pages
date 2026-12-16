export function pager(t, total, offset, size, href) {
  const last = Math.ceil(total / size);
  if (!Number.isSafeInteger(last) || last <= 1) return "";
  const page = Math.floor(offset / size) + 1;
  const start = Math.max(2, Math.min(page - 1, last - 3));
  const label = n => t("Страница "+n, "Page "+n, "第 "+n+" 页");
  const number = n => n === page
    ? `<span aria-current="page" aria-label="${label(n)}">${n}</span>`
    : `<a aria-label="${label(n)}" href="${href(n)}">${n}</a>`;
  const move = (dir, text) => {
    const n = page + dir;
    const attr = n < 1 || n > last ? 'aria-disabled="true"' : `href="${href(n)}"`;
    return `<a class="pg-step" ${attr} aria-label="${text}"><span aria-hidden="true">${dir < 0 ? "‹" : "›"}</span><b>${text}</b></a>`;
  };
  let nums = number(1);
  const gap = '<span class="pg-gap">…</span>';
  const from = last <= 7 ? 2 : start;
  const to = last <= 7 ? last-1 : start+2;
  if (from > 2) nums += gap;
  for (let n=from; n<=to; n++) nums += number(n);
  if (to < last-1) nums += gap;
  return `<div class="pg" role="navigation" aria-label="${t("Страницы","Pages","分页")}">
    <span class="pg-info">${label(page)} / ${last}</span>
    ${move(-1,t("Назад","Previous","上一页"))}
    <div class="pg-nums">${nums}${number(last)}</div>
    <label class="pg-mini"><input type="number" inputmode="numeric" aria-label="${t("Страница","Page","页码")}" min="1" max="${last}" value="${page}"> / ${last}</label>
    ${move(1,t("Дальше","Next","下一页"))}</div>`;
}

export function bindPages(root, href) {
  for (const input of root.querySelectorAll(".pg-mini input")) {
    const go = () => {
      if (input.checkValidity() && input.value) location.hash = href(input.valueAsNumber);
      else input.value = input.defaultValue;
    };
    input.onchange = go;
    input.onkeydown = e => { if (e.key === "Enter") e.target.blur() };
  }
}

export function reading(handle, topic) {
  const name = "beam-read:" + (handle || "guest") + ":" + topic;
  const last = () => {
    try { return Number(localStorage.getItem(name)) || 0 } catch { return 0 }
  };
  function watch(list, signal) {
    const pending = new Map();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const el = entry.target;
        clearTimeout(pending.get(el));
        pending.delete(el);
        if (!entry.isIntersecting) continue;
        pending.set(el, setTimeout(() => {
          pending.delete(el);
          const id = Number(el.dataset.post);
          if (!el.isConnected || signal.aborted || document.hidden || id <= last()) return;
          try { localStorage.setItem(name, String(id)) } catch {}
        }, 750));
      }
    }, {rootMargin:"-15% 0px -40% 0px"});
    for (const row of list.querySelectorAll('article[data-post]:not([data-post="0"])')) observer.observe(row);
    function stop() {
      observer.disconnect();
      pending.forEach(clearTimeout);
      signal.removeEventListener("abort", stop);
    }
    signal.addEventListener("abort", stop, {once:true});
    return stop;
  }
  return {last,watch};
}
