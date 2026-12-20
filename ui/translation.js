const cache = new Map();
const retryAfter = new Map();
const endpoint = "https://api.beamwrt.cc/site/public/translations";
const selector = "[data-translation]";

export function translator({lang,t,signal,list,onTitle,attachment}) {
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

  function apply(node, id, title, body, bodyField, renderBody, fields = {}, titleId = id) {
    const values = {...fields,...(title?{title}:{}),...(body?{[bodyField]:body}:{})};
    const state = JSON.stringify([lang,id,titleId,values]);
    const useOriginal = originals.has(state);
    let changed = false;
    for (const [field,text] of Object.entries(values)) {
      if (!text) continue;
      const translated = cache.get(key(field==="title"?titleId:id,field,text));
      if (!translated) continue;
      const target = node.querySelector(
        field==="title" && title ? "[data-translation-title]"
          : body && field===bodyField ? "[data-translation-body]"
          : '[data-translation-field="'+field+'"]',
      );
      if (!target) continue;
      const value = useOriginal ? text : translated;
      if (body && field===bodyField) {
        if (target.querySelector("details[open]")) continue;
        renderBody(target,value);
      } else target.textContent = value;
      if (field==="title" && title) onTitle?.(titleId,value);
      changed = true;
    }
    const toggle = node.querySelector("[data-original-toggle]");
    if (!toggle) return;
    toggle.hidden = !changed;
    toggle.textContent = useOriginal ? translatedLabel : originalLabel;
    toggle.setAttribute("aria-pressed", String(useOriginal));
    toggle.dataset.key = state;
    const badge = node.querySelector("[data-translation-note]");
    badge.hidden = toggle.hidden || useOriginal;
    badge.textContent = notice;
  }

  function keys({id,titleId=id,title,body,field,fields = {}}) {
    return [
      title && key(titleId,"title",title),
      body && key(id,field,body),
      ...Object.entries(fields).map(([name,text])=>text && key(id,name,text)),
    ].filter(Boolean);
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
        for (const value of keys(entry)) {
          if (!value || cache.has(value) || (retryAfter.get(value) || 0)>Date.now()) continue;
          queue.set(value,entry);
        }
      }
      schedule();
    },{rootMargin:"200px"});
    for (const entry of articles) observer.observe(entry.node);
  }
  function update(entry) {
    apply(entry.node,entry.id,entry.title,entry.body,entry.field,entry.renderBody,entry.fields,entry.titleId);
  }
  // Keep the visible attachment fixed even while the modal owns keyboard focus.
  // Measure the viewport position, not scrollY: translated paragraphs can reflow.
  function preservePosition(change) {
    const anchor=attachment?.();
    const before=anchor?.getBoundingClientRect();
    change();
    if(!anchor?.isConnected || before.bottom<=0 || before.top>=innerHeight)return;
    const dy=anchor.getBoundingClientRect().top-before.top;
    if(Math.abs(dy)>=0.5) window.scrollBy({top:dy,behavior:"instant"});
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
      if (signal.aborted) return;
      if (!response.ok) {
        if ([429,503].includes(response.status)) queue.clear();
        return;
      }
      const {results} = await response.json();
      if (signal.aborted) return;
      for (const [i,item] of items.entries()) {
        const result = results.find(r=>r.id===item.id && r.field===item.field);
        if (!result) continue;
        if (cache.size>=300) cache.delete(cache.keys().next().value);
        cache.set(batch[i],result.text);
      }
      preservePosition(()=>{
        for (const entry of view.values()) {
          if (keys(entry).some(value=>batch.includes(value))) update(entry);
        }
      });
    } catch {
      queue.clear();
    } finally {
      // An interrupted request has no usable result on a quick switch back.
      if(signal.aborted) for(const value of batch) retryAfter.delete(value);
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
    preservePosition(()=>update(entry));
  },{signal});
  signal.addEventListener("abort",()=>{
    observer?.disconnect();
    clearTimeout(timer);
  },{once:true});
  return {apply,observe,update};
}
