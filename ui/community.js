import {pictures} from "./pictures.js";
import {discussionUI} from "./discussions.js";
import {openInbox} from "./inbox.js";
import {keyPanel} from "./profile-keys.js";
import {translator} from "./translation.js";
import {patchList,liveUpdates} from "./forum-live.js";
import {modal,reputation} from "./moderation.js";
import {alertPanel} from "./alerts.js";
import {portrait, showAuthor, editAuthor} from "./forum-profile.js";
import {pollView} from "./polls.js";
import {pager, bindPages, reading} from "./forum-pages.js";
import { voterId, forumRead } from "./forum-read.js";
import { media, reactions, uploadFiles } from "./media.js";
import { passwordPanel } from "./password.js";
import { post } from "./member.js";
import { socialPanel, methods } from "./social.js";
import { memberPanel } from "./member.js";
import {publicBundles} from "./fixes.js";
import { attach } from "./editor.js";
import { format, activityPreview } from "./bb.js";
import { panel } from "./owner.js";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export async function community(
  root,
  { t, lang, signal, args, icon, device, manage = false },
) {
  const tabs = {
    talk: t("Обсуждения", "Discussions", "讨论"),
    idea: t("Идеи", "Ideas", "建议"),
    polls: t("Опросы", "Polls", "投票"),
  };
  const statuses = {
    open: t("На обсуждении", "Open", "讨论中"),
    doing: t("В работе", "In progress", "进行中"),
    done: t("Готово", "Done", "已完成"),
    closed: t("Закрыто", "Closed", "已关闭"),
  };
  const labels = {
    devices: t("Новые модели", "More devices", "更多设备"),
    builder: t("Своя сборка", "Custom firmware", "自定义固件"),
    monitor: t("Мониторинг", "Monitoring", "监控"),
    mesh: "Mesh Wi-Fi",
    vpn: "VPN",
    mobile: t("Мобильный интерфейс", "Mobile UI", "移动界面"),
  };
  const kind = Object.hasOwn(tabs, args[0]) ? args[0] : !manage&&!args[0]?"talk":"idea",
    key = Number(args[1]) || 0,
    poll = kind === "polls",
    idea = kind === "idea",
    path = (manage ? "#admin/" : "#community/") + kind;
  const talk = !manage && kind==="talk" ? discussionUI({t,icon,esc,lang,signal}) : null;
  let handle = null;
  let authors = new Map();
  root.addEventListener("click", e=>{
    const name=e.target.closest("[data-person]")?.dataset.person;
    if(name && authors.has(name)) showAuthor(authors.get(name),t);
  },{signal});
  const watchText = watching => watching?t("Отписаться","Unfollow","取消关注"):t("Подписаться","Follow topic","关注主题");
  function toolbar(data){
    const bar=$(".watch-topic");
    if(!bar)return;
    const watching=!!data.watching;
    const tools=[
      ["watch","bell",watchText(watching)],
      ["settings","settings-2",t("Настроить уведомления","Notification settings","通知设置")],
      ["moderate","shield-check",t("Управление темой","Manage topic","管理主题")],
      ["reload","refresh-cw",t("Обновить","Refresh","刷新")]
    ];
    const html=tools.map(([action,glyph,label])=>{
      const attr=`title="${label}" aria-label="${label}"`;
      if(action==="moderate"&&(!data.moderate||data.muted))return "";
      if(["watch","settings"].includes(action)&&(!handle||data.thread.hidden))return "";
      if(action==="settings")return `<a href="#community/profile/alerts" ${attr}>${icon(glyph)}</a>`;
      return `<button type="button" data-act="${action}" ${attr} ${action==="watch"?`aria-pressed="${watching}"`:""}>${icon(glyph)}</button>`;
    }).join("");
    if(bar.dataset.state!==html){bar.innerHTML=html;bar.dataset.state=html}
  }
  const draftKey = "beam-draft:" + kind + ":" + key + ":" + manage;
  let people = [];
  const mount = (form) =>
    attach(
      form,
      { t, icon },
      draftKey + ":" + (handle || "guest"),
      people,
      !!handle,
    );
  let threadData, rights={};
  const heading = poll
    ? t(
        "Выберите один вариант, голос можно поменять",
        "Pick one option, you can change your vote",
        "单选，可改票",
      )
    : idea
      ? t(
          "Предложите улучшение или поддержите идеи других пользователей",
          "Suggest an improvement or support other ideas",
          "提出建议或支持他人的想法",
        )
      : t(
          "Задайте вопрос или поделитесь своим опытом",
          "Ask a question or share your setup",
          "提出问题或分享经验",
        );
  const create = poll
    ? t("Новый опрос", "New poll", "新投票")
    : idea
      ? t("Предложить идею", "Suggest an idea", "提出建议")
      : t("Начать обсуждение", "Start discussion", "发起讨论");
  const size = key ? 30 : poll ? 5 : 15;
  const listPage = args[1] === "page" && /^\d{1,7}$/.test(args[2]) ? Math.max(1, Number(args[2])) : 1;
  let stopReading;
  let id,
    offset = key && /^\d{1,7}$/.test(args[2]) ? Number(args[2]) : (listPage - 1) * size,
    busy = false,
    admin = false;
  id = voterId();
  root.innerHTML = `<section class="forum"><div data-member></div><div data-owner class="fr-line fr-meta"></div>
  ${manage ? "" : `<details class="bb-history"><summary>${t("Мои сообщения и упоминания", "My posts and mentions", "我的帖子与提及")}</summary><div class="fr-line"></div><small></small><section></section></details>`}
 <div class="fr-line"><nav ${manage ? "hidden" : ""}>${Object.entries(tabs)
   .map(
     ([k, v]) =>
       `<a href="#community/${k}" ${k === kind ? 'aria-current="page"' : ""}>${v}</a>`,
   )
   .join(
     "",
   )}</nav><button data-act="reload">↻ ${t("Обновить", "Refresh", "刷新")}</button></div>
 <div class="fr-line"><p>${manage && poll ? t("Результаты и архив опросов", "Poll results and archive", "投票结果和存档") : heading}</p><button class="btn primary" data-act="new" hidden>＋ ${create}</button></div>
 <div data-join class="fr-line" hidden><span>${t("Чтобы писать и голосовать, войдите в профиль", "Sign in to post and vote", "请登录后发帖和投票")}</span><button class="btn" type="button">${t("Войти", "Sign in", "登录")}</button></div>
 <div data-compose></div>
 ${!key && !poll ? `<form data-filter class="fr-line"><input name="search" type="search" maxlength="90" aria-label="${t("Поиск", "Search", "搜索")}" placeholder="${t("Поиск по темам", "Search topics", "搜索话题")}"><select aria-label="${t("Статус", "Status", "状态")}" name="status"><option value="">${t("Все статусы", "All statuses", "所有状态")}</option>${options("")}</select>${idea ? `<select aria-label="${t("Порядок", "Sort", "排序")}" name="sort"><option value="">${t("Сначала новые", "Newest", "最新")}</option><option value="top">${t("По голосам", "Most votes", "票数")}</option></select>` : ""}${manage ? `<select name="visibility" aria-label="${t("Видимость", "Visibility", "可见性")}"><option value="">${t("Все темы", "All topics", "全部主题")}</option><option value="hidden">${t("Скрытые и удалённые", "Hidden and deleted", "隐藏和已删除")}</option></select>` : ""}<button class="btn">${t("Найти", "Search", "搜索")}</button></form>` : ""}
 <p role="status"></p><div data-list></div>
 </section>`;
  const $ = (q) => root.querySelector(q),
    list = $("[data-list]"),
    note = $("[role=status]"),
    filter = $("[data-filter]"),
    compose = $("[data-compose]");
  const owner = $("[data-owner]");
  const bulletin=document.createElement("aside");
  const stable=device?.history?.find(item=>item.version===device.version);
  if(talk && !manage && !key && !offset && stable){
    bulletin.className="release-brief";
    const title=document.createElement("a"),notes=document.createElement("p"),fixes=document.createElement("a");
    title.href="#releases";
    title.textContent=t("Вышла Beam WRT","Beam WRT release","Beam WRT 发布")+" "+stable.version+" ↗";
    notes.textContent=stable.notes[lang];
    fixes.href="#fixes/@"+stable.version;
    fixes.textContent=t("Исправления для","Fixes for","修复目录")+" "+stable.version+" →";
    bulletin.append(title,notes);
    const bundles=publicBundles(stable.version);
    if(bundles.length){
      const list=document.createElement("ul");
      for(const f of bundles){
        const li=document.createElement("li");
        li.textContent=t(...f.title)+" · "+f.version.split("-").at(-1);
        list.append(li);
      }
      bulletin.append(list);
    }
    bulletin.append(fixes);
    list.before(bulletin);
  }

  if(talk&&filter)talk.filters(filter,new URLSearchParams(args[3]).get("category"));
  if (filter && args[1] === "page") {
    const values = new URLSearchParams(args[3]);
    for (const field of filter.elements)
      if (field.name && values.has(field.name)) field.value = values.get(field.name).slice(0,90);
  }
  const pageUrl = n => {
    if (key) return path + "/" + key + "/" + (n-1)*size;
    const params = new URLSearchParams();
    if (filter) for (const [k,v] of new FormData(filter)) if(v) params.set(k,v);
    return path + (n===1 && !params.size ? "" : "/page/" + n + (params.size ? "/" + encodeURIComponent(params.toString()) : ""));
  };
  function resetPage() {
    offset = 0;
    window.history.replaceState(null,"",pageUrl(1));
    execute();
  }
  function resume(row) {
    if (manage || key || !row.latest) return "";
    const last = reading(handle, row.id).last();
    const base = path + "/" + row.id + "/0/";
    const read = last ? `<a class="pg-last" href="${base}${last}">${t("Последнее прочитанное","Last read","上次阅读")}</a>` : "";
    const next = last < row.latest ? `<a class="pg-new" href="${base}${last}/unread">${t("Первое непрочитанное","First unread","首条未读")} ↓</a>` : "";
    return read + next;
  }

  function options(current) {
    return Object.entries(statuses)
      .filter(([k]) => idea || ["open", "closed"].includes(k))
      .map(
        ([k, v]) =>
          `<option value="${k}" ${current === k ? "selected" : ""}>${v}</option>`,
      )
      .join("");
  }
  const button = (action, label, n = "", extra = "") =>
    `<button type="button" data-act="${action}" data-key="${n}" ${extra}>${label}</button>`;
  const privacy = t(
    "Сообщение и файлы видны всем, перед отправкой уберите пароли и личные данные",
    "Posts are public, keep passwords and personal data private",
    "内容公开，请勿发布密码或个人信息",
  );
  function editor(reply = false) {
    const title = t("Заголовок", "Title", "标题"),
      body = t("Сообщение", "Message", "正文");
    return `<form class="fr-card" data-editor="${reply ? "reply" : "new"}"><strong>${reply ? t("Ваш ответ", "Your reply", "回复") : create}</strong>
 ${reply ? "" : `<label>${title}<input required name="title" minlength="5" maxlength="100"></label>`}
 <label>${body}<textarea required name="body" rows="4" minlength="${reply ? 1 : 5}" maxlength="2000"></textarea></label>
 <small>${privacy}</small>
 <div class="fr-line"><button class="btn primary">${t("Опубликовать", "Publish", "发布")}</button>${reply ? "" : button("cancel", t("Отмена", "Cancel", "取消"))}</div></form>`;
  }
  let lastPhoto;
  function attachment(){
    if (!key || list.querySelector("[data-editor] :focus")) return;
    const visible = node=>{
      const rect=node.getBoundingClientRect();
      return rect.bottom>0 && rect.top<innerHeight;
    };
    if (lastPhoto?.isConnected && visible(lastPhoto)) return lastPhoto;
    if (window.scrollY>0) return Array.from(list.querySelectorAll("a[data-picture]")).find(visible);
  }
  const translation = manage ? null : translator({lang,t,signal,list,attachment,onTitle(id,value){
    if(key && id===threadData?.id && !signal.aborted) document.title=value+" · "+tabs[kind]+" · Beam WRT";
  }});
  const renderTranslationBody = (node,text) => {
    const html = format(text,t("Спойлер", "Spoiler", "剧透"));
    if (node.innerHTML!==html) node.innerHTML = html;
  };
  const translationControls = '<div class="translation-controls"><small data-translation-note hidden></small><button type="button" data-original-toggle hidden></button></div>';
  function translationRows(container) {
    if (!translation) return [];
    if (poll) return [...container.querySelectorAll("[data-poll-translation]")].map(node=>{
      const id = Number(node.dataset.pollTranslation);
      const row = rows.find(p=>p.id===id);
      const fields = {question:row.title};
      if (id!==1) row.options.forEach((value,i)=>{ fields["option"+i]=value; });
      return {node,id,fields};
    });
    const source = new Map(key ? [["t"+key,threadData],...rows.map(r=>["r"+r.id,r])] : rows.map(r=>["t"+r.id,r]));
    return [...container.querySelectorAll("[data-translation]")].flatMap(node=>{
      if (node.dataset.signature) {
        const person = authors.get(node.dataset.signature);
        return person?.signature ? [{node,id:person.handle,fields:{signature:person.signature}}] : [];
      }
      const row = source.get(node.dataset.entry);
      if (!row) return [];
      const reply = node.dataset.entry.startsWith("r");
      return [{node,id:row.id,title:reply?"":row.title,body:row.body,field:reply?"reply":"body",renderBody:renderTranslationBody}];
    });
  }
  function card(row, reply = false, index = 0) {
    const by = row.admin
      ? "itnitro · " + t("Автор проекта", "Maintainer", "项目作者")
      : /^[a-f0-9]{8}$/.test(row.author)
        ? t("Гость", "Guest", "访客") + " · " + esc(row.author)
        : esc(row.author);
    const person = !manage && !row.hidden && authors.get(row.admin ? "itnitro" : row.author);
    const initial = row.admin
      ? "B"
      : String(row.author || "?")[0].toUpperCase();
    const avatar = manage
      ? ""
      : (person ? `<button type="button" data-person="${esc(person.handle)}" aria-label="${esc(person.handle)}"` : '<span aria-hidden="true"') +
        ' class="author-chip chip-' +
        (String(row.author || "a").charCodeAt(0) % 5) +
        '">' +
        (person?.avatar ? `<img alt="" width="40" height="40" src="data:image/jpeg;base64,${esc(person.avatar)}">` : esc(initial)) +
        (person ? "</button>" : "</span>");
    const name=row.admin?"itnitro":row.author;
    const writable=key&&handle&&!row.hidden&&!threadData.hidden&&threadData.status!=="closed"&&!rights.muted;
    const rid=reply?row.id:0;
    const control=admin||key&&rights.moderate&&!rights.muted;
    const controls=` ${control && !reply ? `<select aria-label="${t("Изменить статус", "Change status", "修改状态")}" data-status="${row.id}">${admin?options(row.status):Object.keys(statuses).filter(k=>["open","closed",row.status].includes(k)).map(k=>`<option value="${k}" ${k===row.status?"selected":""}>${statuses[k]}</option>`).join("")}</select>` : ""}
 ${control&&row.hidden!==2&&(row.canDelete??(admin||!row.admin)) ? button("hide", row.hidden ? t("Вернуть", "Restore", "恢复") : t("Скрыть", "Hide", "隐藏"), row.id, `data-reply="${reply}" data-value="${!row.hidden}"`) : ""}
 ${control&&(row.canDelete??admin)?button(row.hidden===2?"restorePost":"deletePost",row.hidden===2?t("Восстановить","Restore","恢复"):t("Удалить","Delete","删除"),row.id,`data-reply="${reply}"`):""}
`;
    if(talk&&!key&&!row.hidden)return talk.summary(row,handle,authors,resume,translationControls+`<div class="fr-line">${controls}</div>`,statuses[row.status],format(row.body,t("Спойлер","Spoiler","剧透")));
    const nick=person ? `<button type="button" class="person-link" data-person="${esc(person.handle)}">${by}</button>` : `<span>${by}</span>`;
    const rep=key&&row.karma!=null&&!row.hidden?`<span class="rep">${t("Карма","Karma","声望")} ${row.karma} ${writable&&name!==handle?[-1,1].map(v=>button("karma",v>0?"＋":"−",rid,`aria-label="${v>0?t("Повысить карму","Upvote","赞同"):t("Понизить карму","Downvote","反对")} ${esc(name)}" aria-pressed="${v===row.rating}" data-value="${v===row.rating?0:v}"`)).join(""):""}</span>`:"";
    const side=key&&!manage&&!row.hidden;
    const guest=/^[a-f0-9]{8}$/.test(name);
    const role=row.admin?t("Автор проекта","Maintainer","项目作者"):person?.moderator?t("Модератор","Moderator","版主"):guest?t("Гость","Guest","访客"):t("Участник","Member","成员");
    const authorName=esc(name);
    const rail=side?`<aside class="post-author" aria-label="${authorName}">
      ${avatar}
      <div class="author-identity">
        ${person?`<button type="button" class="person-link" data-person="${esc(name)}">${authorName}</button>`:authorName}
        <span class="author-role ${row.admin||person?.moderator?"staff":""}">${role}</span>
      </div>
      <div class="author-stats">
        ${Number.isInteger(person?.posts)?`<span>${t("Сообщения","Posts","帖子")} <b>${person.posts.toLocaleString(lang)}</b></span>`:""}
        ${person?.joined?`<span class="author-date">${t("Регистрация","Joined","注册")} <b>${new Date(person.joined*1000).toLocaleDateString(lang,{timeZone:"UTC"})}</b></span>`:""}
        ${rep}
      </div>
      ${person?.city?`<span class="author-field">${esc(person.city)}</span>`:""}
      ${person?.gear?`<span class="author-field author-gear">${esc(person.gear)}</span>`:""}
      ${talk&&handle&&name!==handle&&!guest&&!threadData.hidden?`<button class="talk-dm" type="button" data-dm="${esc(name)}">${icon("send")}${t("Написать ЛС","Message","发私信")}</button>`:""}
    </aside>`:"";
    return `<article class="fr-card" data-entry="${reply?"r":"t"}${row.id}" data-post="${reply ? row.id : 0}" ${translation && !row.hidden && !threadData?.hidden ? "data-translation" : ""} ${row.hidden ? 'data-hidden="yes"' : ""}>
 ${side?rail+'<section class="post-main">':avatar}<div class="fr-line fr-meta">${row.hidden===2?t("Удалено", "Deleted", "已删除"):row.hidden ? t("Скрыто","Hidden","已隐藏") : ""}${reply ? "" : `<span class="fr-tag" data-state="${row.status}">${statuses[row.status]}</span>`}${side?"":nick}<time>${new Date(row.created * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })}</time>${key ? `<a class="pg-post" title="${t("Ссылка на сообщение","Link to post","帖子链接")}" href="#community/${kind}/${key}/${reply ? offset : 0}/${reply ? row.id : 0}">#${reply ? offset+index+2 : 1}</a>` : ""}</div>
 ${reply ? "" : `<h3><a data-translation-title href="${path}/${row.id}">${esc(row.title)}</a></h3>`}
 ${talk&&key&&!reply&&!row.hidden?`<div class="talk-meta">${esc(talk.categories[row.category]||talk.categories.general)}${row.device?" · "+esc(row.device):""}
 ${row.solution?`<a class="answer-ok" href="${path}/${key}/0/${row.solution}">✓ ${t("Перейти к решению","Go to solution","查看解决方案")}</a>`:""}</div>
 ${row.diagnostics?`<details><summary>${t("Установленные исправления","Installed fixes","已安装修复")}</summary>${esc(row.diagnostics)}</details>`:""}`:""}
 ${talk&&reply&&row.id===threadData.solution?`<b class="answer-ok">✓ ${t("Решение","Solution","解决方案")}</b>`:""}
 <div data-translation-body class="bb-text ${key ? "" : "fr-preview"}">${format(row.body, t("Спойлер", "Spoiler", "剧透"))}</div>
 ${translation && !row.hidden && !threadData?.hidden ? translationControls : ""}
 ${key && person?.signature && !threadData.hidden ? `<div data-translation data-signature="${esc(person.handle)}"><p class="post-signature" data-translation-field="signature">${esc(person.signature)}</p>${translationControls}</div>` : ""}
 ${key && !row.hidden && !threadData.hidden ? media(row, reply ? row.id : 0, t, !handle || threadData.status === "closed", esc) : ""}
 <div class="fr-line">
 ${!reply && idea && (manage || !handle) ? `<span>${t("Голосов", "Votes", "票数")} · ${row.score}</span>` : !reply && idea ? button("star", (row.mine ? "✓ " : "↑ ") + row.score + " · " + (row.mine ? t("Поддержано", "Supported", "已支持") : t("Поддержать", "Support", "支持")), row.id, `aria-pressed="${!!row.mine}" ${row.status === "closed" ? "disabled" : ""}`) : ""}
 ${!reply && !key ? `<a href="${path}/${row.id}">${t("Ответы", "Replies", "回复")} · ${row.comments} ↗</a>${resume(row)}` : ""}
 ${handle && key && !row.hidden && threadData.status !== "closed" && !threadData.hidden ? button("quote", "❝ " + t("Цитировать", "Quote", "引用"), row.id, 'data-reply="' + reply + '"') + button("mention", "@ " + t("Упомянуть", "Mention", "提及"), row.id, 'data-reply="' + reply + '"') : ""}
 ${talk&&key&&!reply&&control&&!row.hidden&&(admin||row.category!=="news")?button("moveTopic",t("Перенести тему","Move topic","移动话题"),key):""}
 ${talk&&key&&!reply&&control&&!row.hidden?button("pin",row.pinned?t("Открепить","Unpin","取消置顶"):t("Закрепить","Pin","置顶"),key):""}
 ${talk&&reply&&!row.hidden&&!threadData.hidden&&!rights.muted&&handle&&(control||handle===threadData.author)?button("solve",threadData.solution===row.id?t("Снять отметку","Unmark solution","取消采纳"):t("Отметить решением","Mark as solution","采纳回复"),row.id):""}
 ${row.edited?`<small>${t("Изменено","Edited","已编辑")}${row.editedBy?" "+esc(row.editedBy):""} · ${new Date(row.edited*1000).toLocaleString(lang)}</small>`:""}
 ${!side?rep:""}
 ${handle&&key&&!manage&&!row.hidden&&!row.admin&&name!==handle?button("report",t("Пожаловаться","Report","举报"),rid):""}
 ${key&&(row.canEdit??(writable&&name===handle))?button("edit",t("Изменить","Edit","编辑"),rid):""}
 ${key&&control&&!row.admin&&row.karma!=null&&name!==handle?button("moderate",t("Модерация","Moderate","管理"),rid):""}
 ${controls}
 </div>${side?"</section>":""}</article>`;
  }
  const ballots = poll ? pollView({t,esc,labels}) : null;
  if (poll) list.classList.add("poll-list");
  async function api(payload, retry = true) {
    if (!manage && ["list", "detail", "polls"].includes(payload.action))
      return forumRead({ ...payload, id }, signal);
    if (payload.files?.length) {
      const {files,...post}=payload;
      const editor=root.querySelector('[data-editor="'+payload.action+'"]').forumEditor;
      return uploadFiles(editor.media,files,{id,manage,asMember:handle},signal,
        uploads=>api({...post,uploads},false));
    }
    const res = await fetch("https://api.beamwrt.cc/site/community", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id, manage, asMember:handle, ...payload }),
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(
          manage && ["list", "detail", "polls"].includes(payload.action)
            ? 4000
            : 15000,
        ),
      ]),
    }).catch((err) => {
      if (
        !signal.aborted &&
        retry &&
        ["list", "detail", "polls"].includes(payload.action)
      )
        return null;
      throw err;
    });
    if (!res) return api(payload, false);
    if (res.status === 401) location.reload();
    if (manage && res.status === 403) location.reload();
    if (!res.ok) throw Error(String(res.status));
    return res.json();
  }
  const join = $("[data-join]");
  join.querySelector("button").onclick = () =>
    document.querySelector("#account")?.click();
  let rows = [];
  // Keep only the public first page's titles, never post content or identity.
  const recentKey = "beam:recent:" + kind;
  function forgetRecent() {
    try {
      sessionStorage.removeItem(recentKey);
    } catch {}
  }
  function restoreRecent() {
    try {
      const snapshot = JSON.parse(sessionStorage.getItem(recentKey));
      if (!snapshot) return;
      const age = Date.now() - snapshot.time;
      if (!(age >= 0 && age < 90000)) return forgetRecent();
      const titles = snapshot.titles.filter(
        (r) =>
          Number.isSafeInteger(r.id) && r.id > 0 && typeof r.title === "string",
      );
      list.innerHTML =
        titles
          .map(
            (r) =>
              `<article class="fr-card"><h3><a href="${path}/${r.id}">${esc(r.title)}</a></h3></article>`,
          )
          .join("") ||
        `<div class="fr-card">${idea ? t("Пока нет идей", "No ideas yet", "暂无想法") : t("Пока нет тем", "No topics yet", "暂无讨论")}</div>`;
      list.dataset.recent = "true";
    } catch {
      forgetRecent();
    }
  }
  let generation = 0;
  async function execute(payload, recovered, silent=false) {
    if (busy || signal.aborted) return;
    const current = ++generation;
    busy = true;
    if (payload) forgetRecent();
    if(!silent&&!payload)note.textContent = list.dataset.recent
      ? t(
          "Обновляем недавний список…",
          "Refreshing recent list…",
          "正在更新最近列表…",
        )
      : t("Загрузка…", "Loading…", "加载中…");
    let saved = false, posted=0;
    try {
      if (payload) {
        const result = await api(payload);
        if(signal.aborted)return;
        saved = true;
        if (["new", "reply"].includes(payload.action))
          root
            .querySelector('[data-editor="' + payload.action + '"]')
            ?.forumEditor?.clear();
        if (payload.action === "reply" && result.id) {
          posted=result.id;
        }
        if (payload.action === "new") {
          location.hash = path + "/" + result.id;
          return;
        }
        if(payload.action==="editPoll")compose.replaceChildren();
        if (payload.action === "publish") {
          compose.innerHTML = "";
          offset = 0;
          window.history.replaceState(null,"",path);
        }
      }
      const f = filter ? Object.fromEntries(new FormData(filter)) : {};
      bulletin.hidden=Boolean(f.search||f.status||f.model||f.view||f.visibility||f.sort||
        f.category&&f.category!=="news");
      const data =
        recovered ||
        (await api({
          action: poll ? "polls" : key ? "detail" : "list",
          kind,
          key,
          offset,
          ...(posted ? {anchor:posted} : key && !payload && /^\d+$/.test(args[3])
            ? { [args[4] === "unread" ? "after" : "anchor"]: Number(args[3]) } : {}),
          ...(talk&&filter?talk.query(f,handle):{}),
          search: f.search,
          status: f.status,
          hiddenOnly: f.visibility === "hidden",
          top: f.sort === "top",
        }));
      if (signal.aborted) return;
      if (data.recovery) {
        data.recovery.then((result) => {
          if (signal.aborted || current !== generation) return;
          if (result.data) execute(null, result.data);
          else
            note.textContent = t(
              "Доступно только чтение, для входа нажмите «Обновить»",
              "Read only, select Refresh to reconnect",
              "当前只读，请刷新重试",
            );
        });
        if (handle || manage) {
          note.textContent = t(
            "Повторное подключение…",
            "Reconnecting…",
            "重新连接中…",
          );
          return;
        }
      }
      if(talk)talk.update(data,filter);
      rights=data;
      admin = data.admin;
      handle = data.handle || null;
      if (!manage && !data.recovery) {
        confirmed = true;
        showLogin(admin, handle);
      }

      authors = new Map((data.profiles || []).map(person=>[person.handle,person]));
      rows = data.rows;
      if(talk&&filter){
        talk.state(filter,handle);
        try{sessionStorage.setItem("beam-talk-return",pageUrl(1+offset/size))}catch{}
      }
      if (key && Number.isSafeInteger(data.offset)) offset = data.offset;
      if (!key && offset && !rows.length) {
        location.replace(pageUrl(1));
        return;
      }
      if (admin || manage) forgetRecent();
      else if (
        !profile &&
        !key &&
        !poll &&
        !offset &&
        !f.search &&
        !f.status &&
        !f.visibility &&
        f.sort !== "top"
      ) {
        const titles = rows
          .filter((r) => !r.hidden)
          .map(({ id, title }) => ({ id, title }));
        try {
          sessionStorage.setItem(
            recentKey,
            JSON.stringify({ time: Date.now(), titles }),
          );
        } catch {
          forgetRecent();
        }
      }
      delete list.dataset.recent;
      if (manage && !admin) {
        location.reload();
        return;
      }

      $('[data-act="new"]').hidden = !handle || !!key || (!admin && (poll || talk && f.category==="news"));
      join.hidden = poll || !!handle || manage || !!data.recovery;
      if (!handle) compose.replaceChildren();
      const previous = $('[data-editor="reply"]');
      const draft = previous?.querySelector("textarea")?.value;
      let html = "";
      if (poll) html = ballots.render(rows,{admin,manage,handle,offset});
      else if (key) {
        const thread = (threadData = data.thread);
        if(!manage)document.title=thread.title+" · "+tabs[kind]+" · Beam WRT";
        people = [
          ...new Set([
            thread.admin ? "itnitro" : thread.author,
            ...(data.participants || []),
            ...rows
              .filter((r) => !r.hidden)
              .map((r) => (r.admin ? "itnitro" : r.author)),
          ]),
        ];
        if (thread.kind !== kind) {
          location.hash =
            (manage ? "#admin/" : "#community/") + thread.kind + "/" + key;
          return;
        }
        toolbar(data);
        html =
          (manage ? `<a href="${path}">← ${tabs[kind]}</a>` : "") +
          (data.muted?`<p role="status">${t("Публикации ограничены, подробности в профиле","Posting restricted, see your profile","发言受限，请查看个人资料")}</p>`:"")+
          card(thread) +
          `<h3>${t("Ответы", "Replies", "回复")}</h3>` +
          rows.map((r,i) => card(r, true, i)).join("");
        if (!data.muted && handle && thread.status !== "closed" && !thread.hidden)
          html += editor(true);
      } else html = rows.map((r) => card(r)).join("");
      const pages = pager(t,data.total || 0,offset,size,pageUrl);
      stopReading?.();
      const prior = ballots?.snapshot(list);
      const markup = pages +
        (html ||
          `<div class="fr-card">${offset || f.search || f.status || f.visibility ? t("Ничего не найдено", "No results", "没有结果") : idea ? t("Пока нет идей, предложите первую", "Start by suggesting an idea", "提出第一个建议") : t("Начните обсуждение, здесь пока нет тем", "No topics yet, start the first one", "暂无讨论，欢迎发起话题")}</div>`) +
        pages;
      if(!poll&&!manage)patchList(list,markup,handle,container=>{
        for (const {node,id,title,body,field,renderBody,fields} of translationRows(container))
          translation.apply(node,id,title,body,field,renderBody,fields);
      });
      else {
        list.innerHTML=markup;
        if (translation) for (const {node,id,fields} of translationRows(list))
          translation.apply(node,id,"","",null,null,fields);
      }
      translation?.observe(translationRows(list));
      ballots?.animate(list,prior);
      if(poll&&!manage){
        const archive=list.querySelector(".poll-archive");
        const active=list.querySelector(".ballot");
        if(archive&&active){
          const jump=document.createElement("button");
          jump.type="button";
          jump.className="past-jump";
          jump.textContent=t("К завершённым опросам","Past polls","查看过往投票")+" ↓";
          jump.onclick=()=>{archive.scrollIntoView({block:"center"});archive.querySelector("summary")?.focus({preventScroll:true})};
          active.querySelector(".poll-foot").append(jump);
        }
      }
      bindPages(list,pageUrl);
      if(talk&&filter&&!silent&&!payload){
        try{
          const pos=JSON.parse(sessionStorage.getItem("beam-talk-scroll"));
          if(pos?.url===pageUrl(1+offset/size)){
            sessionStorage.removeItem("beam-talk-scroll");
            if(!signal.aborted)window.scrollTo(0,pos.y);
          }
        }catch{}
      }
      if (key && !data.recovery) stopReading = reading(handle,key).watch(list,signal);
      if (
        draft &&
        payload?.action !== "reply" &&
        $('[data-editor="reply"] textarea')
      )
        $('[data-editor="reply"] textarea').value = draft;
      const next = list.querySelector("[data-editor=reply]");
      if(talk&&key)$(".talk-quick").hidden=!next;
      if (
        next &&
        previous &&
        previous.dataset.author === (handle || "") &&
        payload?.action !== "reply"
      ) {
        if(next!==previous)next.replaceWith(previous);
      } else if (next && next!==previous) {
        next.dataset.author = handle || "";
        mount(next);
      }
      if (!silent && (posted || (!payload && key && /^\d+$/.test(args[3])))) {
        const focus = data.focus || (args[4] === "unread" ? 0 : Number(args[3]));
        if (focus && !data.recovery) {
          window.history.replaceState(null,"",pageUrl(1+offset/size)+"/"+focus);
          args[3]=String(focus);
          args[4]="";
        }
        const target = list.querySelector('[data-post="' + focus + '"]');
        target?.classList.add("bb-target");
        target?.scrollIntoView({ block: "center" });
      }
      if(!silent)note.textContent = data.recovery
        ? t("Проверяем вход…", "Checking sign-in…", "正在检查登录状态…")
        : saved
          ? payload?.action === "vote" ? t("Голос учтён","Vote saved","已投票") : t("Сохранено", "Saved", "已保存")
          : "";
    } catch (e) {
      if (list.dataset.recent && !payload) {
        note.textContent = t(
          "Показан недавний список, не удалось получить свежие данные. Нажмите «Обновить»",
          "Showing recent list, refresh failed. Select Refresh",
          "当前显示最近列表，更新失败，请点击刷新",
        );
        return;
      }
      note.textContent = saved
        ? t(
            "Сохранено, обновите список",
            "Saved, refresh list",
            "已保存，请刷新",
          )
        : e.message === "409" && payload?.action==="restorePost" ? t("Обновите список и проверьте, нет ли другой заявки на ту же модель","Refresh and check for another request for this model","请刷新列表并检查同型号申请")
        : e.message === "409" && poll ? t("Опрос изменился или появились голоса. Обновите список и откройте опрос заново","Poll or votes changed. Refresh and reopen the poll.","投票已变化，请刷新后重试")
        : e.message === "403" ? t("Действие недоступно, проверьте ограничения в профиле","Action unavailable, check restrictions in your profile","操作不可用，请查看个人资料中的限制")
        : e.message === "timeout"
          ? t(
              "Список не загрузился, нажмите «Обновить»",
              "The list didn’t load, select Refresh",
              "加载失败，请点击刷新",
            )
          : e.message === "507"
            ? t(
                "Лимит вложений исчерпан, уберите файлы или попробуйте позже",
                "File quota reached, remove files or retry later",
                "文件配额已满",
              )
            : e.message === "upload" ? t("Загрузка прервалась, проверьте соединение и повторите отправку","Upload interrupted, check your connection and retry","上传中断，请检查连接并重试")
            : e.message === "400" && payload?.files
              ? t(
                  "Проверьте формат и содержимое файлов",
                  "Check file format and content",
                  "检查文件格式和内容",
                )
              : e.message === "429"
                ? t(
                    "Слишком часто, подождите минуту",
                    "Please wait a minute",
                    "请等待一分钟",
                  )
                : e.message === "404"
                  ? t("Тема недоступна", "Topic unavailable", "主题不可用")
                  : t(
                      "Не удалось выполнить запрос, проверьте данные и обновите страницу",
                      "Request failed, check your input and refresh",
                      "请求失败，请检查输入并刷新",
                    );
      if (payload?.files && !saved) {
        const status = root.querySelector('[data-editor="'+payload.action+'"] .bb-access [role=status]');
        if (status) status.textContent=note.textContent;
      }
    } finally {
      busy = false;
    }
  }
  root.addEventListener(
    "submit",
    (e) => {
      const form = e.target;
      if (!form.matches("[data-editor],[data-filter]")) return;
      e.preventDefault();
      if (form === filter) {
        return resetPage();
      }
      const d = Object.fromEntries(new FormData(form)),
        action = form.dataset.editor;
      if (action === "publish" || action==="editPoll") {
        delete d.option;
        d.options = new FormData(form).getAll("option")
          .map((x) => x.trim());

        if (
          d.options.length < 2 ||
          d.options.length > 8 ||
          d.options.some((o) => !o || o.length > 80) ||
          new Set(d.options.map((o) => o.toLowerCase())).size !==
            d.options.length
        ) {
          note.textContent = t(
            "Нужно от 2 до 8 разных вариантов, до 80 символов каждый",
            "Use 2 to 8 distinct options up to 80 characters",
            "需要 2 至 8 个不同选项，每项最多 80 字符",
          );
          return;
        }
      }
      if (
        action === "publish" &&
        !confirm(
          t(
            "Опубликовать опрос и завершить текущее голосование, если оно идёт?",
            "Publish this poll and end any active vote?",
            "发布投票并结束当前投票？",
          ),
        )
      )
        return;
      if(!d.diagnostics)delete d.preview;
      if(action==="new"&&talk&&!d.device)delete d.device;
      const files = form.forumEditor?.media.files;
      if (files?.length) d.files = files;
      if(action==="editPoll")return execute({...d,action,kind,key:Number(form.dataset.poll),version:form.dataset.version});
      execute({ ...d, action, kind, key });
    },
    { signal },
  );
  root.addEventListener(
    "change",
    (e) => {
      if (e.target.dataset.status)
        execute({
          action: "status",
          status: e.target.value,
          key: +e.target.dataset.status,
        });
      else if (!talk && filter?.contains(e.target) && e.target.matches("select")) {
        resetPage();
      }
    },
    { signal },
  );
  root.addEventListener(
    "click",
    (e) => {
      const photo=e.target.closest("a.bb-file[data-picture]");
      if(photo && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey){
        e.preventDefault();
        lastPhoto=photo;
        const links=Array.from(root.querySelectorAll("a.bb-file[data-picture]"));
        pictures(links.map(a=>({url:a.href,name:a.querySelector("span").textContent,
          size:a.querySelector("small").textContent})),links.indexOf(photo),t,signal);
        return;
      }
      const peer=e.target.closest("[data-dm]")?.dataset.dm;
      if(peer&&handle&&peer!==handle)return openInbox(t,peer);
      const b = e.target.closest("[data-act]");
      if (!b || busy) return;
      const { act, value, reply, option } = b.dataset,
        n = +b.dataset.key;
      if(act==="createSection"||act==="moveTopic")
        return talk.dialog(act,threadData,admin,api,()=>{forgetRecent();execute()});
      if(act==="pin")return execute({action:act,key,value:!threadData.pinned});
      if(act==="solve")return execute({action:act,key,rid:threadData.solution===n?0:n});
      if(act==="report")return import("./reports.js").then(({reportDialog})=>{if(!signal.aborted)reportDialog({api,t,key,rid:n,signal})});
      if(act==="karma")return execute({action:act,key,rid:n,value:+value});
      if(act==="edit"||act==="moderate"){
        const post=n?rows.find(r=>r.id===n):threadData;
        return modal({t,lang,signal,icon},{api,admin,handle,key,kind,staff:admin||rights.moderate,scopes:rights.scopes,target:b.dataset.key?post.author:"",refresh:()=>{forgetRecent();execute()}},act==="edit"?post:null,n);
      }
      if (act === "watch") {
        const value=b.getAttribute("aria-pressed")!=="true";
        b.disabled=true;
        api({action:"watch",key,value}).then(()=>{
          b.setAttribute("aria-pressed",String(value));
          b.title=watchText(value);b.setAttribute("aria-label",b.title);
          rights.watching=value;generation++;delete b.parentElement.dataset.state;
          note.textContent="";
        }).catch(()=>{note.textContent=t("Не удалось изменить подписку","Could not update subscription","无法更改关注状态")})
          .finally(()=>{b.disabled=false});
        return;
      }
      if (act === "react") {
        const group = b.closest(".bb-react");
        if (group.getAttribute("aria-busy") === "true") return;
        group.setAttribute("aria-busy", "true");
        api({
          action: "react",
          key,
          rid: n,
          emoji:
            b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.emoji,
        })
          .then((result) => {
            generation++;
            const entry=n?rows.find(r=>r.id===n):threadData;
            if(entry)entry.reactions=result.reactions;
            group.innerHTML = reactions(result, n, t, false);
            note.textContent = "";
          })
          .catch((e) => {
            note.textContent =
              e.message === "429"
                ? t("Подождите минуту", "Wait a minute", "请稍后再试")
                : t(
                    "Не удалось сохранить реакцию",
                    "Reaction failed",
                    "操作失败",
                  );
          })
          .finally(() => group.removeAttribute("aria-busy"));
        return;
      }
      if(["editPoll","deletePoll","restorePoll"].includes(act)){
        const item=rows.find(r=>r.id===n);
        if(!item?.editVersion)return;
        if(compose.firstChild&&!confirm(t("Закрыть редактор без сохранения?","Discard unsaved changes?","放弃未保存的更改？")))return;
        if(act==="editPoll"){
          ballots.compose(compose,item);
          compose.querySelector("input").focus();
          compose.scrollIntoView({block:"center"});
          return;
        }
        if(act==="deletePoll"&&!confirm(t("Удалить опрос? Голоса сохранятся, опрос можно вернуть в архив.","Delete this poll? Votes are kept and the poll can be restored to the archive.","删除此投票？票数将保留，可恢复到归档。")))return;
        compose.replaceChildren();
        return execute({action:act,key:n,version:item.editVersion});
      }
      if (act === "new") {
        if(compose.querySelector('[data-editor="editPoll"]')){
          if(!confirm(t("Закрыть редактор без сохранения?","Discard unsaved changes?","放弃未保存的更改？")))return;
          compose.replaceChildren();
        }
        if (!compose.firstChild) {
          if (poll) ballots.compose(compose);
          else {
            compose.innerHTML = editor();
            mount(compose.querySelector("form"));
            if(talk)import("./help-topics.js").then(m=>{const form=compose.querySelector("form");if(form)m.duplicates(form,t,signal)});
            talk?.devices(compose.querySelector("form"),handle,admin,filter?.elements.category.value);
          }
        }
        compose.querySelector("input").focus();
        return;
      }
      if (act === "mention") {
        const original =
          reply === "true" ? rows.find((r) => r.id === n) : threadData;
        if (original)
          list
            .querySelector("form")
            ?.forumEditor?.mention(
              original.admin ? "itnitro" : original.author,
            );
        return;
      }
      if (act === "quote") {
        const original =
          reply === "true" ? rows.find((r) => r.id === n) : threadData;
        if (original)
          list
            .querySelector("form")
            ?.forumEditor?.quote(
              original.body,
              original.admin
                ? "itnitro · " + t("Автор проекта", "Maintainer", "项目作者")
                : original.author,
            );
        return;
      }
      if (act === "cancel") {
        compose.querySelector("form")?.forumEditor?.clear();
        compose.innerHTML = "";
        return;
      }

      if (
        act === "close" &&
        !confirm(t("Завершить опрос?", "Close poll?", "结束投票？"))
      )
        return;
      if (act === "join-poll") return document.querySelector("#account")?.click();
      if (act === "pick") return ballots.pick(b);
      if (act === "vote")
        return execute({
          action: act,
          key: n,
          choice: rows.find((r) => r.id === n).options[option],
        });
      if (act === "star")
        return execute({
          action: act,
          key: n,
          value: b.getAttribute("aria-pressed") !== "true",
        });
      if(act==="deletePost"&&!confirm(reply==="true"
        ?t("Удалить ответ? Его можно будет восстановить.","Delete this reply? You can restore it later.","删除回复？之后可恢复。")
        :t("Удалить тему вместе с ответами? Её можно будет восстановить.","Delete this topic and its replies? You can restore it later.","删除主题及其回复？之后可恢复。")))return;
      if (["hide","close","deletePost","restorePost"].includes(act))
        return execute({
          action: act,
          key: n,
          value: value === "true",
          reply: reply === "true",
        });
      execute();
    },
    { signal },
  );
  const profile = !manage && args[0] === "profile";
  const alertsPage = profile && args[1] === "alerts";
  if (!manage) {
    const forum = $(".forum");
    forum.classList.add("commons");
    if (key) forum.classList.add("thread-view");
    if (profile) forum.classList.add("account-view");
    const rail = document.createElement("aside");
    rail.className = "forum-rail";
    const nav = $(".forum nav"),
      top = nav.parentNode;
    const glyphs = {
      idea: "M9 18h6M10 22h4M8 15C1 8 7 2 12 2s11 6 4 13",
      talk: "M3 4h18v13H9l-6 4zM8 9h8M8 13h4",
      polls: "M4 20V9m8 11V4m8 16v-7",
      profile: "M5 20v-2a7 5 0 0114 0v2M12 3a4 4 0 100 8 4 4 0 000-8",
    };
    const glyph = (id) =>
      '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      glyphs[id] +
      '"/></svg>';
    for (const a of nav.querySelectorAll("a"))
      a.insertAdjacentHTML("afterbegin", glyph(a.hash.split("/")[1]));
    nav.setAttribute(
      "aria-label",
      t("Разделы сообщества", "Community sections", "社区栏目"),
    );
    const activity = document.createElement("a");
    activity.href = "#community/profile";
    activity.className = "my-feed";
    activity.innerHTML =
      glyph("profile") + t("Моя активность", "My activity", "我的动态");
    const notifications = document.createElement("a");
    notifications.href = "#community/profile/alerts";
    notifications.className = "notice-nav";
    notifications.innerHTML = icon("bell") + t("Уведомления","Notifications","通知");
    nav.append(activity,notifications);
    const hero=document.createElement("div");
    hero.className="community-title";
    hero.innerHTML=`<svg aria-hidden="true" viewBox="0 0 500 180" preserveAspectRatio="none" fill="none">
      ${Array.from({length:26},(_,i)=>`<path d="M-5 ${65+i*3} C130 ${198-i*4} 280 ${-120+i*7} 510 ${106+i*2}" stroke="${i%3?"#338eff":"#40cafa"}" opacity=".23"/>`).join("")}</svg>
      <h1>${t("Сообщество","Community","社区")}</h1>`;
    rail.append(hero,nav);
    forum.prepend(rail);

    const line = top.nextElementSibling;
    line.classList.add("topic-head");
    line.querySelector("p").textContent = tabs[kind];
    line.append($("[data-act=reload]"));
    top.remove();
    if (key) {
      line.querySelector("p").hidden = true;
      line.querySelector("[data-act=reload]").remove();
      line.insertAdjacentHTML("beforeend",'<div class="watch-topic"></div>');
      line.insertAdjacentHTML("afterbegin", `<a href="${path}">← ${tabs[kind]}</a>`);
    }
    if (filter) {
      filter.querySelector("input").autocomplete = "off";
      filter.querySelector("button").classList.add("run-search");
    }
    const area = document.createElement("div");
    area.className = "topic-area";
    for (const child of [...forum.children])
      if (child !== rail) area.append(child);
    forum.append(area);
    if(!profile){
      forum.classList.add(talk?"talk-board":idea?"ideas-board":"polls-board");
      if(!new URL(location.href).searchParams.has("login")){
        $("[data-member]").hidden=true;
        owner.hidden=true;
      }
      document.title=tabs[kind]+" · Beam WRT";
    }
    if(!profile&&!talk&&!key){
      line.querySelector("p").hidden=true;
      const refresh=line.querySelector("[data-act=reload]");
      refresh.setAttribute("aria-label",refresh.textContent);
      refresh.innerHTML=icon("refresh-cw");
      line.insertAdjacentHTML("afterbegin",`<span class="board-intro">${idea?t("Предлагайте улучшения и поддерживайте идеи участников","Suggest improvements and support other ideas","提出改进建议，支持其他用户的想法"):t("Выбирайте, что добавить в Beam WRT","Help decide what comes next for Beam WRT","投票决定 Beam WRT 的下一步")}</span>`);
      if(idea){
        const search=filter.elements.search, status=filter.elements.status;
        search.placeholder=t("Поиск по идеям","Search ideas","搜索建议");
        status.hidden=true;
        const tabs=document.createElement("div");
        tabs.className="idea-states";
        for(const option of status.options){
          const btn=document.createElement("button");
          btn.type="button";
          btn.textContent=option.value?option.textContent:t("Все","All","全部");
          btn.setAttribute("aria-pressed",String(option.selected));
          btn.onclick=()=>{
            status.value=option.value;
            for(const item of tabs.children)item.setAttribute("aria-pressed",String(item===btn));
            resetPage();
          };
          tabs.append(btn);
        }
        filter.append(tabs);
      }
    }
    if(talk){
      if(!key){
        list.addEventListener("click",e=>{
          if(e.target.closest('a[href^="#community/talk/"]')){
            try{sessionStorage.setItem("beam-talk-scroll",JSON.stringify({url:pageUrl(1+offset/size),y:window.scrollY}))}catch{}
          }
        });
        line.querySelector("p").hidden=true;
        const newBtn=line.querySelector("[data-act=new]");
        newBtn.textContent="＋ "+t("Новая тема","New topic","新话题");
        const refresh=line.querySelector("[data-act=reload]");
        refresh.setAttribute("aria-label",refresh.textContent);
        refresh.innerHTML=icon("refresh-cw");
      }else{
        let previous;try{previous=sessionStorage.getItem("beam-talk-return")}catch{}
        if(previous?.startsWith("#community/talk/page/"))line.querySelector("a").href=previous;
        const quick=document.createElement("button");
        quick.className="talk-quick";
        quick.textContent=t("Быстрый ответ","Quick reply","快速回复");
        quick.onclick=()=>{const form=$("[data-editor=reply]");form?.scrollIntoView({block:"center"});form?.querySelector(".bb-write:not([hidden]),textarea:not([hidden])")?.focus()};
        line.append(quick);
      }
    }
    if(!profile){
      area.append($(".bb-history"));
      if(!key){
        hero.append($('[data-act="new"]'),$('[data-act="reload"]'));
        if(talk)line.remove();
      }
    }else{
      nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
      (alertsPage ? notifications : activity).setAttribute("aria-current","page");
    }
  }
  const memberBox = $("[data-member]");
  if (alertsPage) {
    // Keep existing bell, inbox and bookmarked links on a separate screen.
    $(".topic-area").replaceChildren(memberBox);
    const title=t("Уведомления и подписки","Notifications and subscriptions","通知与关注");
    document.title=title+" · Beam WRT";
    memberBox.setAttribute("aria-label",title);
    memberBox.textContent=t("Загрузка…","Loading…","加载中…");
    try {
      const info=await methods() || await api({action:"history",section:"mine"});
      if(signal.aborted)return;
      handle=info.handle || (info.owner || info.admin ? "itnitro" : null);
      memberBox.replaceChildren();
      if(handle)alertPanel(memberBox,{api,t,lang,icon,signal});
      else {
        const login=document.createElement("button");
        login.className="btn primary";
        login.textContent=t("Войти, чтобы увидеть уведомления","Sign in to view notifications","登录以查看通知");
        login.onclick=()=>document.querySelector("#account")?.click();
        memberBox.classList.add("account-guest");
        memberBox.append(login);
      }
    } catch {
      if(!signal.aborted)memberBox.textContent=t("Не удалось загрузить уведомления, обновите страницу","Could not load notifications, reload the page","无法加载通知，请刷新页面");
    }
    return;
  }
  let rendered,
    confirmed = false;
  function showLogin(isAdmin, username, info) {
    if (manage || signal.aborted) return;
    // A signed-in forum response also works when the methods lookup was delayed.
    const account = document.querySelector("#account");
    if (username && account?.origin === location.origin && account.querySelector("b")) {
      const label = t("Профиль","Profile","个人资料");
      account.querySelector("b").textContent = label;
      account.setAttribute("aria-label",label+" "+username);
      account.dataset.handle = username;
      account.title = username;
      account.removeAttribute("aria-haspopup");
      account.onclick = null;
    }
    const key = (isAdmin ? "owner/" : "member/") + (username || "");
    if (rendered === key) return;
    rendered = key;
    const activityBox = $(".bb-history");
    if (activityBox) activityBox.hidden = !username && !isAdmin;
    if (profile) {
      memberBox.after(owner);
      memberBox.classList.toggle("account-guest", !username && !isAdmin);
    }
    memberBox.replaceChildren();
    owner.replaceChildren();
    if (!profile && !new URL(location.href).searchParams.has("login")) return;
    if (!profile && !username && !isAdmin) {
      if (new URL(location.href).searchParams.has("login"))
        panel(owner, t, false);
      return;
    }
    if (isAdmin || new URL(location.href).searchParams.has("login"))
      panel(owner, t, !!isAdmin);
    const returning = new URL(location.href).searchParams.has("identity");
    if (profile && !username && !returning) {
      const login = document.createElement("button");
      login.className = "btn primary";
      login.textContent = t(
        "Войти или зарегистрироваться",
        "Sign in or register",
        "登录或注册",
      );
      login.onclick = () => document.querySelector("#account")?.click();
      const intro = document.createElement("p");
      intro.textContent = t("Войдите, чтобы видеть свои сообщения, ответы и упоминания на всех устройствах", "Sign in to see your posts, replies and mentions across devices", "登录后即可跨设备查看帖子、回复和提及");
      memberBox.append(intro, login);
    } else {
      let settings = memberBox;
      if (profile && (username || isAdmin)) {
        const card = document.createElement("div");
        card.className = "account-card";
        const initial = document.createElement("span");
        initial.className = "account-initial";
        initial.setAttribute("aria-hidden","true");
        initial.textContent = (username || "itnitro")[0].toUpperCase();
        const identity = document.createElement("div");
        identity.className = "account-id";
        card.append(initial, identity);
        if (isAdmin) identity.append(...owner.childNodes);
        else memberPanel(identity, t, username);
        const actions = document.createElement("div");
        actions.className = "account-actions";
        const routers = document.createElement("a");
        routers.className = "btn";
        routers.href = "#routers";
        routers.innerHTML = icon("router") + t("Мои роутеры", "My routers", "我的路由器");
        actions.append(routers);
        const manageLink = identity.querySelector('a[href="#admin"]');
        if (manageLink) actions.append(manageLink);
        card.append(actions);
        if (isAdmin) owner.append(card);
        memberBox.append(isAdmin ? owner : card);
        if (isAdmin || username !== "itnitro") {
          settings = document.createElement("details");
          settings.className = "account-settings";
          settings.open = returning || !!info?.needsBackup;
          settings.innerHTML = `<summary>${icon("settings-2")}${t("Способы входа","Sign-in methods","登录方式")}${icon("chevron-down")}</summary>`;
          memberBox.append(settings);
        }
      } else if (!isAdmin && username) memberPanel(memberBox, t, username);
      if(profile && settings!==memberBox && (isAdmin||username))keyPanel(settings,t,isAdmin?"itnitro":username,post);
      if(profile && settings!==memberBox && (isAdmin||username)){
        const target=settings;
        import("./otp.js").then(m=>m.siteOtp(target,t));
      }
      socialPanel(settings, t, username, isAdmin, info);
      if (profile && username && !isAdmin && username !== "itnitro") {
        const box = document.createElement("div");
        settings.append(box);
        Promise.resolve(info || methods()).then((state) => {
          if (box.isConnected && state?.handle === username) {
            if (state.needsBackup) settings.open = true;
            passwordPanel(box, t, post, true, state.password);
          }
        });
      }
    }
    if (profile) {
      const title = !username && returning
          ? t("Завершение входа", "Finish signing in", "完成登录")
          : t("Мой профиль", "My profile", "个人资料");
      memberBox.setAttribute("aria-label",title);
      if (!username) {
        const headline = memberBox.querySelector(".login-methods > strong");
        if (headline) headline.hidden = true;
      }
      for (const link of root.querySelectorAll(
        '.topic-area a[href="#community/profile"]',
      ))
        link.hidden = true;
      document.title = title + " · Beam WRT";
    }
  }
  if (!manage) {
    const returning = new URL(location.href).searchParams.has("identity");
    if (!returning) showLogin(false, null);
    if (location.hostname === "beamwrt.cc")
      methods().then((info) => {
        if (signal.aborted || confirmed) return;
        if (info && typeof info.owner === "boolean")
          showLogin(info.owner, info.handle, info);
        else if (returning) showLogin(false, null);
      });
  }
  const history = $(".bb-history");
  if (history) {
    const labels = {
      mine: t("Мои сообщения", "My posts", "我的帖子"),
      replies: t("Ответы в моих темах", "Replies to my topics", "我的主题回复"),
      mentions: t("Упоминания", "Mentions", "提及"),
    };
    const compact = {
      mine: t("Мои", "Mine", "我的"),
      replies: t("Ответы", "Replies", "回复"),
      mentions: labels.mentions,
    };
    const box = history.querySelector("section");
    const activityTranslation = translator({lang,t,signal,list:box});
    const preview = text => activityPreview(text,t("Спойлер","Spoiler","剧透"));
    let generation = 0;
    async function load(section = "mine", offset = 0) {
      const seq = ++generation;
      activityTranslation.observe([]);
      history.querySelector(".fr-line").innerHTML = Object.entries(labels)
        .map(
          ([k, v]) =>
            `<button type="button" data-section="${k}" aria-label="${v}" aria-pressed="${k === section}"><span>${v}</span><span class="short-tab">${compact[k]}</span></button>`,
        )
        .join("");
      box.setAttribute("aria-live","polite");
      box.textContent = t("Загрузка…", "Loading…", "加载中…");
      try {
        const data = await api({ action: "history", section, offset });
        if (signal.aborted || seq !== generation) return;
        if (profile) {
          confirmed = true;
          admin = data.admin;
          handle = data.handle || null;
          showLogin(admin, handle);
          const card=memberBox.querySelector(".account-card");
          if(card&&handle)reputation(card,data,t,lang);
          if (card && handle && Object.hasOwn(data,"profile")) {
            const account=handle;
            const draw = data => {
              const person={...data,handle:account};
              portrait(card.querySelector(".account-initial"),person.avatar,account);
              let edit=card.querySelector("[data-edit-profile]");
              if (!edit) {
                edit=document.createElement("button");
                edit.className="btn";
                edit.dataset.editProfile="";
                edit.textContent=t("Изменить профиль","Edit profile","编辑资料");
                card.querySelector(".account-actions").prepend(edit);
              }
              edit.onclick=()=>editAuthor(person,t,async values=>{
                const saved=await api({action:"saveProfile",...values,asMember:account});
                if (!saved.ok) throw Error();
                draw(values);
              });
              card.querySelector(".public-summary")?.remove();
              const bio=[person.city,person.gear].filter(Boolean).join(" · ");
              if (bio || person.bio || person.signature || person.avatar) {
                const summary=document.createElement("button");
                summary.className="public-summary";
                summary.textContent=bio || person.bio || person.signature || t("Посмотреть профиль","View profile","查看资料");
                summary.onclick=()=>showAuthor(person,t);
                card.append(summary);
              }
            };
            draw(data.profile);
          }
        }
        if (!data.handle && !data.admin) return;
        history.querySelector("small").textContent =
          data.author +
          " · " +
          t("История профиля", "Profile history", "个人历史记录");
        box.innerHTML =
          data.rows
            .map(
              (r) =>
                `<div data-translation class="activity-row">
                  <a class="ad-event" href="#community/${r.kind}/${r.topic}/${30 * Math.floor(r.preceding / 30)}/${r.rid}">
                    <small>${esc(tabs[r.kind] || "")} · ${new Date(r.created * 1000).toLocaleString(lang,{dateStyle:"medium",timeStyle:"short"})}</small>
                    <b><span data-translation-title>${esc(r.title)}</span> ↗</b>
                    <span class="fr-preview" data-translation-body>${preview(r.body)}</span>
                  </a>
                  ${translationControls}
                </div>`,
            )
            .join("") || (section === "mentions"
              ? t("Когда вас упомянут в сообщении, оно появится здесь", "Posts mentioning you will appear here", "提及您的帖子将显示在这里")
              : section === "replies"
                ? t("Здесь появятся ответы других участников в ваших темах", "Replies to your topics will appear here", "其他人对您主题的回复将显示在这里")
                : t("Здесь появятся ваши темы и ответы", "Your topics and replies will appear here", "您的主题和回复将显示在这里"));
        // A reply has its own id, but the title always belongs to the thread.
        const entries = [...box.querySelectorAll(".activity-row")].map((node,index)=>{
          const {rid,topic,title,body}=data.rows[index];
          return {node,id:rid||topic,titleId:topic,title,body,field:rid?"reply":"body",
            renderBody(target,text){target.innerHTML=preview(text)}};
        });
        entries.forEach(activityTranslation.update);
        activityTranslation.observe(entries);
        const url = n => "#community/profile/"+section+"/"+n;
        const controls = pager(t,data.total,offset,15,url);
        box.insertAdjacentHTML("afterbegin", controls);
        box.insertAdjacentHTML("beforeend", controls);
        bindPages(box,url);
      } catch {
        if (seq === generation)
          box.textContent = t(
            "Не удалось загрузить, выберите вкладку ещё раз",
            "Try selecting the tab again",
            "请重试",
          );
      }
    }
    if (profile) {
      history.querySelector("summary").textContent = t("Активность", "Activity", "动态");
      for (const el of [
        filter,
        list,
        compose,
        $('[data-act="new"]').parentElement,
        $('[data-act="reload"]'),
      ])
        if (el) el.remove();

      history.open = true;
    }
    history.ontoggle = () => {
      if (history.open) load(profile && Object.hasOwn(labels,args[1]) ? args[1] : "mine",
        profile && /^\d{1,7}$/.test(args[2]) ? Math.max(0,Number(args[2])-1)*15 : 0);
    };
    history.onclick = (e) => {
      const b = e.target.closest("[data-section]");
      if (b) {
        if(profile) window.history.replaceState(null,"","#community/profile/"+b.dataset.section+"/1");
        load(b.dataset.section);
      }
    };
  }
  if (!profile && !manage && !key && !poll && !offset) restoreRecent();
  if (!profile) await execute();
  if(talk && args[1]==="ask" && !signal.aborted){
    const question={wifi:"Wi-Fi / MLO",store:"APK",boot:"LuCI",usb:"USB / extroot",space:"RAM",crash:"Reboot"};
    if(handle&&!$('[data-act="new"]').hidden){
      $('[data-act="new"]').click();
      const form=compose.querySelector('form');
      if(form){
        form.elements.category.value=args[2]==="wifi"?"wifi":"help";
        if(Object.hasOwn(question,args[2]))form.elements.title.value=question[args[2]]+" · ";
        form.prepend(Object.assign(document.createElement("p"),{textContent:t("Публичный вопрос. Личная диагностика и журналы не добавлены.","Public topic. Private diagnostics and logs are not attached.","公开话题。未附加私人诊断或日志。")}));
        form.scrollIntoView({block:"center"});
      }
    }else if(!handle){
      const note=document.createElement("p");
      note.innerHTML=t("Для публичного вопроса войдите в профиль.","Sign in to post publicly.","请登录后发帖。")+' <a class="btn" href="#help">'+t("Помощь без входа","Guest help","访客帮助")+'</a>';
      root.prepend(note);
    }
  }
  if(!profile&&!manage&&!poll&&!signal.aborted){
    liveUpdates(signal,async()=>{
      const idle=()=>!busy&&!compose.firstChild&&!signal.aborted&&!list.querySelector('[aria-busy=true]')&&!root.querySelector('[data-act=watch]:disabled')&&!document.querySelector("dialog[open]");
      if(!idle())return;
      const seq=generation;
      const f=filter?Object.fromEntries(new FormData(filter)):{};
      const data=await api({action:key?"detail":"list",kind,key,offset,...(talk&&filter?talk.query(f,handle):{}),search:f.search,status:f.status,top:f.sort==="top"});
      if(!idle()||seq!==generation||data.recovery||data.handle!==handle||data.admin!==admin)return;
      const {focus,...next}=data,{focus:oldFocus,...current}=rights;
      if(JSON.stringify(next)!==JSON.stringify(current))await execute(null,data,true);
    });
  }
  if (poll && !manage && !offset && !signal.aborted) {
    // Refresh only an idle poll. Never interrupt a choice or an open archive.
    const idle = () => !busy && !signal.aborted && !document.hidden &&
      !compose.firstChild && !list.contains(document.activeElement) &&
      !list.querySelector('details[open],[data-act="vote"]:enabled') &&
      !document.querySelector("dialog[open]");
    let pending=false;
    const timer = setInterval(async () => {
      if (pending || !idle()) return;
      const seq=generation;
      pending=true;
      try {
        const data=await api({action:"polls",kind,offset});
        if (!data.recovery && idle() && seq===generation &&
          JSON.stringify(data.rows)!==JSON.stringify(rows)) await execute(null,data);
      } catch { /* Keep the last successful result during an outage. */ }
      finally {pending=false}
    },45000);
    signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  }
}
