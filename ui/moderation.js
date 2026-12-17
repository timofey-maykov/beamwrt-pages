import {voterId} from "./forum-read.js";
import {attach} from "./editor.js";
const e=x=>String(x).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const scopeName=(s,t)=>({polls:t("Опросы","Polls","投票"),talk:t("Обсуждения","Discussions","讨论"),idea:t("Идеи","Ideas","建议"),all:t("Всё сообщество","Entire community","整个社区")})[s]||t("Тема","Topic","主题")+" #"+s.split(":")[1];
const error=(t,x)=>x.message==="409"?t("Текст уже изменён, обновите страницу","Already edited, reload the page","内容已更改，请刷新页面"):t("Проверьте ник, права и номер темы","Check the username, permissions and topic ID","请检查用户名、权限和主题编号");
function list(data,t,lang,actor){
  return data.measures.map(m=>`<div class="mod-item"><strong>${m.mode==="warn"?t("Предупреждение","Warning","警告"):t("Блокировка","Ban","禁言")} · ${scopeName(m.scope,t)}</strong>
  ${m.target?"@"+e(m.target):""} · ${m.expires?t("До","Until","截止")+" "+new Date(m.expires*1000).toLocaleString(lang):t("Бессрочно","No expiry","长期有效")}
  <p>${e(m.reason)}</p>${actor&&(actor==="itnitro"||actor===m.actor)?`<button class="btn" data-lift="${m.id}">${t("Снять","Lift","撤销")}</button>`:""}</div>`).join("");
}
export function reputation(card,data,t,lang){
  card.parentElement.querySelector("[data-reputation]")?.remove();
  if(data.karma==null)return;
  card.insertAdjacentHTML("afterend",`<div data-reputation><strong>${t("Карма","Karma","声望")} · ${data.karma}</strong>${list(data,t,lang)}</div>`);
}
export async function panel(box,{t,lang,signal,memberTarget},context){
  const api=context?.api|| (async data=>{
    const r=await fetch("https://api.beamwrt.cc/site/community",{method:"POST",credentials:"include",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({id:voterId(),manage:true,...data})});
    if(!r.ok)throw Error(String(r.status));return r.json();
  });
  const owner=!context||context.admin;
  const labels={edit:t("Правка сообщения","Post edited","编辑帖子"),editPoll:t("Правка опроса","Poll edited","编辑投票"),deletePoll:t("Опрос удалён","Poll deleted","已删除投票"),restorePoll:t("Опрос восстановлен","Poll restored","投票已恢复"),grant:t("Назначить модератором","Assign moderator","任命版主"),warn:t("Предупредить","Warn","警告"),ban:t("Заблокировать","Ban","禁言"),revoke:t("Снять права","Remove role","撤销权限"),lift:t("Снять","Lift","撤销"),hide:t("Скрыто","Hidden","已隐藏"),deletePost:t("Удалено","Deleted","已删除"),restorePost:t("Восстановлено","Restored","已恢复"),restore:t("Вернуть","Restore","恢复"),closed:t("Закрыть","Close","关闭"),open:t("Открыть","Open","开放"),doing:t("В работе","In progress","进行中"),done:t("Готово","Done","已完成")};
  const choices=owner?context?["topic:"+context.key,context.kind,"all"]:["talk","idea","polls","topic","all"]:context.scopes;
  const btn=t("Применить","Apply","应用");
  box.innerHTML=`<form class="mod-form">
    <label>${t("Участник","Member","用户")}<input required name="target" placeholder="@nickname" maxlength="40" value="${e(memberTarget||context?.target||"")}"></label>
    <label>${t("Действие","Action","操作")}<select name="action">${(owner?["grant","warn","ban"]:["warn","ban"]).map(a=>`<option value="${a}">${labels[a]}</option>`).join("")}</select></label>
    <label>${t("Область","Scope","范围")}<select name="scope">${choices.map(s=>`<option value="${s}">${s==="topic"?t("Отдельная тема","Single topic","指定主题"):scopeName(s,t)}</option>`).join("")}</select></label>
    <label hidden>${t("Номер темы из адреса","Topic ID from URL","网址中的主题编号")}<input type="number" name="topic" min="1"></label>
    <label>${t("Срок","Duration","期限")}<select name="days"><option value="1">${t("Сутки","24 hours","一天")}</option><option value="7">${t("Неделя","One week","一周")}</option><option value="30">${t("30 дней","30 days","30 天")}</option><option value="0">${t("Бессрочно","No expiry","长期有效")}</option></select></label>
    <label>${t("Причина, видна участнику","Reason shown to member","用户可见的原因")}<textarea name="reason" minlength="3" maxlength="300"></textarea></label>
    <button class="btn primary" type="submit">${btn}</button></form><p role="status"></p><section></section>`;
  const form=box.querySelector("form"), fields=form.elements, note=box.querySelector("p"), section=box.querySelector("section");
  const memberActions = {
    grant: labels.grant,
    warn: labels.warn,
    ban: t("Ограничить публикации", "Restrict posting", "限制发帖"),
  };
  if(memberTarget){
    const actionBar=document.createElement("div");
    actionBar.className="member-action-bar";
    actionBar.innerHTML=Object.entries(memberActions).map(([action,label])=>
      `<button class="btn" type="button" data-member-action="${action}" aria-controls="member-action-form" aria-expanded="false">${label}</button>`).join("");
    form.before(actionBar);
    form.id="member-action-form";
    form.hidden=true;
    const steps=document.createElement("div");
    steps.className="member-action-fields";
    form.prepend(steps);
    for(const key of ["target","action","scope","days"]) fields[key].closest("label").hidden=true;
    fields.target.readOnly=true;

    function renderChoices(name,label,select){
      const options=Array.from(select.options).filter(option=>!option.disabled);
      return `<fieldset><legend>${label}</legend><div class="member-choices">
        ${options.map(option=>`<label><input type="radio" name="${name}" value="${option.value}" ${select.value===option.value?"checked":""}><span>${option.textContent}</span></label>`).join("")}
      </div></fieldset>`;
    }
    actionBar.addEventListener("click",event=>{
      const button=event.target.closest("[data-member-action]");
      if(!button||busy)return;
      const wasOpen=button.getAttribute("aria-expanded")==="true";
      for(const item of actionBar.children)item.setAttribute("aria-expanded",String(item===button&&!wasOpen));
      form.hidden=wasOpen;
      if(wasOpen)return;
      fields.action.value=button.dataset.memberAction;
      fields.scope.value="talk";
      fields.days.value="1";
      fields.reason.value="";
      sync();
      const hint=fields.action.value==="grant"?`<p>${t("Модератор сможет редактировать, скрывать и удалять публикации в выбранном разделе. Для опросов доступны правка и управление опросами.","Moderators can edit, hide and remove posts within their scope, or manage polls when assigned to polls.","版主可在授权范围内编辑、隐藏和移除帖子，或管理投票。")}</p>`:"";
      steps.innerHTML=hint+renderChoices("chooseScope",t("Где применяется","Applies to","适用范围"),fields.scope)
        +(fields.action.value==="grant"?"":renderChoices("chooseDays",t("Срок","Duration","期限"),fields.days));
      form.querySelector('button[type="submit"]').textContent=memberActions[fields.action.value];
      steps.querySelector("input:checked")?.focus({preventScroll:true});
    });
    steps.addEventListener("change",event=>{
      const {name,value}=event.target;
      if(name==="chooseScope"){
        fields.scope.value=value;
        sync();
      }
      if(name==="chooseDays")fields.days.value=value;
    });
  }
  function sync(){
    const role=fields.action.value==="grant";
    const all=fields.scope.querySelector('[value="all"]');
    if(all)all.disabled=role;
    const polls=fields.scope.querySelector('[value="polls"]');
    if(polls)polls.disabled=!role;
    if(!role&&fields.scope.value==="polls")fields.scope.selectedIndex=0;
    if(role&&fields.scope.value==="all")fields.scope.selectedIndex=0;
    fields.reason.parentElement.hidden=role;
    fields.days.parentElement.hidden=role||!!memberTarget;
    fields.reason.required=!role;
    fields.topic.parentElement.hidden=fields.scope.value!=="topic";
    fields.topic.required=!fields.topic.parentElement.hidden;
  }
  form.onchange=sync;sync();
  let busy=false;
  async function load(payload){
    if(busy)return;
    busy=true;
    const submit=form.querySelector('button[type="submit"]');
    if(payload)submit.disabled=true;
    try{
      if(payload){await api(payload);note.textContent=t("Сохранено","Saved","已保存");}
      const data=await api({action:"moderation",...(memberTarget?{target:memberTarget}:{})});
      if(memberTarget){
        data.roles=data.roles.filter(r=>r.handle===memberTarget);
        data.measures=data.measures.filter(r=>r.target===memberTarget);
        data.log=data.log.filter(r=>r.target===memberTarget);
      }
      section.innerHTML=(owner?`<h3>${t("Модераторы","Moderators","版主")}</h3>`+data.roles.map(r=>`<div class="fr-line">@${e(r.handle)} · ${scopeName(r.scope,t)} <button class="btn" data-revoke="${e(r.handle)}" data-scope="${r.scope}">${labels.revoke}</button></div>`).join("")+(memberTarget&&!data.roles.length?`<p>${t("Ролей модератора нет","No moderator roles","无版主角色")}</p>`:""):"")+
        `<h3>${t("Предупреждения и блокировки","Warnings and bans","警告和禁言")}</h3>`+list(data,t,lang,context?.handle||"itnitro")+(memberTarget&&!data.measures.length?`<p>${t("Действующих мер нет","No active measures","无有效措施")}</p>`:"")+
        (memberTarget&&data.history?.length?`<details><summary>${t("История мер","Measure history","措施历史")}</summary>${data.history.map(m=>`<div class="mod-item"><strong>${labels[m.mode]} · ${scopeName(m.scope,t)}</strong><p>${e(m.reason)}</p>
        <small>@${e(m.actor)} · ${new Date(m.created*1000).toLocaleString(lang)} · ${m.expires?t("До","Until","截止")+" "+new Date(m.expires*1000).toLocaleString(lang):t("Бессрочно","No expiry","长期有效")}</small>
        ${m.lifted?`<p>${t("Снято","Lifted","已解除")} · ${new Date(m.lifted*1000).toLocaleString(lang)}${m.liftedBy?" · @"+e(m.liftedBy):""}</p>`:""}</div>`).join("")}</details>`:"")+
        (owner?`<details><summary>${t("Последние действия","Recent actions","近期操作")}</summary>`+data.log.map(l=>`<p>${new Date(l.created*1000).toLocaleString(lang)} · @${e(l.actor)} · ${labels[l.action.split(":")[0]]} ${l.action.includes(":")?"#"+e(l.action.split(":")[1]):""} · @${e(l.target)} · ${scopeName(l.scope,t)}</p>`).join("")+"</details>":"");
    }catch(x){note.textContent=error(t,x)}finally{busy=false;submit.disabled=false}
  }
  form.onsubmit=ev=>{
    ev.preventDefault();
    const d=Object.fromEntries(new FormData(form));
    delete d.chooseScope;
    delete d.chooseDays;
    d.target=d.target.trim().replace(/^@/,"").toLowerCase();
    if(d.scope==="topic")d.scope+=":"+d.topic;
    d.days=+d.days;
    if(memberTarget)d.target=memberTarget;
    if((!memberTarget&&d.action!=="ban")||confirm(labels[d.action]+" @"+d.target+" · "+scopeName(d.scope,t)+"?"))load(d);
  };
  section.onclick=ev=>{
    const {lift,revoke,scope}=ev.target.dataset;
    if(lift&&(!memberTarget||confirm(labels.lift+" @"+memberTarget+"?")))load({action:"lift",key:+lift});
    if(revoke&&(!memberTarget||confirm(labels.revoke+" @"+memberTarget+"?")))load({action:"revoke",target:revoke,scope});
  };
  await load();
}
export function modal(ctx,c,post,rid){
  const {t,signal,icon}=ctx;
  const dlg=document.createElement("dialog");
  dlg.className="forum mod-dialog";
  dlg.innerHTML=`<div class="fr-line"><h3>${post?t("Редактирование","Edit post","编辑帖子"):t("Модерация","Moderation","版务管理")}</h3><button type="button" class="btn">${t("Закрыть","Close","关闭")}</button></div><div data-box></div>`;
  dlg.querySelector("button").onclick=()=>dlg.close();
  document.body.append(dlg);
  dlg.onclose=()=>dlg.remove();
  signal.addEventListener("abort",()=>dlg.close(),{once:true});
  dlg.showModal();
  const box=dlg.querySelector("[data-box]");
  if(!post)return panel(box,ctx,c);
  box.innerHTML=`<form>${rid||(post.model&&!c.staff)?"":`<label>${t("Заголовок","Title","标题")}<input required name="title" minlength="${post.model?1:5}" maxlength="${post.model?97:100}"></label>`}
    ${post.model&&c.staff?`<small>${t("Марка и модель · ревизия (необязательно)","Brand and model · optional revision","品牌和型号 · 硬件版本（可选）")}</small>`:""}
    ${c.staff&&post.author!==c.handle?`<small>${t("Автор останется прежним, рядом с правкой появится ваш ник","Your edit will be credited separately from the author","保留原作者，并标注您的编辑记录")}</small>`:""}
    <label>${t("Текст","Text","正文")}<textarea name="body" minlength="${rid?1:5}" maxlength="${post.model?650:2000}"></textarea></label>
    <button class="btn primary">${t("Сохранить","Save","保存")}</button><p role="alert"></p></form>`;
  const form=box.querySelector("form");
  form.elements.body.value=post.body;
  attach(form,{t,icon},"edit:"+c.handle+":"+c.key+":"+rid+":"+(post.revision||0));
  if(form.elements.title)form.elements.title.value=post.title;
  form.addEventListener("submit",async ev=>{
    if(ev.defaultPrevented)return;ev.preventDefault();
    const save=form.querySelector("button.primary");
    save.disabled=true;
    try{
      await c.api({action:"edit",key:c.key,rid,body:form.elements.body.value,title:form.elements.title?.value,revision:post.revision||0});
      form.forumEditor.clear();dlg.close();c.refresh();
    }catch(x){form.querySelector('[role="alert"]').textContent=x.message==="409"&&post.model?t("Заявка уже изменена или такая модель есть в списке","Request changed or duplicate model","申请已更改或型号已存在"):x.message==="400"?t("Проверьте заголовок и текст","Check the title and text","请检查标题和正文"):error(t,x);save.disabled=false}
  });
}
