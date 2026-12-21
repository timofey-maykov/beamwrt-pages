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
function translationCard(data,t,num) {
  const title=t("Автоперевод","Automatic translation","自动翻译");
  if (!data) return `<section class="fr-card"><h3>${title}</h3>${t("Статистика недоступна","Statistics unavailable","统计暂不可用")}</section>`;
  const {limit,used,remaining,hits,fresh}=data;
  const total=hits+fresh;
  const pct=(part,whole)=>num(Math.round(part/whole*1000)/10)+"%";
  const row=(label,value)=>`<div class="fr-line ad-between"><span>${label}</span><b>${value}</b></div>`;
  return `<section class="fr-card ad-translation">
    <h3>${title}</h3>
    <small>${t("Сегодня · сброс в 00:00 UTC","Today · resets at 00:00 UTC","今日 · UTC 00:00 重置")}</small>
    <div class="fr-line ad-between"><strong>${pct(used,limit)}</strong><span>${num(used)} / ${num(limit)} Neurons</span></div>
    <progress value="${used}" max="${limit}" aria-label="${t("Использовано за сутки","Daily usage","今日已用")}"></progress>
    ${row(t("Осталось","Remaining","剩余"),num(remaining)+" Neurons")}
    <div class="ad-cache">
      ${row(t("Из кеша сервера","Server cache hits","服务器缓存命中"),num(hits)+(total?" · "+pct(hits,total):""))}
      ${row(t("Новых переводов","New translations","新翻译"),num(fresh))}
    </div>
    <small>${t("Расход по оценке Beam WRT, кеш не тратит лимит","Estimated by Beam WRT. Cache hits use no quota.","用量由 Beam WRT 估算，缓存命中不消耗额度。")}</small>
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
<div class="ad-grid"><div>
<section class="fr-card"><h3>${t("Темы и ответы по дням", "Posts per day", "每日发帖")}</h3>
<div class="ad-bars">${bars}</div><div class="fr-line ad-between"><small>${dayLabel(today - days + 1)}</small><small>UTC</small><small>${dayLabel(today)}</small></div>
<small>${t("Считаем открытые публикации участников, включая прежние гостевые сообщения, просмотры не отслеживаем", "Visible member posts and earlier guest posts, no page tracking", "统计公开帖子，包括以前的访客帖子，不跟踪浏览量。")}</small></section>
<section class="fr-card"><h3>${t("Последние сообщения", "Recent posts", "最新发帖")}</h3>${latest.map((e) => `<a class="ad-event" href="#admin/${e.kind}/${e.topic}"><small>${e.reply ? t("Ответ", "Reply", "回复") : pages[e.kind]} · ${new Date(e.created * 1000).toLocaleString(lang, { dateStyle: "short", timeStyle: "short" })}</small><b>${esc(e.title)} ↗</b></a>`).join("") || t("За этот период сообщений нет", "No posts in this period", "这段时间没有帖子")}</section></div>
<div>${translationCard(data.translation,t,num)}<section class="fr-card ad-installs"><h3>${t("Активные установки", "Active installations", "活跃安装")}</h3><strong>${num(counts.active)}</strong><small>${t("Добровольные отчёты за 30 дней, каждую установку учитываем один раз", "Voluntary reports over 30 days, each installation counted once.", "最近 30 天自愿上报，每次安装只计一次。")}</small>${breakdown(t("Версии", "Versions", "版本"), counts.versions)}${breakdown(t("Модели", "Models", "型号"), counts.models)}</section>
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
}
