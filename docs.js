for (const root of document.querySelectorAll(".docs")) {
  const input = root.querySelector("input");
  const counter = root.querySelector("[role=status] b");
  const empty = root.querySelector(".doc-empty");
  const normalize = (value) =>
    value.toLowerCase().replace(/ё/g, "е").replace(/[‑–]/g, "-");
  const articles = Array.from(root.querySelectorAll(".doc-link"), (card) => {
    const preview = card.querySelector("p");
    const text = card.querySelector("template").content.textContent;
    return {
      card,
      preview,
      initial: preview.textContent,
      text,
      body: normalize(text),
      heading: normalize(card.textContent),
    };
  });
  const update = () => {
    const terms = normalize(input.value.trim()).split(/\s+/).filter(Boolean);
    let count = 0;
    for (const { card, preview, initial, text, body, heading } of articles) {
      card.hidden = !terms.every(
        (term) => heading.includes(term) || body.includes(term),
      );
      if (card.hidden) continue;
      count++;
      const term = terms.find((term) => !heading.includes(term));
      if (!term) {
        preview.textContent = initial;
        continue;
      }
      const at = body.indexOf(term);
      const start = Math.max(at - 50, 0);
      const end = at + term.length + 92;
      const mark = document.createElement("mark");
      mark.textContent = text.slice(at, at + term.length);
      preview.replaceChildren(
        (start ? "…" : "") + text.slice(start, at),
        mark,
        text.slice(at + term.length, end) + (end < text.length ? "…" : ""),
      );
    }
    counter.textContent = count;
    empty.hidden = count !== 0;
  };
  root.querySelector(".doc-tools").hidden = false;
  input.addEventListener("input", update);
  empty.querySelector("button").addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });
  update();
}
