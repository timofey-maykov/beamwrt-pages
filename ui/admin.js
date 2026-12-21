import {labels,shell,section,overviewPanel,preferences,get} from "./admin-shell.js";
import {directory,selection} from "./admin-users.js";
import {panel as moderation} from "./moderation.js";
import { panel } from "./owner.js";
import { community } from "./community.js";

const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
function translationCard({translation:data,ai},t,num,lang) {
  const title=t("Автоперевод","Automatic translation","自动翻译");
  if (!data) return `<section class="fr-card"><h3>${title}</h3>${t("Статистика недоступна","Statistics unavailable","统计暂不可用")}</section>`;
  const {limit,used,remaining,hits,fresh}=data;
  const total=hits+fresh;
  const pct=(part,whole)=>num(Math.round(part/whole*1000)/10)+"%";
  const row=(label,value)=>`<div class="fr-line ad-between"><span>${label}</span><b>${value}</b></div>`;
  const history=ai?.history||[],last=history.at(-1);
  const value=n=>n==null?"—":num(Math.round(n*100)/100);
  const label=d=>new Date(d.day*86400000).toLocaleDateString(lang,{day:"numeric",month:"short",timeZone:"UTC"});
  const gap=d=>d?.estimate>0 && d.neurons!=null ? (d.neurons>d.estimate?"+":"")+pct(d.neurons-d.estimate,d.estimate) : "—";
  const stamp=last?.synced;
  const stale=!stamp || Date.now()/1000-stamp>1200;
  const max=Math.max(1,...history.flatMap(d=>[d.local,d.neurons]));
  const cf=t("Модель перевода","Translation model","翻译模型");
  const local=t("Оценка Beam WRT","Beam WRT estimate","Beam WRT 估算");
  const diff=t("Отклонение от оценки","Difference vs estimate","相对估算偏差");
  const chart=history.map(d=>{
    const tooltip=label(d)+" · Cloudflare "+value(d.neurons)+" · Beam WRT "+value(d.local);
    return `<div role="img" title="${tooltip}" aria-label="${tooltip}">${[d.neurons,d.local].map(n=>`<i style="height:${n>0?Math.max(2,n/max*100):0}%"></i>`).join("")}</div>`;
  }).join("");
  return `<section class="fr-card ad-translation">
    <div class="fr-line ad-between"><h3>${title} · Neurons</h3><small>${t("Сегодня · сброс в 00:00 UTC","Today · resets at 00:00 UTC","今日 · UTC 00:00 重置")}</small></div>
    <div class="ai-columns">
      <section>
        <b>Cloudflare · ${t("весь аккаунт","whole account","整个账户")}</b>
        <div class="fr-line ad-between"><strong>${stamp?pct(last.account,ai.free):"—"}</strong><span>${value(last?.account)} / ${num(ai?.free??10000)}</span></div>
        <meter aria-label="Cloudflare" min="0" max="${ai?.free??10000}" value="${last?.account??0}" ${stamp?"":"hidden"}></meter>
        ${row(t("Остаток бесплатной квоты","Free quota left","剩余免费额度"),stamp?value(Math.max(0,ai.free-last.account)):"—")}
        ${row(cf,value(last?.neurons))}
        ${row(diff,gap(last))}
        <small>${stamp?t("Обновлено","Updated","更新于")+" "+new Date(stamp*1000).toISOString().slice(11,16)+" UTC · ":""}${stale?t("Свежих данных нет","No recent data","暂无最新数据"):t("Сверка каждые 15 минут","Sync every 15 minutes","每 15 分钟同步")}</small>
      </section>
      <section>
        <b>${local}</b>
        <div class="fr-line ad-between"><strong>${pct(used,limit)}</strong><span>${num(used)} / ${num(limit)}</span></div>
        <progress value="${used}" max="${limit}" aria-label="${local}"></progress>
        ${row(t("Остаток лимита сайта","Site quota left","网站剩余额度"),num(remaining))}
        ${row(t("Из кеша сервера","Server cache hits","服务器缓存命中"),num(hits)+(total?" · "+pct(hits,total):""))}
        ${row(t("Новых переводов","New translations","新翻译"),num(fresh))}
        ${row(t("Экономия кеша, оценка","Estimated cache savings","缓存节省估算"),value(last?.saved))}
      </section>
    </div>
    ${history.length?`<section class="ai-history">
      <div class="fr-line ad-between"><b>${t("Расход по дням","Daily usage","每日用量")} · ${history.length} ${t("дней","days","天")}</b>
      <div class="fr-line"><span>Cloudflare · ${cf}</span><span>${local}</span></div></div>
      <div class="ai-bars">${chart}</div>
      <div class="fr-line ad-between"><small>${label(history[0])}</small><small>${label(last)}</small></div>
      <details><summary>${t("Сравнить по датам","Compare by date","按日期比较")}</summary>
      <p>${t("Сегодня · запросы к модели","Today · model requests","今日模型请求")} ${value(last?.requests)} · ${t("Входные токены","Input tokens","输入令牌")} ${value(last?.input)} · ${t("Выходные токены","Output tokens","输出令牌")} ${value(last?.output)}</p>
      <table><thead><tr><th>UTC</th><th>Cloudflare</th><th>Beam WRT</th><th aria-label="${diff}">Δ %</th></tr></thead>
      <tbody>${[...history].reverse().map(d=>`<tr><td>${label(d)}</td><td>${value(d.neurons)}</td><td>${value(d.estimate??d.local)}</td><td>${gap(d)}</td></tr>`).join("")}</tbody></table>
      </details>
      <small>${t("Сравниваем расход модели с оценкой на момент сверки. Данные Cloudflare могут запаздывать. Прочерк означает, что сравнение недоступно.","Model usage is compared with the estimate at sync time. Cloudflare data may lag. A dash means no comparable data.","按同步时的估算比较翻译模型用量。Cloudflare 数据可能延迟，横线表示暂无可比数据。")}</small>
    </section>`:""}
  </section>`;
}

export async function render(root, ctx) {
  const { t, args, signal, lang } = ctx;
  const extra=labels(t);
  const pages = {
    ...extra,
    overview: t("Обзор", "Overview", "概览"),
    users:t("Пользователи","Users","用户"),
    support:t("Сборы и расходы","Funds and expenses","筹款与支出"),
    polls: t("Опросы", "Polls", "投票"),
    idea: t("Идеи", "Ideas", "建议"),
    reports:t("Жалобы","Reports","举报"),
    moderation: t("Модерация","Moderation","版务管理"),
    talk: t("Обсуждения", "Discussions", "讨论"),
  };
  const tab = Object.hasOwn(pages, args[0]) ? args[0] : "overview";
  const overview = tab === "overview";
  root.innerHTML = `<section class="forum console"><div class="fr-line"><div class="fr-line" data-session></div><a href="#community">${t("К сообществу", "Community", "社区")} ↗</a></div><div data-content></div></section>`;
  const session = root.querySelector("[data-session]"),
    box = root.querySelector("[data-content]");
  let days = preferences().days;
  const num = (n) => n.toLocaleString(lang);
  async function load() {
    box.setAttribute("aria-busy", "true");
    box.innerHTML = `<p role="status">${t("Проверяю доступ…", "Checking access…", "正在验证权限…")}</p>`;
    try {
      const r = await fetch(
        "https://api.beamwrt.cc/site/admin?" +
          (overview ? "days=" + days : tab==="users" ? selection(args).query : "view=session"),
        {
          credentials: "include",
          cache: "no-store",
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        },
      );
      if (signal.aborted) return;
      if (r.status === 403) {
        panel(session, t, false);
        box.innerHTML = `<div class="fr-card" data-restricted>${t("Раздел недоступен", "Access restricted", "无法访问")}</div>`;
        return;
      }
      if (!r.ok) throw Error();
      const data = await r.json();
      if (signal.aborted) return;
      if (!data.admin) throw Error();
      panel(session, t, true);
      const work=shell(box,ctx,pages,tab,data);
      work.closest(".desk").classList.toggle("compact",preferences().compact);
      if(["build","fixes","releases"].includes(tab)){
        work.innerHTML='<div data-delivery></div><div data-existing></div>';
        const {controls}=await import("./admin-delivery.js");
        await Promise.all([controls(work.firstElementChild,ctx,tab),section(work.lastElementChild,ctx,pages,tab)]);
        return;
      }
      if(Object.hasOwn(extra,tab))return await section(work,ctx,pages,tab);
      if(tab==="users"){
        if(!data.profile)return directory(work,ctx,data);
        const p=new URLSearchParams(args[1]);
        for(const k of ["handle","manage","post","kind","focus"])p.delete(k);
        const listArgs=["users",p.toString()];
        work.innerHTML='<div class="desk-directory"></div><div class="desk-profile"></div>';
        work.classList.add("desk-split");
        directory(work.lastElementChild,ctx,data);
        const list=work.firstElementChild;
        try {
          const rows=await get(selection(listArgs).query,signal);
          if(signal.aborted)return;
          directory(list,{...ctx,args:listArgs},rows);
          for(const el of list.querySelectorAll("[data-member]"))
            if(el.dataset.member===data.profile.handle)el.classList.add("selected");
        } catch {list.remove();work.classList.remove("desk-split")}
        return;
      }
      if(tab==="support"){
        work.innerHTML=`<div class="fr-line"><a class="btn" href="#admin/support">${t("Сборы","Funds","筹款")}</a><a class="btn" href="#admin/support/expenses">${t("Расходы","Expenses","支出")}</a></div><div data-ledger></div>`;
        const ledger=work.querySelector("[data-ledger]");
        if(args[1]==="expenses")return await section(ledger,ctx,pages,"expenses");
        return await (await import("./support.js")).manage(ledger,ctx);
      }
      if(tab==="reports")return (await import("./reports.js")).reportQueue(work,ctx);
      if(tab==="moderation")return moderation(work,ctx);
      if (!overview) {
        await community(work, { ...ctx, manage: true });
        if(tab==="talk"&&args[1]==="compose"&&!signal.aborted)work.querySelector('[data-act="new"]:not([hidden])')?.click();
        return;
      }
      const { stats, series, latest, counts, totals, today } = data;
      const metric = (label, n, href) =>
        `<a class="ad-metric" href="#admin/${href}"><span>${label}</span><strong>${num(n)}</strong></a>`;
      const max = Math.max(1, ...series.map((s) => s.n));
      const bars = Array.from({ length: days }, (_, i) => {
        const day = today - days + 1 + i,
          n = series.find((s) => s.day === day)?.n || 0;
        const label =
          new Date(day * 86400000).toLocaleDateString(lang, {
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          }) +
          " · " +
          n;
        return `<span title="${label}" aria-label="${label}" role="img" style="--h:${(n / max) * 100}%"></span>`;
      }).join("");
      const breakdown = (title, items) =>
        `<section><h3>${title}</h3>${items.map(({ name, count }) => `<div class="fr-line"><span>${esc(name === "rc06" ? "Xiaomi BE7000 · RC06" : name)}</span><b>${num(count)}</b></div><progress max="${counts.active}" value="${count}" aria-label="${esc(name)}"></progress>`).join("") || t("Пока нет групп от 5 установок", "No groups of 5 or more yet", "暂无达到 5 次安装的分组")}</section>`;
      const dayLabel = (d) =>
        new Date(d * 86400000).toLocaleDateString(lang, {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        });
      work.innerHTML = `
<div class="fr-line ad-tools"><h2>${t("Активность сообщества", "Community activity", "社区动态")}</h2><div class="fr-line">${[7, 30].map((d) => `<button data-days="${d}" aria-pressed="${d === days}">${d} ${t("дней", "days", "天")}</button>`).join("")}<button data-refresh>↻ ${t("Обновить", "Refresh", "刷新")}</button></div></div>
<div class="ad-metrics">${metric(pages.idea, stats.ideas, "idea")}${metric(pages.talk, stats.talks, "talk")}<div class="ad-metric"><span>${t("Ответы", "Replies", "回复")}</span><strong>${num(stats.replies)}</strong></div><div class="ad-metric"><span>${t("Авторы", "Authors", "作者")}</span><strong>${num(stats.authors)}</strong></div></div>
<div data-translation-report>${translationCard(data,t,num,lang)}</div>
<div class="ad-grid"><div>
<section class="fr-card"><h3>${t("Темы и ответы по дням", "Posts per day", "每日发帖")}</h3>
<div class="ad-bars">${bars}</div><div class="fr-line ad-between"><small>${dayLabel(today - days + 1)}</small><small>UTC</small><small>${dayLabel(today)}</small></div>
<small>${t("Считаем открытые публикации участников, включая прежние гостевые сообщения, просмотры не отслеживаем", "Visible member posts and earlier guest posts, no page tracking", "统计公开帖子，包括以前的访客帖子，不跟踪浏览量。")}</small></section>
<section class="fr-card"><h3>${t("Последние сообщения", "Recent posts", "最新发帖")}</h3>${latest.map((e) => `<a class="ad-event" href="#admin/${e.kind}/${e.topic}"><small>${e.reply ? t("Ответ", "Reply", "回复") : pages[e.kind]} · ${new Date(e.created * 1000).toLocaleString(lang, { dateStyle: "short", timeStyle: "short" })}</small><b>${esc(e.title)} ↗</b></a>`).join("") || t("За этот период сообщений нет", "No posts in this period", "这段时间没有帖子")}</section></div>
<div><section class="fr-card ad-installs"><h3>${t("Активные установки", "Active installations", "活跃安装")}</h3><strong>${num(counts.active)}</strong><small>${t("Добровольные отчёты за 30 дней, каждую установку учитываем один раз", "Voluntary reports over 30 days, each installation counted once.", "最近 30 天自愿上报，每次安装只计一次。")}</small>${breakdown(t("Версии", "Versions", "版本"), counts.versions)}${breakdown(t("Модели", "Models", "型号"), counts.models)}</section>
<section class="fr-card"><h3>${t("Голоса за всё время", "All-time votes", "累计投票")}</h3><a class="fr-line ad-between" href="#admin/polls">${pages.polls}<b>${num(totals.votes)}</b></a><a class="fr-line ad-between" href="#admin/idea">${pages.idea}<b>${num(totals.stars)}</b></a><a href="#admin/polls" class="btn primary">${totals.activePolls ? t("К текущему опросу", "Active poll", "当前投票") : t("Управление опросами", "Manage polls", "管理投票")} →</a></section></div></div>`;
      const extraPanel=document.createElement("div");
      work.prepend(extraPanel);
      box.querySelector("[data-period]").append(work.querySelector(".ad-tools > .fr-line"));
      try{await overviewPanel(extraPanel,ctx,pages,days,true)}catch{
        extraPanel.textContent=t("Сводка устройств недоступна","Device summary unavailable","设备概览不可用");
      }
    } catch {
      if (signal.aborted) return;
      (box.querySelector("[data-work]")||box).innerHTML = `<p role="alert">${t("Не удалось загрузить панель", "Could not load dashboard", "无法加载面板")}</p><button class="btn" data-refresh>${t("Повторить", "Retry", "重试")}</button>`;
    } finally {
      box.removeAttribute("aria-busy");
    }
  }
  box.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-days],[data-refresh]");
      if (!b) return;
      if (b.dataset.days) days = Number(b.dataset.days);
      load();
    },
    { signal },
  );
  await load();
  if (!overview || signal.aborted) return;
  // Refresh just this panel, preserving the selected period and open table.
  const refresh=async()=>{
    const target=box.querySelector("[data-translation-report]");
    if (!target) return;
    try {
      const next=await get({view:"translation",days},signal);
      if (signal.aborted || !target.isConnected) return;
      const open=target.querySelector("details")?.open;
      target.innerHTML=translationCard(next,t,num,lang);
      if (open) target.querySelector("details")?.setAttribute("open","");
    } catch {
      const note=target.querySelector(".ai-columns small");
      if (note) note.textContent=t("Не удалось обновить данные","Could not refresh data","刷新失败");
    }
  };
  // Allow the server's quarter-hour job to finish before reading its snapshot.
  let timer;
  function schedule() {
    timer=setTimeout(()=>{
      if (!signal.aborted) { schedule(); refresh(); }
    },900000-(Date.now()-60000)%900000);
  }
  schedule();
  signal.addEventListener("abort",()=>clearTimeout(timer),{once:true});
}
