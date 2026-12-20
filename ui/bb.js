// Forum posts stay plain text in storage. Only these elements are generated.
const escape = (v) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function webURL(raw) {
  try {
    if (!/^https?:\/\//i.test(raw) || /[\s\[\]<>"\\]/.test(raw)) return "";
    const u = new URL(raw);
    return u.username || u.password ? "" : u.href;
  } catch {
    return "";
  }
}
export function format(text, spoiler = "Spoiler", editing = false) {
  const root = { html: "" },
    stack = [root];
  const top = () => stack.at(-1);
  const re =
    /\[(\/)?(b|i|u|s|url|quote|code|spoiler|list|\*)(?:=([^\]\n]{1,500}))?\]/gi;
  let at = 0,
    m;
  const literal = (s) => {
    const html = escape(s).replaceAll("\n", "<br>");
    top().html +=
      editing || top().k === "url"
        ? html
        : html.replace(
            /(^|[\s>(])(@(?:[a-f0-9]{8}|[a-z][a-z0-9_]{2,23}))\b/gi,
            '$1<mark class="bb-person">$2</mark>',
          );
  };
  while ((m = re.exec(text))) {
    literal(text.slice(at, m.index));
    at = re.lastIndex;
    const [raw, closing, name, attr = ""] = m,
      k = name.toLowerCase();
    if (k === "*" && top().k === "list") {
      top().html += "</li><li>";
      continue;
    }
    if (!closing && k === "code") {
      const close = /\[\/code\]/gi;
      close.lastIndex = at;
      const end = close.exec(text)?.index ?? -1;
      if (end < 0) {
        literal(raw);
        continue;
      }
      const body = escape(text.slice(at, end));
      top().html += editing
        ? "<pre>" + body + "</pre>"
        : "<pre><code>" + body + "</code></pre>";
      at = re.lastIndex = end + 7;
      continue;
    }
    if (!closing) {
      if (
        stack.length > 16 ||
        k === "*" ||
        (k === "url" && stack.some((n) => n.k === "url"))
      ) {
        literal(raw);
        continue;
      }
      stack.push({ k, attr, raw, html: "", at });
      continue;
    }
    if (k !== top().k) {
      literal(raw);
      continue;
    }
    const node = stack.pop(),
      label = node.attr.replace(/^["']|["']$/g, ""),
      h = node.html;
    let out;
    if (k === "url") {
      const url = webURL(label || text.slice(node.at, m.index));
      out = url
        ? '<a href="' +
          escape(url) +
          '" target="_blank" rel="noopener noreferrer nofollow ugc">' +
          h +
          "</a>"
        : escape(node.raw) + h + escape(raw);
    } else if (k === "quote" || k === "spoiler") {
      const title = k === "quote"
        ? escape(label.replace(/^@(?=[a-z][a-z0-9_]{2,23}(?:$| · ))/i, ""))
        : escape(label || spoiler);
      if (editing)
        out =
          '<div data-bb="' +
          k +
          '" data-label="' +
          escape(label) +
          '" data-caption="' +
          title +
          '">' +
          h +
          "</div>";
      else if (k === "quote")
        out =
          "<blockquote>" +
          (title ? "<cite>" + title + "</cite>" : "") +
          h +
          "</blockquote>";
      else out = "<details><summary>" + title + "</summary>" + h + "</details>";
    } else if (k === "list") {
      const tag = node.attr === "1" ? "ol" : "ul";
      out =
        "<" +
        tag +
        "><li>" +
        h
          .replace(/^(?:<br>|\s)*<\/li><li>/, "")
          .replace(/(?:<br>)+(?=<\/li>|$)/g, "") +
        "</li></" +
        tag +
        ">";
    } else out = "<" + k + ">" + h + "</" + k + ">";
    top().html += out;
  }
  literal(text.slice(at));
  while (stack.length > 1) {
    const n = stack.pop();
    top().html += escape(n.raw) + n.html;
  }
  return root.html;
}
export function serialize(root) {
  function walk(el) {
    if (el.nodeType === 3)
      return el.data.replaceAll("\u200b", "").replaceAll("\u00a0", " ");
    if (el.nodeType !== 1) return "";
    const name = el.localName;
    if (name === "br") return "\n";
    const wrap = (k, v, a = "") =>
      v ? "[" + k + (a ? "=" + a : "") + "]" + v + "[/" + k + "]" : "";
    if (name === "pre") return wrap("code", el.innerText ?? el.textContent);
    let body = "";
    for (const child of el.childNodes) {
      const block = ["div", "p"].includes(child.localName) && !child.dataset.bb;
      if (block && child.previousSibling) body += "\n";
      if (block && child.innerHTML === "<br>") continue;
      body += walk(child);
    }
    if (el === root) return body;
    if (el.dataset.bb) return wrap(el.dataset.bb, body, el.dataset.label);
    if (name === "a") return wrap("url", body, webURL(el.href));
    if (name === "li") return "[*]" + body;
    if (name === "ul" || name === "ol")
      return wrap("list", body, name === "ol" ? "1" : "");
    const k = {
      strong: "b",
      em: "i",
      strike: "s",
      del: "s",
      b: "b",
      i: "i",
      u: "u",
      s: "s",
      blockquote: "quote",
    }[name];
    if (k) return wrap(k, body);
    return body;
  }
  return walk(root);
}

// A history row is itself a link. Keep inline formatting, without nested
// interactive controls, spoiler contents or partial BB tags in the excerpt.
export function activityPreview(body, spoiler) {
  const template = document.createElement("template");
  template.innerHTML = format(body, spoiler);
  const fragment = template.content;
  for (const el of fragment.querySelectorAll("details"))
    el.replaceWith("▸ " + el.querySelector("summary").textContent + " ");
  for (const el of fragment.querySelectorAll("a,blockquote,cite,pre,ol,ul,li")) {
    const prefix = el.matches("li") ? "• " : el.matches("blockquote") ? "“" : "";
    const suffix = el.matches("blockquote") ? "” " : el.matches("cite") ? " · " : el.matches("a") ? "" : " ";
    el.replaceWith(prefix,...el.childNodes,suffix);
  }
  return template.innerHTML;
}
