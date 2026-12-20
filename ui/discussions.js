import {reading} from "./forum-pages.js";

export function discussionUI({t,icon,esc,lang,signal}){
 const categories={
   news:t("Новости","News","新闻"), devices:t("Устройства","Devices","设备"),
   help:t("Помощь","Help","帮助"), wifi:"Wi-Fi",apps:t("Приложения","Apps","应用"),
   dev:t("Разработка","Development","开发"), general:t("Общение","General","交流")
 };
 const glyphs={news:"newspaper",devices:"router",help:"circle-help",wifi:"wifi",apps:"boxes",dev:"code-xml",general:"messages-square"};
 const views={"":t("Все","All","全部"),new:t("Новые","Unread","未读"),mine:t("Мои","Mine","我的"),following:t("Подписки","Following","关注"),empty:t("Без ответа","Unanswered","待回复")};
 const options=items=>Object.entries(items).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("");
 const sections=t("Разделы","Categories","分类");
 const phrase=t("Поиск по форуму","Search discussions","搜索讨论");
 function filters(form,initial){
   const input=form.elements.search;
   input.placeholder=phrase;
   const category=document.createElement("select");
   category.name="category";category.setAttribute("aria-label",sections);
   category.innerHTML=options({"":sections,...categories});
   const more=document.createElement("details");
   more.className="talk-more";
   const label=t("Фильтры и сортировка","Filters and order","筛选与排序");
   more.innerHTML=`<summary title="${label}" aria-label="${label}">${icon("settings-2")}</summary><section>
    <select name="sort" aria-label="${label}">${options({"":t("По активности","Latest activity","最新活动"),replies:t("Больше ответов","Most replies","最多回复")})}</select>
    <input name="model" maxlength="80" placeholder="${t("Модель роутера","Router model","路由器型号")}" aria-label="${t("Модель роутера","Router model","路由器型号")}"></section>`;
   more.querySelector("section").prepend(form.elements.status);
   const submit=form.querySelector("button");
   submit.setAttribute("aria-label",submit.textContent);
   submit.innerHTML=icon("search");
   category.hidden=true;

   if(initial&&/^[a-f0-9-]{36}$/.test(initial))category.add(new Option(initial,initial));
   const sectionsBox=document.createElement("div");
   sectionsBox.className="talk-sections";
   form.prepend(sectionsBox);
   form.append(submit,category,more);
   form.insertAdjacentHTML("beforeend",`<input type="hidden" name="view"><div class="talk-tabs">${Object.entries(views).map(([k,v])=>`<button type="button" data-tab="${k}">${v}</button>`).join("")}</div>`);
   form.addEventListener("click",e=>{
     const choice=e.target.closest("[data-section-id]");
     if(choice){category.value=choice.dataset.sectionId;form.requestSubmit();return}
     const tab=e.target.closest("[data-tab]");
     if(tab){form.elements.view.value=tab.dataset.tab;form.requestSubmit()}
   });
   form.addEventListener("change",e=>{if(e.target.matches("select"))form.requestSubmit()});
   form.addEventListener("submit",()=>{more.open=false});
   form.elements.model.addEventListener("change",()=>form.requestSubmit());
   document.addEventListener("click",e=>{if(!more.contains(e.target))more.open=false},{signal});
   more.onkeydown=e=>{if(e.key==="Escape")more.open=false};
 }
 function state(form,handle){
   for(const b of form.querySelectorAll("[data-tab]")){
     b.hidden=!handle&&["mine","following"].includes(b.dataset.tab);
     b.setAttribute("aria-pressed",String(b.dataset.tab===form.elements.view.value));
   }
   form.querySelector(".talk-more").classList.toggle("active",!!(form.elements.status.value||form.elements.sort.value||form.elements.model.value));
 }
 function query(f,handle){
   const {category,model,view,sort}=f;
   if(view!=="new")return {category,model,view,sort};
   const seen=[];
   try{
     const prefix="beam-read:"+(handle||"guest")+":";
     for(const key of Object.keys(localStorage))if(key.startsWith(prefix))seen.push(Number(localStorage.getItem(key)));
   }catch{}
   return {category,model,view,sort,seen:seen.sort((a,b)=>b-a).slice(0,500)};
 }
 function summary(row,handle,authors,resume,controls,status,body){
   const cat=Object.hasOwn(categories,row.category)?row.category:"general";
   const by=row.admin?"itnitro":row.author;
   const last=row.lastAuthor||by;
   const photo=authors.get(last)?.avatar;
   const avatar=authors.get(by)?.avatar;
   const seen=reading(handle,row.id).last();
   const fresh=row.latest>seen;
   const base="#community/talk/"+row.id;
   const first=row.matched?base+"/0/"+row.matched:fresh?base+"/0/"+seen+"/unread":base;
   const date=new Date((row.activity||row.created)*1000);
   const stamp=date.toLocaleString(lang,{dateStyle:"short",timeStyle:"short"});
   return `<article class="fr-card talk-row ${row.pinned?"featured":""}" data-entry="t${row.id}" data-translation>
    <span class="talk-icon" data-category="${cat}">${avatar?`<img alt="" src="data:image/jpeg;base64,${esc(avatar)}">`:esc(by.slice(0,1).toUpperCase())}</span>
    <div class="talk-main">
     ${row.pinned?`<small class="pinned">${t("Закреплено","Pinned","置顶")} · ${esc(by)}</small>`:""}
     <h3><a data-translation-title href="${first}" class="${fresh?"is-fresh":""}">${esc(row.title)}</a></h3>
     <div class="talk-meta"><span class="topic-category">${esc(categories[cat])}</span> · ${authors.has(by)?`<button class="talk-author" type="button" data-person="${esc(by)}">${esc(by)}</button>`:esc(by)}
      ${row.device?" · "+esc(row.device):""} ${row.status==="closed"?status:""}
      ${row.solution?`<a class="answer-ok" href="${base}/0/${row.solution}">✓ ${t("Решено","Solved","已解决")}</a>`:""}
      ${row.matched?`<a href="${first}">${t("В ответе","In reply","在回复中")}</a>`:""}</div>
    </div>
    <a class="talk-count" href="${base}" title="${t("Ответы","Replies","回复")}">${icon("message-circle")}${row.comments||0}</a>
    <a class="talk-last" href="${row.latest?base+"/0/"+row.latest:base}">
      <span class="last-pic">${photo?`<img alt="" src="data:image/jpeg;base64,${esc(photo)}">`:esc(last.slice(0,1).toUpperCase())}</span>
      <span>${esc(last)}<time>${stamp}</time></span></a>
    <details class="talk-preview"><summary>${t("Подробнее","Preview","预览")}</summary><div class="bb-text" data-translation-body>${body}</div>${controls}<div class="fr-line"><a href="${base}">${t("Начало темы","First post","首帖")}</a></div></details>${row.latest&&seen?`<div class="talk-resume">${resume(row)}</div>`:""}</article>`;
 }
 async function devices(form,handle,admin,selected){
   const group=document.createElement("div");
   group.className="talk-options";
   const list={...categories};if(!admin)delete list.news;
   group.innerHTML=`<label>${t("Раздел","Category","分类")}<select name="category">${options(list)}</select></label>`;
   group.querySelector("select").value=Object.hasOwn(list,selected)?selected:"general";
   form.prepend(group);
   try{
     const res=await fetch("https://api.beamwrt.cc/site/devices",{credentials:"include",method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list"}),signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
     if(!res.ok||!form.isConnected)return;
     const data=await res.json();
     if(data.handle!==handle||!data.devices?.length)return;
     const names=data.devices.map(d=>(d.model==="xiaomi,be7000"?"Xiaomi BE7000":d.model)+" · Beam WRT "+d.version);
     group.insertAdjacentHTML("beforeend",`<label>${t("Роутер","Router","路由器")}<select name="device"><option value="">${t("Не указывать","Not specified","不指定")}</option>${data.devices.map((d,i)=>`<option value="${esc(d.id)}">${esc(names[i])} · ${esc(d.id.slice(0,6))}</option>`).join("")}</select></label><div class="device-preview"></div>`);
     const select=group.querySelector("[name=device]"),preview=group.querySelector(".device-preview");
     select.onchange=()=>{
       const i=select.selectedIndex-1;
       preview.replaceChildren();
       if(i<0)return;
       const fixes=(data.devices[i].appliedFixes||[]).filter(s=>typeof s==="string"&&/^[a-z0-9._@+-]{1,100}$/i.test(s)).slice(0,30).join(", ");
       preview.innerHTML=`<small>${t("Будет видно всем","Public information","公开信息")} · ${esc(names[i])}</small>`+
       (fixes?`<label><input type="checkbox" name="diagnostics">${t("Приложить список исправлений","Include installed fixes","附加已安装的修复列表")}</label><small>${esc(fixes)}</small><input type="hidden" name="preview" value="${esc(fixes)}">`:"");
     };
   }catch{/* Posting without a router remains available. */}
 }
 let renderedSections;
 function update(data,form){
   const counts=new Map();
   for(const item of data.sections||[]){
     categories[item.id]=item[lang]||item.en;
     counts.set(item.id,item.amount);
   }
   if(!form)return;
   const select=form.elements.category;
   const selected=select.value;

   select.innerHTML=options({"":sections,...categories});
   select.value=Object.hasOwn(categories,selected)?selected:"";
   const box=form.querySelector(".talk-sections");
   const html=`<div><strong>${sections}</strong>${data.admin?`<button type="button" data-act="createSection">＋ ${t("Добавить раздел","Add section","添加版块")}</button>`:""}</div>
    ${Object.entries({"":t("Все темы","All topics","全部话题"),...categories}).map(([k,label])=>
      `<button type="button" aria-pressed="${k===select.value}" data-section-id="${esc(k)}">${icon(glyphs[k]||"messages-square")}${esc(label)}${counts.has(k)?`<small>${counts.get(k)}</small>`:""}</button>`).join("")}`;
   if(renderedSections!==html){
     const focused=box.contains(document.activeElement)?document.activeElement.dataset.sectionId:null;
     box.innerHTML=html;
     renderedSections=html;
     if(focused!=null)Array.from(box.querySelectorAll("[data-section-id]")).find(b=>b.dataset.sectionId===focused)?.focus({preventScroll:true});
   }
 }
 function dialog(action,thread,admin,api,refresh){
   const create=action==="createSection", node=document.createElement("dialog");
   node.className="section-dialog";
   const list={...categories};
   if(!admin)delete list.news;
   node.innerHTML=`<form><h2>${create?t("Новый раздел","New section","新版块"):t("Перенести тему","Move topic","移动话题")}</h2>
     ${create?["ru","en","zh"].map((lang,i)=>`<label>${["Русский","English","中文"][i]}<input required name="${lang}" maxlength="40"></label>`).join(""):`<select name="category" aria-label="${sections}">${options(list)}</select>`}
     <small role="alert"></small><div><button type="button" class="btn">${t("Отмена","Cancel","取消")}</button>
     <button class="btn primary">${t("Сохранить","Save","保存")}</button></div></form>`;
   document.body.append(node);
   if(!create)node.querySelector("select").value=thread.category;
   node.querySelector("button").onclick=()=>node.close();
   node.onclose=()=>node.remove();
   signal.addEventListener("abort",()=>node.remove(),{once:true});
   node.querySelector("form").onsubmit=async e=>{
     e.preventDefault();
     const submit=e.target.querySelector(".primary");
     submit.disabled=true;
     try{
       await api({action,key:create?undefined:thread.id,...Object.fromEntries(new FormData(e.target))});
       node.close();
       if(!signal.aborted)refresh();
     }catch(err){
       submit.disabled=false;
       node.querySelector("small").textContent=create&&err.message==="409"?t("Такое название уже занято","Name already in use","名称已存在"):t("Не удалось сохранить изменения","Could not save changes","无法保存更改");
     }
   };
   node.showModal();
 }
 return {filters,state,query,summary,devices,categories,update,dialog};
}
