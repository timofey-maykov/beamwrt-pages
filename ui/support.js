import {catTrack,walkOnView} from "./fund-cat.js";
import {lookup as lookupModel} from "./model-catalog.js";
import { tribute } from "./tribute.js";
import { siteRoot, publicPath } from "./site-path.js";
const api = "https://api.beamwrt.cc/site/support";
async function request(admin, page = 1, body) {
  const r = await fetch(api + "?page=" + page + (admin ? "&admin=1" : ""), {
    credentials: admin ? "include" : "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!r.ok) throw Error();
  return r.json();
}
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const cash = (n, c, lang) =>
  (n / 100).toLocaleString(lang, { maximumFractionDigits: 2 }) +
  " " +
  (c === "EUR" ? "€" : "₽");
const total = (data, lang, all = false) =>
  data.totals
    .filter((r) => all || r.m)
    .map((r) => cash(all ? r.total : r.monthly, r.currency, lang))
    .join(" + ") || "0";
function goal(g, { t, lang, models }, small = false) {
  if (!g) return "";
  const pct = Math.min(100, Math.floor((100 * g.current) / g.target)),
    device = models.find((m) => m.name === g.model);
  const amount =
    cash(g.current, g.currency, lang) +
    " / " +
    cash(g.target, g.currency, lang);
  return `<div class="gs-goal"><div class="gs-pair"><b>${esc(g.title)}</b><strong>${pct}%</strong></div>
 ${small ? esc(g.model) : `<div class="gs-row"><div>${g.model ? "<b>" + esc(g.model) + "</b>" : ""}<div>${esc(g.description)}</div></div>${device?.art ? '<img width="138" alt="" src="' + siteRoot + "assets/" + esc(device.art) + '">' : ""}</div>`}
 <div class="gs-meter"><div style="width:${pct}%"></div></div><div class="gs-pair"><span>${amount}</span>${small ? "" : g.current >= g.target ? t("Цель достигнута", "Goal reached", "目标已达成") : t("Осталось ", "Remaining ", "还差 ") + cash(g.target - g.current, g.currency, lang)}</div></div>`;
}
function fundArt(fund, models) {
  if(fund.photo) return api.replace(/support$/,"file/")+encodeURIComponent(fund.photo);
  return lookupModel(fund.title)?.art
    || models?.find(device=>fund.title===device.name && device.art && /^[\w.-]+$/.test(device.art))?.art;
}

function fundImage(fund,models,compact=false) {
  let source=fundArt(fund,models);
  if(!source)return "";
  if(!source.startsWith("/")&&!source.startsWith("https://"))source=siteRoot+"assets/"+source;
  return `<img class="fund-device-image" src="${esc(source)}" alt="" width="${compact?96:232}" height="${compact?62:144}" loading="lazy" decoding="async">`;
}

function fundProgress(fund) {
  const received = fund.currency === "RUB" ? fund.rub : fund.eur;
  const known = (!fund.link || fund.link.startsWith("https://web.tribute.tg/d/")) &&
    Number.isFinite(received) && received >= 0 && fund.target > 0;
  const percent = known ? Math.min(100, 100 * received / fund.target) : null;
  return {received, percent, pct:Math.floor(percent)};
}

function homeProgress(f,t,lang) {
  const {received,percent,pct}=fundProgress(f);
  const goal=cash(f.target,f.currency,lang);
  if(percent===null)return `<div><strong>${esc(f.title)}</strong><small>${t("Цель сбора","Funding goal","筹款目标")} · ${goal}</small></div>`;
  const label=t("Собрано","Raised","已筹集");
  return `<div><strong>${t("Сбор на","Fund for","筹款")} ${esc(f.title)}</strong><small class="fund-total"><span>${label} · ${cash(received,f.currency,lang)} / ${goal}</span><b>${pct}%</b></small></div>
    ${catTrack(percent,label+" · "+esc(f.title))}`;
}

export async function summary(shadow, ctx) {
  const { lang, t, icon } = ctx;
  const box = document.createElement("div");
  box.className = "gs-summary";

  const featured=document.createElement("section");
  featured.className="home-funds wrap";
  featured.append(box);
  shadow.querySelector(".project-info").after(featured);
  const url = publicPath(lang, "support");
  const label = t("Развитие проекта", "Project development", "项目开发");
  function draw(d) {
    const funds=d?.modelFunds?.filter(f=>!f.closed)||[];
    featured.replaceChildren();
    featured.classList.toggle("with-goals",!!funds.length);
    const suggest=shadow.querySelector(".model-choice .suggest");
    if(suggest){
      suggest.parentElement.querySelectorAll(".planned").forEach(el=>el.remove());
      for(const f of funds.slice(0,2)){
        if(ctx.models.some(m=>m.name===f.title))continue;
        suggest.insertAdjacentHTML("beforebegin",`<a class="planned" href="${url}#support/model/${encodeURIComponent(f.topic)}">${fundImage(f,ctx.models,true)}<div><small>${t("Идёт сбор","Fundraising","筹款中")}</small><strong>${esc(f.title)}</strong>${t("В планах","Planned","计划中")}</div>${icon("chevron-right")}</a>`);
      }
    }
    if(funds.length)featured.innerHTML=`<h2>${t("Сборы на роутеры","Router funds","路由器筹款")}</h2><div class="home-fund-list">
      ${funds.map(f=>{
        const details=publicPath(lang,"support")+"#support/model/"+f.topic;
        return `<article>${fundImage(f,ctx.models,true)}${homeProgress(f,t,lang)}
          <a class="home-fund-detail" href="${details}">${t("О сборе","About this fund","筹款详情")}</a>
          <a class="btn primary" href="${f.link?esc(f.link):details}" ${f.link?'target="_blank" rel="noopener noreferrer"':""}>${t("Помочь с покупкой","Help buy this router","支持购买")}</a></article>`;
      }).join("")}</div>`;
    featured.append(box);
    if(funds.length)walkOnView(featured,ctx.signal);
    box.innerHTML = `<div><b>${icon("heart")} ${label}</b><span>${t("На разработку Beam WRT и работу сайта","For Beam WRT development and hosting","用于 Beam WRT 开发和网站运营")}</span><div>${d?.totals?.length ? t("В этом месяце", "This month", "本月") + " · " + total(d, lang) : t("Любая сумма","Any amount","金额不限")}</div></div>${goal(d?.goal, ctx, true)}<a class="btn give" href="${url}#support/general">${t("Поддержать", "Contribute", "支持项目")}</a>`;
  }
  draw();
  try {
    draw(await request(false));
  } catch {}
}
const error = (t) =>
  t("Не удалось загрузить данные", "Could not load data", "加载失败");
function pager(data, page, t) {
  return `<div class="gs-pages">${page > 1 ? '<button type="button" data-page="' + (page - 1) + '">' + t("← Назад", "← Back", "← 上一页") + "</button>" : ""}${data.more ? '<button type="button" data-page="' + (page + 1) + '">' + t("Ещё →", "More →", "下一页 →") + "</button>" : ""}</div>`;
}
function graph(series, unit) {
  const points = series.filter((x) => x.currency === unit);
  if (points.length < 2) return "";
  let sum = 0;
  const data = points.map((x) => [+x.day.slice(-2), (sum += x.amount)]);
  const path = data
    .map(([day, value]) =>
      [
        ((day - data[0][0]) * 490) / (data.at(-1)[0] - data[0][0]) + 5,
        76 - (70 * value) / sum,
      ].join(","),
    )
    .join(" ");
  return `<svg class="gs-plot" aria-hidden="true" viewBox="0 0 500 82" preserveAspectRatio="none"><defs><linearGradient id="gs-fill" x2="0" y2="1"><stop stop-color="#239aff" stop-opacity=".4"/><stop offset="1" stop-color="#239aff" stop-opacity="0"/></linearGradient></defs><polygon points="5,82 ${path} 495,82" fill="url(#gs-fill)"/><polyline points="${path}" stroke="currentColor" stroke-width="3" fill="none"/></svg>`;
}
function modelCard(fund, {t,lang,models}) {
  const code="BW-"+fund.topic;
  const {received,pct,percent}=fundProgress(fund);
  const title=t("Сбор на тестовый роутер","Test router fund","测试路由器筹款");
  const header=`<div class="fund-card-head">${fundImage(fund,models)}<div>
    <small>${title}</small><h3>${esc(fund.title)}</h3>
    <a href="#community/idea/${fund.topic}">${t("Заявка на поддержку","Support request","支持申请")} ↗</a>
  </div></div>`;
  if(fund.link){
    const webDonation=percent!==null;
    return `<article class="gs-card gs-model-fund" id="fund-${fund.topic}">
      ${header}
      <div class="gs-pair"><span>${t("Цель с комиссией","Goal including fees","含手续费的目标")}</span><strong>${cash(fund.target,fund.currency,lang)}</strong></div>
      <p>${t("На покупку роутера","Router budget","路由器预算")} · ${cash(fund.netAmount,fund.currency,lang)}</p>
      ${webDonation?`<div class="gs-pair"><span>${t("Собрано","Raised","已筹集")} · ${cash(received,fund.currency,lang)}</span><strong>${pct}%</strong></div>
      <progress value="${pct}" max="100" aria-label="${title}"></progress>`:""}
      ${fund.closed?`<p>${t("Сбор закрыт","Fund closed","筹款已关闭")}</p>`:
      `<a class="btn primary" href="${esc(fund.link)}" target="_blank" rel="noopener noreferrer">${t("Поддержать в Tribute","Support in Tribute","在 Tribute 支持")} ↗</a>
      ${webDonation?"":`<p><small>${t("Tribute показывает актуальный прогресс и итоговую сумму перед оплатой.","Tribute shows the live progress and the final amount before payment.","Tribute 会显示实时进度和付款前的最终金额。")}</small></p>`}`}
    </article>`;
  }
  return `<article class="gs-card gs-model-fund" id="fund-${fund.topic}">
  ${header}
  <div class="gs-pair"><b>${cash(received,fund.currency,lang)} / ${cash(fund.target,fund.currency,lang)}</b><b>${pct}%</b></div>
  <progress value="${pct}" max="100" aria-label="${title}"></progress>
  <small>${t("По валютам","By currency","按币种")} · ${cash(fund.rub,"RUB",lang)} · ${cash(fund.eur,"EUR",lang)}</small>
  ${fund.closed?t("<p>Сбор закрыт</p>","<p>Fund closed</p>","<p>筹款已关闭</p>"):`<label class="gs-fund-code">${t("Вставьте код в сообщение к платежу Tribute","Paste the code into the Tribute payment message","将代码粘贴到 Tribute 付款留言")}
    <input readonly value="${code}" aria-label="${t("Код сбора","Fund code","筹款代码")}" translate="no"></label>
  <div class="gs-pay">
    <a class="btn primary" href="${tribute.rub}" target="_blank" rel="noopener noreferrer" data-fund-copy="${code}">${t("Копировать и открыть Tribute · ₽","Copy and open Tribute · ₽","复制并打开 Tribute · ₽")}</a>
    <a class="btn" href="${tribute.eur}" target="_blank" rel="noopener noreferrer" data-fund-copy="${code}">${t("Копировать и открыть Tribute · €","Copy and open Tribute · €","复制并打开 Tribute · €")}</a>
  </div><small role="status"></small>`}</article>`;
}

function bindFundCodes(root,t) {
  for(const link of root.querySelectorAll("[data-fund-copy]")) {
    link.addEventListener("click",()=>{
      const card=link.closest(".gs-model-fund");
      const status=card.querySelector("[role=status]");
      navigator.clipboard?.writeText(link.dataset.fundCopy).then(()=>{
        status.textContent=t("Код скопирован. Вставьте его в сообщение к платежу.","Code copied. Paste it into the payment message.","已复制。请粘贴到付款留言。");
      }).catch(()=>{card.querySelector("input").select()});
    });
  }
}

export async function gifts(root, ctx) {
  const { lang, t, icon } = ctx;
  const el = document.createElement("section");
  el.className = "gs";
  root.prepend(el);
  let all = false;
  async function render(page) {
    try {
      const d = await request(false, page);

      const funds=d.modelFunds||[];
      const selected=Number(ctx.args?.[1]);
      const cards=funds.map(f=>modelCard(f,ctx)).join("");
      const actions = root.querySelector(".acts");
      if (actions && !el.contains(actions)) actions.hidden = true;
      el.innerHTML = `${cards?`<section class="gs-models"><h2>${t("Сборы на роутеры","Router funds","路由器筹款")}</h2><div class="gs-grid">${cards}</div></section>`:""}<section class="gs-general"><h2>${t("Общая поддержка Beam WRT","General Beam WRT support","Beam WRT 通用支持")}</h2><div class="gs-grid"><div class="gs-card"><div class="gs-pair"><b>${t("Собрано", "Raised", "已筹集")}</b><div class="gs-tabs"><button aria-pressed="${!all}">${t("За месяц", "This month", "本月")}</button><button aria-pressed="${all}">${t("За всё время", "All time", "全部")}</button></div></div><div class="gs-money"></div><div class="gs-count"></div><div class="gs-chart"></div></div>
 <div class="gs-card"><b class="gs-title">${icon(d.goal ? "target" : "heart")}${d.goal ? t("Цель сбора", "Funding goal", "筹款目标") : t("Поддержать разработку", "Support development", "支持开发")}</b>
 ${goal(d.goal, ctx) || "<p>" + t("Средства идут на развитие прошивки и тестирование новых устройств", "Help fund development and testing on new hardware", "用于固件开发和新设备测试") + "</p>"}
 <div class="gs-pay"><a class="btn primary" href="${tribute.rub}">Tribute · ${t("В рублях", "RUB", "卢布")} ₽</a><a class="btn" href="${tribute.eur}">Tribute · ${t("В евро", "EUR", "欧元")} €</a></div><a href="#docs/support/crypto">USDT · ETH · SOL · BTC ↗</a></div></div></section>
 ${d.gifts.length ? `<h2>${t("Спасибо за поддержку", "Thank you for your support", "感谢支持")}</h2><div class="gs-card">${d.gifts.map((x) => `<div class="gs-donor"><span>${esc(Array.from(x.nickname)[0] || "♡")}</span><b>${esc(x.nickname) || t("Анонимно", "Anonymous", "匿名")}</b><div>${esc(x.message)}</div><strong>${x.amount ? cash(x.amount, x.currency, lang) : t("Сумма скрыта", "Private amount", "金额保密")}</strong><time>${new Date(x.day + "T12:00Z").toLocaleDateString(lang, { day: "numeric", month: "short", timeZone: "UTC" })}</time></div>`).join("")}</div>${pager(d, page, t)}` : ""}
 <small>${icon("lock-keyhole")}${t("Имена, суммы отдельных переводов и комментарии публикуем только с разрешения отправителей", "Individual details are published only with permission", "仅经捐赠者同意才公开个人信息、金额和留言")}</small>`;
      bindFundCodes(el,t);
      if(page===1&&ctx.args?.[0]==="general")el.querySelector(".gs-general")?.scrollIntoView({block:"start"});
      if(page===1&&ctx.args?.[0]==="model")el.querySelector("#fund-"+selected)?.scrollIntoView({block:"start"});
      const update = () => {
        if (!d.totals.length) {
          el.querySelector(".gs-tabs").remove();
          const empty = el.querySelector(".gs-money");
          empty.style.fontSize = "1.5rem";
          empty.textContent = t("Пока нет данных", "No data yet", "暂无数据");
          el.querySelector(".gs-count").textContent = t(
            "Здесь появятся итоги после первого подтверждённого перевода",
            "Totals will appear after the first confirmed donation",
            "首笔捐赠确认后将显示总额",
          );
          return;
        }
        el.querySelector(".gs-money").textContent = total(d, lang, all);
        el.querySelector(".gs-count").textContent =
          t("Переводов", "Transfers", "捐赠笔数") +
          " · " +
          d.totals.reduce((n, r) => n + (all ? r.n : r.m), 0);
        el.querySelectorAll(".gs-tabs button").forEach((b, i) => {
          b.setAttribute("aria-pressed", String(!!i === all));
          b.onclick = () => {
            all = !!i;
            update();
          };
        });
        el.querySelector(".gs-chart").innerHTML = all
          ? ""
          : ["RUB", "EUR"]
              .map((unit) => {
                const svg = graph(d.series, unit);
                return svg
                  ? `<small>${t("Публичные переводы за месяц", "Public donations this month", "本月公开捐赠")} · ${unit}</small>${svg}`
                  : "";
              })
              .join("");
      };
      update();
      el.querySelectorAll("[data-page]").forEach(
        (b) => (b.onclick = () => render(+b.dataset.page)),
      );
    } catch {
      if (!el.children.length) el.textContent = error(t);
    }
  }
  await render(1);
}
export async function manage(root, ctx) {
  const { lang, t, models } = ctx;
  const amount = (name, label, positive = false) =>
    `<label>${label}<input name="${name}" type="number" step="0.01" min="${positive ? "0.01" : "0"}" max="100000000" required value="0"></label>`;
  const unit = `<label>${t("Валюта", "Currency", "货币")}<select name="currency"><option value="RUB">₽ RUB</option><option value="EUR">€ EUR</option></select></label>`;
  const field = (name, label, n) =>
    `<label>${label}<input name="${name}" maxlength="${n}"></label>`;
  const check = (name, label) =>
    `<label><input name="${name}" type="checkbox"> ${label}</label>`;
  const save = t("Сохранить", "Save", "保存"),
    edit = t("Изменить", "Edit", "编辑"),
    remove = t("Удалить", "Delete", "删除");
  const failed = t(
    "Не удалось сохранить, проверьте данные и доступ",
    "Could not save, check fields and permissions",
    "保存失败，请检查输入和权限",
  );
  root.classList.add("gs");
  async function load(page = 1, notice = "") {
    let d;
    try {
      d = await request(true, page);
    } catch {
      root.textContent = error(t);
      return;
    }
    const choices = new Set(
      [...models.map((x) => x.name), ...d.models, d.goal?.model].filter(
        Boolean,
      ),
    );
    const funds=d.modelFunds||[];
    const options=funds.map(f=>`<option value="${f.topic}">${esc(f.title)}${f.target?"":" · "+t("черновик","draft","草稿")}</option>`).join("");
    const giftOptions=funds.filter(f=>f.target).map(f=>`<option value="${f.topic}">${esc(f.title)}</option>`).join("");
    root.innerHTML = `<div class="gs-pair"><p role="status">${notice}</p><a href="#support">${t("Открыть страницу", "View page", "查看页面")} ↗</a></div>
 ${options?`<form class="gs-card gs-model-admin" data-model-fund><h3>${t("Сборы на роутеры","Router funds","路由器筹款")}</h3>
 <label>${t("Заявка на модель","Model request","设备申请")}<select name="topic">${options}</select></label>
 ${unit}${amount("target",t("Нужно собрать","Target","目标金额"),true)}
 ${check("active",t("Принимать переводы на эту модель","Accept donations for this model","为该设备接收捐赠"))}
 <label>${t("Ссылка Tribute","Tribute link","Tribute 链接")}<input name="link" type="url" maxlength="100" placeholder="https://web.tribute.tg/d/…"></label>
 <div data-net hidden>${amount("netAmount",t("На покупку после комиссии","Router budget after fees","扣除手续费后的路由器预算"),true)}</div>
 <p data-fund-status></p><button class="btn primary">${save}</button>
 </form>`:""}
 <div class="gs-grid"><form class="gs-card" data-goal><h3>${t("Цель сбора", "Funding goal", "筹款目标")}</h3>
 ${check("active", t("Показывать цель на сайте", "Show goal publicly", "公开目标"))}
 ${field("title", t("Название", "Title", "标题"), 80)}
 ${field("description", t("Описание", "Description", "说明"), 160)}
 <label>${t("Модель роутера", "Router model", "路由器型号")}<select name="model"><option value="">${t("Без привязки к модели", "No model", "不指定型号")}</option>${[...choices].map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></label>
 ${unit}${amount("target", t("Нужно собрать", "Target", "目标金额"))}${amount("current", t("Начальная сумма", "Starting amount", "起始金额"))}
 <label>${t("Автоматически учитывать переводы с", "Include donations starting on", "自动计入捐赠的起始日期")}<input type="date" name="since" value="${d.goal?.since ?? (d.goal ? "" : d.today)}"></label>
 <small>${t("К начальной сумме прибавятся переводы в валюте цели с указанного дня по Москве. Для ручного учёта очистите дату.", "Matching donations from that date (Moscow time) are added to the starting amount. Clear the date for manual tracking.", "从该日（莫斯科时间）起计入同币种捐赠。清空日期可手动记录。")}</small>
 ${d.goal?.since ? `<b>${t("Сейчас собрано", "Raised", "已筹集")} · ${cash(d.goal.current + d.goal.received, d.goal.currency, lang)}</b>` : ""}
 <button class="btn primary">${save}</button></form>
 <form class="gs-card" data-gift><h3>${t("Учёт переводов", "Record donations", "记录捐赠")}</h3>
 <small>${t("Внесите подтверждённый перевод вручную, в общий итог он попадёт сразу", "Enter a confirmed payment manually. Totals update immediately.", "手动录入已确认的捐赠，立即计入总额")}</small>
 <label>${t("Дата", "Date", "日期")}<input type="date" required name="day" value="${d.today}" max="${d.today}"></label>
 ${unit}${amount("amount", t("Сумма", "Amount", "金额"), true)}
 ${check("listed", t("Отправитель разрешил публикацию отмеченных данных", "Sender approved publication of the selected details", "捐赠者已同意公开所选资料"))}
 <fieldset hidden disabled>${field("nickname", t("Публичный ник, пусто для анонимного перевода", "Public nickname, leave blank for anonymous", "公开昵称，留空为匿名"), 38)}
 ${field("message", t("Публичный комментарий", "Public comment", "公开留言"), 160)}
 ${check("showAmount", t("Показать сумму", "Show amount", "显示金额"))}</fieldset>
 <button class="btn primary">${t("Добавить перевод", "Add payment", "添加捐赠")}</button><button type="reset" hidden>${t("Отменить", "Cancel", "取消")}</button></form></div>
 <details class="gs-card gs-tribute"><summary>Tribute · ${d.tribute ? (d.tribute.last_seen ? t("Получен перевод", "Donation received", "已收到捐赠") + " · " + new Date(d.tribute.last_seen * 1000).toLocaleString(lang) : t("Ключ сохранён, ждём первый перевод", "Key saved, awaiting first payment", "密钥已保存，等待首笔捐赠")) : t("Подключить автоучёт", "Connect automatic tracking", "连接自动记录")}</summary>
 ${
   d.relay
     ? `<p>${t("Автоучёт через LumenHop. Учитываются только переводы Beam WRT, без имён и комментариев. Менять адрес уведомлений в Tribute не нужно.", "Automatic tracking via LumenHop. Only Beam WRT donations are included, without names or comments. Keep the Tribute webhook unchanged.", "通过 LumenHop 自动记录，仅统计 Beam WRT 捐赠，不包括姓名和留言。请保留现有 Tribute 通知地址。")}</p>`
     : `<p>${t("В кабинете автора Tribute откройте настройки API, укажите адрес для уведомлений и сохраните ключ здесь. Засчитываем только новые донаты Beam WRT, без имён и комментариев.", "Set the webhook URL in Tribute creator API settings and save the key here. Only new Beam WRT donations are counted, without names or comments.", "在 Tribute 创作者 API 设置中填写通知地址，在此保存密钥。仅计入新增的 Beam WRT 捐赠，不包含姓名和留言。")}</p>
 <code>${api}/tribute</code>
 <form data-tribute><label>${t("Ключ API Tribute", "Tribute API key", "Tribute API 密钥")}<input name="key" autocomplete="off" type="password" required minlength="16" maxlength="512"></label><button class="btn primary">${save}</button>
 ${d.tribute ? `<button type="button" data-disconnect>${t("Отключить", "Disconnect", "断开")}</button>` : ""}</form>`
 }</details>
 <h3>${t("Все переводы", "All donations", "所有捐赠")} · ${total(d, lang, true)}</h3>
 ${d.gifts.map((x, i) => `<div class="gs-entry"><span>${x.imported ? "Tribute · " : ""}${x.day} · ${cash(x.amount, x.currency, lang)} · ${x.listed ? esc(x.nickname) || t("Анонимно", "Anonymous", "匿名") : t("Только в итогах", "Totals only", "仅计入总额")}</span><button type="button" data-edit="${i}">${edit}</button><button type="button" data-remove="${i}">${remove}</button>${giftOptions?`<form data-assign="${i}"><label>${t("Назначение","Fund","用途")}<select name="topic"><option value="">${t("Общий донат","General donation","普通捐赠")}</option>${giftOptions}</select></label><button class="btn">${t("Привязать","Assign","分配")}</button></form>`:""}</div>`).join("")}
 ${pager(d, page, t)}`;
    const goalForm = root.querySelector("[data-goal]"),
      gift = root.querySelector("[data-gift]");
    const controls = (f) => f.elements;
    function fill(form, values) {
      for (const [k, v] of Object.entries(values)) {
        const input = controls(form).namedItem(k);
        if (!input) continue;
        if (input.type === "checkbox") input.checked = !!v;
        else input.value = input.type === "number" ? v / 100 : v;
      }
    }
    fill(goalForm, d.goal || {});
    function requirements() {
      controls(goalForm).title.required = controls(goalForm).active.checked;
      controls(goalForm).target.min = controls(goalForm).active.checked
        ? "0.01"
        : "0";
    }
    controls(goalForm).active.onchange = requirements;
    requirements();
    function privacy() {
      const f = gift.querySelector("fieldset");
      f.hidden = f.disabled = !controls(gift).listed.checked;
    }
    controls(gift).listed.onchange = privacy;
    let id = crypto.randomUUID(),
      busy = false;
    async function submit(data) {
      if (busy) return;
      busy = true;
      try {
        await request(true, 1, data);
        await load(
          data.action === "remove" && d.gifts.length === 1
            ? Math.max(1, page - 1)
            : page,
          t("Сохранено", "Saved", "已保存"),
        );
      } catch {
        root.querySelector("[role=status]").textContent = failed;
      } finally {
        busy = false;
      }
    }
    const modelForm=root.querySelector("[data-model-fund]");
    if(modelForm){
      function syncCheckout(){
        const hasLink=!!modelForm.elements.link.value.trim();
        modelForm.querySelector("[data-net]").hidden=!hasLink;
        const net=modelForm.elements.netAmount;
        net.disabled=!hasLink;
        net.max=modelForm.elements.target.value;
      }
      function selectFund(){
        const fund=funds.find(f=>String(f.topic)===modelForm.elements.topic.value);
        fill(modelForm,{currency:fund.currency||"RUB",target:fund.target||0,active:!!fund.target&&!fund.closed,link:fund.link||"",netAmount:fund.netAmount||0});
        modelForm.querySelector("[data-fund-status]").textContent= t("Собрано","Raised","已筹集")+" · "+cash(fund.rub,"RUB",lang)+" · "+cash(fund.eur,"EUR",lang)+(fund.link?"":" · BW-"+fund.topic);
        syncCheckout();
      }
      modelForm.elements.topic.onchange=selectFund;
      modelForm.elements.link.oninput=syncCheckout;
      modelForm.elements.target.oninput=syncCheckout;
      modelForm.onsubmit=event=>{
        event.preventDefault();
        const d=Object.fromEntries(new FormData(modelForm));
        submit({action:"modelFund",topic:Number(d.topic),currency:d.currency,target:Math.round(Number(d.target)*100),active:d.active==="on",link:d.link.trim(),netAmount:Math.round(Number(d.netAmount)*100)||null});
      };
      selectFund();
    }
    for(const form of root.querySelectorAll("[data-assign]")){
      const gift=d.gifts[Number(form.dataset.assign)];
      form.elements.topic.value=String(gift.fund||"");
      form.onsubmit=event=>{
        event.preventDefault();
        submit({action:"assignFund",id:gift.id,topic:Number(form.elements.topic.value)||null});
      };
    }
    const provider = root.querySelector("[data-tribute]");
    if (provider)
      provider.onsubmit = (e) => {
        e.preventDefault();
        const key = provider.elements.namedItem("key").value.trim();
        provider.reset();
        submit({ action: "tribute", key });
      };
    if (provider && d.tribute)
      provider.querySelector("[data-disconnect]").onclick = () => {
        if (
          confirm(
            t(
              "Отключить автоучёт Tribute?",
              "Disconnect Tribute?",
              "断开 Tribute？",
            ),
          )
        )
          submit({ action: "disconnect" });
      };
    for (const f of [goalForm, gift])
      f.onsubmit = (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(f));
        for (const k of ["current", "target", "amount"])
          if (k in data) data[k] = Math.round(Number(data[k]) * 100);
        for (const k of ["active", "listed", "showAmount"])
          data[k] = data[k] === "on";
        submit(
          f === gift
            ? { ...data, action: "gift", id }
            : { ...data, action: "goal" },
        );
      };
    gift.onreset = () => {
      id = crypto.randomUUID();
      gift.querySelector("[type=reset]").hidden = true;
      gift.querySelector(".primary").textContent = t(
        "Добавить перевод",
        "Add payment",
        "添加捐赠",
      );
      queueMicrotask(privacy);
    };
    root.querySelectorAll("[data-edit]").forEach(
      (b) =>
        (b.onclick = () => {
          const x = d.gifts[+b.dataset.edit];
          id = x.id;
          fill(gift, { ...x, showAmount: x.show_amount });
          privacy();
          gift.querySelector("[type=reset]").hidden = false;
          gift.querySelector(".primary").textContent = save;
          gift.scrollIntoView({ block: "center" });
        }),
    );
    root.querySelectorAll("[data-remove]").forEach(
      (b) =>
        (b.onclick = () => {
          if (
            confirm(
              t(
                "Удалить запись из статистики?",
                "Remove this donation from statistics?",
                "从统计中删除此条记录？",
              ),
            )
          )
            submit({ action: "remove", id: d.gifts[+b.dataset.remove].id });
        }),
    );
    root
      .querySelectorAll("[data-page]")
      .forEach((b) => (b.onclick = () => load(+b.dataset.page)));
  }
  await load();
}
