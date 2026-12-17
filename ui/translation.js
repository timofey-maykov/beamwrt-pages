const cache = new Map();
const retryAfter = new Map();
const endpoint = "https://api.beamwrt.cc/site/public/translations";
const selector = "[data-translation]";

export function translator({lang,t,signal,list}) {
  let observer;
  let timer;
  let busy = false;
  const queue = new Map();
  const originals = new Set();
  const key = (id,field,text) => JSON.stringify([lang,id,field,text]);
  const decode = value => JSON.parse(value);
  const originalLabel = t("Оригинал","Original","原文");
  const translatedLabel = t("Перевод","Translation","译文");
  const notice = t("Автоперевод","Machine translation","机器翻译");

  function apply(node, id, title, body, bodyField, renderBody) {
    const titleKey = title && key(id,"title",title);
    const bodyKey = body && key(id,bodyField,body);
    const translatedTitle = cache.get(titleKey);
    const translatedBody = cache.get(bodyKey);
    const state = bodyKey || titleKey;
    const useOriginal = originals.has(state);
    const titleNode = node.querySelector("[data-translation-title]");
    const bodyNode = node.querySelector("[data-translation-body]");
    if (translatedTitle && titleNode) titleNode.textContent = useOriginal ? title : translatedTitle;
    if (translatedBody && bodyNode) {
      for (const detail of bodyNode.querySelectorAll("details")) {
        if (detail.open) return;
      }
      renderBody(bodyNode, useOriginal ? body : translatedBody);
    }
    const toggle = node.querySelector("[data-original-toggle]");
    if (!toggle) return;
    toggle.hidden = !translatedTitle && !translatedBody;
    toggle.textContent = useOriginal ? translatedLabel : originalLabel;
    toggle.setAttribute("aria-pressed", String(useOriginal));
    toggle.dataset.key = state || "";
    const badge = node.querySelector("[data-translation-note]");
    badge.hidden = toggle.hidden || useOriginal;
    badge.textContent = notice;
  }

  const view = new Map();
  function observe(articles) {
    observer?.disconnect();
    queue.clear();
    view.clear();
    for (const article of articles) view.set(article.node,article);
    observer = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        const entry = view.get(target);
        if (!entry) continue;
        const {id,title,body,field} = entry;
        for (const value of [title && key(id,"title",title),body && key(id,field,body)]) {
          if (!value || cache.has(value) || (retryAfter.get(value) || 0)>Date.now()) continue;
          queue.set(value,entry);
        }
      }
      schedule();
    },{rootMargin:"200px"});
    for (const entry of articles) observer.observe(entry.node);
  }
  function update(entry) {
    apply(entry.node,entry.id,entry.title,entry.body,entry.field,entry.renderBody);
  }
  function schedule() {
    if (!busy && !timer && queue.size && !signal.aborted) timer = setTimeout(load,80);
  }
  async function load() {
    timer = undefined;
    if (signal.aborted || !queue.size) return;
    busy = true;
    const batch = [...queue.keys()].slice(0,3);
    const items = batch.map(value=>{
      queue.delete(value);
      const [,id,field] = decode(value);
      if (retryAfter.size>=300) retryAfter.delete(retryAfter.keys().next().value);
      retryAfter.set(value,Date.now()+30000);
      return {id,field};
    });
    try {
      const response = await fetch(endpoint,{
        method:"POST", body:JSON.stringify({lang,items}), signal,
        headers:{"content-type":"text/plain"},
      });
      if (!response.ok) {
        if ([429,503].includes(response.status)) queue.clear();
        return;
      }
      const {results} = await response.json();
      for (const [i,item] of items.entries()) {
        const result = results.find(r=>r.id===item.id && r.field===item.field);
        if (!result) continue;
        if (cache.size>=300) cache.delete(cache.keys().next().value);
        cache.set(batch[i],result.text);
      }
      for (const entry of view.values()) {
        const {id,title,body,field} = entry;
        if (batch.includes(key(id,"title",title)) || batch.includes(key(id,field,body))) update(entry);
      }
    } catch {
      queue.clear();
    } finally {
      busy = false;
      schedule();
    }
  }
  list.addEventListener("click",event=>{
    const toggle = event.target.closest("[data-original-toggle]");
    if (!toggle) return;
    const entry = view.get(toggle.closest(selector));
    if (!entry) return;
    if (originals.has(toggle.dataset.key)) originals.delete(toggle.dataset.key);
    else originals.add(toggle.dataset.key);
    update(entry);
  },{signal});
  signal.addEventListener("abort",()=>{
    observer?.disconnect();
    clearTimeout(timer);
  },{once:true});
  return {apply,observe};
}
