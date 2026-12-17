import {catalog,lookup,norm,photoData} from "./model-catalog.js";
import {voterId} from "./forum-read.js";
import {translator} from "./translation.js";
import {signIn} from "./signin.js";

export function requests(root,{models,lang,t,icon,esc,signal,showProfile,modelSearch}) {
  const state = {
    open:t("На обсуждении","Open","讨论中"),
    doing:t("В работе","In progress","进行中"),
    done:t("Готово","Done","已完成"),
    closed:t("Закрыто","Closed","已关闭"),
  };
  const prompt = t("Марка или модель","Brand or model","品牌或型号");
  const draftKey="beam-model-draft";
  const mirror=location.hostname==="beamwrt-site.pages.dev";
  const url=id=>(mirror?"https://beamwrt.cc/":"")+"#community/idea/"+id;
  const field=(name,label,example,max,required=true)=>
    `<label>${label}<input name="${name}" maxlength="${max}" placeholder="${example}" ${required?"required":""} autocomplete="off"></label>`;
  const publish=t("Опубликовать заявку","Post request","发布申请");
  const signin=t("Войти и предложить","Sign in to suggest","登录后申请");
  root.innerHTML=`<section class="model-grid">
    <div class="model-board">
      <h2>${t("Заявки сообщества","Community requests","社区申请")}</h2>
      <p>${t("Найдите свой роутер и нажмите на стрелку, чтобы отдать голос","Find your router and vote for an existing request.","查找您的路由器，为已有申请投票。")}</p>
      <div class="model-tools"><label>${icon("search")}<input type="search" maxlength="80" aria-label="${prompt}" placeholder="${prompt}"></label>
      <select aria-label="${t("Сортировка","Sort","排序")}"><option value="votes">${t("По голосам","Most votes","票数优先")}</option><option value="new">${t("Сначала новые","Newest","最新")}</option></select></div>
      <button type="button" class="model-jump">${t("Добавить свою модель","Suggest a model","添加型号")} ↓</button>
      <div data-board aria-live="polite"></div>
      <details class="router-picker" open><summary>${t("Выбрать из каталога","Choose from catalog","从目录中选择")}</summary>
      <div>${catalog.map((r,i)=>`<button type="button" data-router="${i}"><img loading="lazy" width="100" height="62" src="${r.art}" alt=""><span>${r.brand}<strong>${r.model}</strong></span></button>`).join("")}</div>
      <small>${t("Иллюстрации для сверки модели, наличие в списке не означает поддержку Beam WRT","Illustrations for identification only, listing does not imply Beam WRT support.","图片仅供参考，列出不代表 Beam WRT 已支持")}</small></details>

    </div>
    <form class="model-form">
      <h2>${icon("router")}${t("Новая заявка","New request","新申请")}</h2>
      <p>${t("Модель и ревизия указаны на наклейке снизу роутера","Check the label under the router for its model and revision.","型号和硬件版本见路由器底部标签。")}</p>
      ${field("brand",t("Производитель","Manufacturer","厂商"),"TP-Link",30)}
      <div class="model-pair">${field("model",t("Модель","Model","型号"),"Archer AX55",42)}${field("revision",t("Ревизия","Revision","硬件版本"),"V1",20,false)}</div>
      <small>${t("Не знаете ревизию? Оставьте поле пустым","Leave the revision blank if unknown.","不知道硬件版本可留空。")}</small>
      <datalist id="brands">${[...new Set(catalog.map(r=>r.brand))].map(b=>`<option value="${b}"></option>`).join("")}</datalist>
      <datalist id="routers"></datalist>
      <div data-preview aria-live="polite"></div>
      <label class="model-check" data-confirm hidden><input type="checkbox" name="confirm">${t("Да, это моя модель","Yes, this is my model","确认型号")}</label>
      <div data-custom hidden>
        ${field("specs",t("Характеристики","Specifications","硬件规格"),"Wi-Fi 6, 4 × 1 GbE, 512 MB RAM",180,false)}
        <label>${t("Фото роутера","Router photo","路由器照片")}<input type="file" accept="image/png,image/jpeg,image/webp"></label>
        <small>${t("По желанию, до 5 МБ, не фотографируйте наклейку с паролем и серийным номером","Optional, up to 5 MB, keep passwords and serial numbers out of the photo","选填，最大 5 MB，请勿拍摄密码和序列号")}</small>
        <img data-photo hidden alt="">
        <small data-error role="alert"></small>
      </div>
      <label class="model-check"><input type="checkbox" name="tester">${t("Могу проверить прошивку на своём роутере","I can test a build on my router","我可以测试固件")}</label>
      <div role="status"></div>
      <button class="btn primary" disabled>${publish}</button>
      <small>${t("Заявка появится в разделе «Идеи» под вашим ником","Your public idea is a request, not a compatible build.","申请将以您的昵称公开发布，不代表设备已支持。")}</small>
    </form>
  </section>`;
  const $=q=>root.querySelector(q),board=$("[data-board]"),form=$("form"),search=$("input[type=search]"),sort=$("select"),note=$("[role=status]"),submit=$("form button");

  const fields=()=>Object.fromEntries(new FormData(form));
  const message=t("Не удалось загрузить заявки","Requests unavailable","申请加载失败");
  let funded=new Set();
  let handle,seq=0,timer,offset=0,sending=false;
  const call=async(action,body)=>{
    if(mirror && action!=="list")throw Error("401");
    const r=await fetch(mirror?"https://api.beamwrt.cc/site/public/community":"https://api.beamwrt.cc/site/community",{
      method:"POST",credentials:mirror?"omit":"include",signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),
      headers:{"Content-Type":action==="list"?"text/plain":"application/json"},
      body:JSON.stringify({...(mirror?{}:{id:voterId(),asMember:handle}),kind:"idea",action,...body}),
    });
    if(!r.ok)throw Error(String(r.status));
    return r.json();
  };
  function restore(){
    try{
      const saved=JSON.parse(sessionStorage.getItem(draftKey));
      if(!saved)return;
      for(const name of ["brand","model","revision","specs"])form.elements[name].value=saved[name]||"";
      form.elements.tester.checked=!!saved.tester;
    }catch{}
  }
  if(mirror){
    form.innerHTML=`<h2>${icon("router")}${t("Новая заявка","New request","新申请")}</h2>
      <p>${t("Список доступен на зеркале, войти и предложить модель можно на основном сайте","Sign in on the main site to suggest a model or vote.","请在主站登录后申请或投票。")}</p>
      <a class="btn primary" href="https://beamwrt.cc/#devices/request">Beam WRT ↗</a>`;
  } else {
    restore();
    form.elements.brand.setAttribute("list","brands");
    form.elements.model.setAttribute("list","routers");
  }
  const preview=$("[data-preview]"),custom=$("[data-custom]"),confirm=$("[data-confirm]");
  let selected="",photo="",busy=false,photoSeq=0,brandKey="";
  const summary=(r,src,specs,translateSpecs=false)=>`<div class="router-summary">
    ${src?`<img width="104" height="68" loading="lazy" alt="${r?t("Иллюстрация","Illustration","示意图"):""}" src="${esc(src)}">`:""}
    <div>${r?`<a href="${r.link}" target="_blank" rel="noopener noreferrer">${r.brand} ${r.model} ↗</a>`:""}
    <small ${translateSpecs?"data-translation-body":""}>${esc(specs)}</small></div></div>`;
  if(!mirror)$("input[type=file]").onchange=async e=>{
    const n=++photoSeq,file=e.target.files[0];
    photo="";busy=!!file;$("[data-photo]").hidden=true;$("[data-error]").textContent="";check();
    if(!file)return;
    try{
      const data=await photoData(file);
      if(n!==photoSeq)return;
      photo=data;$("[data-photo]").src="data:image/jpeg;base64,"+data;$("[data-photo]").hidden=false;
    }catch{
      if(n!==photoSeq)return;
      e.target.value="";$("[data-error]").textContent=t("Выберите PNG, JPG или WebP до 5 МБ","Choose PNG, JPG or WebP up to 5 MB","请选择 5 MB 以内的 PNG、JPG 或 WebP");
    }finally{if(n===photoSeq){busy=false;check()}}
  };
  function remember(){
    try{sessionStorage.setItem(draftKey,JSON.stringify(fields()))}catch{}
  }
  function login(){
    if(!mirror)remember();
    if(location.hostname==="beamwrt.cc" || ["localhost","127.0.0.1"].includes(location.hostname))signIn(t);
    else location.assign("https://beamwrt.cc/#devices/request");
  }
  function check(){
    if(mirror)return;
    const {brand,model,revision}=fields();
    const supported=models.find(d=>[norm(d.name),norm(d.model),norm(d.name+" "+d.model)].includes(norm(brand+model)) ||
      (norm(d.name).startsWith(norm(brand)) && norm(d.model)===norm(model)));
    note.innerHTML=supported && (!revision||norm(revision)===norm(supported.model)) ?
      `<a href="#devices/${supported.id}">${esc(supported.name)} · ${t("Проверить совместимость","Check compatibility","检查兼容性")} ↗</a>`:"";
    if(brandKey!==brand){
      brandKey=brand;
      $("#routers").innerHTML=catalog.filter(r=>norm(r.brand)===norm(brand)).map(r=>`<option value="${r.model}"></option>`).join("");
    }
    const key=JSON.stringify([brand,model,revision]);
    if(key!==selected){
      if(selected){
        photoSeq++;photo="";busy=false;$("input[type=file]").value="";$("[data-photo]").hidden=true;$("[data-error]").textContent="";
      }
      selected=key;
      const match=lookup(brand+" "+model+" · "+revision);
      preview.innerHTML=match?summary(match,match.art,match.specs):"";
      confirm.hidden=!match;
      form.elements.confirm.checked=false;
      custom.hidden=!!match||!!note.textContent||!brand.trim()||!model.trim();
    }
    submit.disabled=!!note.textContent || sending || busy || handle===undefined || (!!handle&&!confirm.hidden&&!form.elements.confirm.checked);
    submit.textContent=handle?publish:signin;
  }
  form.oninput=()=>{remember();check()};
  const jump=()=>mirror?login():form.elements.brand.focus();
  $(".model-jump").onclick=jump;
  for(const btn of root.querySelectorAll("[data-router]"))btn.onclick=()=>{
    const r=catalog[Number(btn.dataset.router)];
    if(mirror){
      let box=form.querySelector("[data-example]");
      if(!box){box=document.createElement("div");box.dataset.example="";form.prepend(box)}
      box.innerHTML=summary(r,r.art,r.specs);
      form.scrollIntoView({block:"start"});
      return;
    }
    form.elements.brand.value=r.brand;
    form.elements.model.value=r.model;
    form.elements.revision.value="";
    form.elements.specs.value="";
    remember();check();
    form.scrollIntoView({block:"start"});
    form.elements.revision.focus({preventScroll:true});
  };
  const translation = translator({lang,t,signal,list:board});
  const userSpecs = r => r.body?.split("\n").find(line=>line.startsWith("⚙ "))?.slice(2) || "";
  function card(r){
    const closed=r.status==="closed";
    const match=lookup(r.title);
    const src=r.photo?"https://api.beamwrt.cc/site/file/"+encodeURIComponent(r.photo):match?.art;
    const specs=match?.specs||userSpecs(r);
    const translateSpecs=!match?.specs&&!!specs&&!r.hidden;
    const label=r.mine?t("Убрать голос","Remove vote","取消投票"):t("Поддержать","Vote","支持");
    return `<article ${translateSpecs?'data-translation="'+r.id+'"':""}><button type="button" data-vote="${r.id}" aria-label="${label} · ${esc(r.title)}" title="${label}" aria-pressed="${!!r.mine}" ${closed?"disabled":""}>${icon("arrow-up")}<b>${r.score}</b></button>
      <div><a href="${url(r.id)}">${esc(r.title)}</a>${src||specs?summary(match,src,specs,translateSpecs):""}${translateSpecs?'<div class="translation-controls"><small data-translation-note hidden></small><button type="button" data-original-toggle hidden></button></div>':""}<div class="model-meta"><span class="model-status" data-stage="${r.status}">${state[r.status]}</span><a href="${url(r.id)}">${t("Ответы","Replies","回复")} · ${r.comments}</a>${funded.has(r.id)?`<a class="btn" href="#support/model/${r.id}">${t("Сбор на роутер","Router fund","路由器筹款")} ↗</a>`:""}${!mirror?`<button type="button" class="btn" data-watch="${r.id}" aria-pressed="${!!r.watching}">${r.watching?t("В подписках","Following","已关注"):t("Подписаться","Follow","关注")}</button>`:""}</div></div>
      <a class="model-open" aria-label="${esc(r.title)}" href="${url(r.id)}">${icon("chevron-right")}</a></article>`;
  }
  async function load(start=0){
    const n=++seq;
    const term=search.value.trim().replace(/^(?:xiaomi\s*)?ax[ -]?3000t$/i,"3000T");
    if(!board.children.length)board.textContent=t("Загрузка…","Loading…","加载中…");
    try{
      const data=await call("list",{modelsOnly:true,search:term,top:sort.value==="votes",offset:start});
      if(signal.aborted||seq!==n)return;
      if(!data.modelsOnly)throw Error();
      handle=data.handle||null;showProfile(handle);check();offset=start;
      if(start&&!data.rows.length)return load();
      board.innerHTML=data.rows.length ? data.rows.map(card).join("") :
        `<div class="model-none">${icon("router")}<strong>${term?t("Такой заявки пока нет","No matching requests","未找到申请"):t("Заявок пока нет","No requests yet","暂无申请")}</strong><button type="button" data-add>${t("Предложить свою модель","Suggest a model","申请适配")} →</button></div>`;
      const articles = [...board.querySelectorAll("[data-translation]")].map(node=>{
        const id = Number(node.dataset.translation);
        const body = userSpecs(data.rows.find(row=>row.id===id));
        const renderBody = (target,value)=>{target.textContent=value;};
        translation.apply(node,id,"",body,"specs",renderBody);
        return {node,id,title:"",body,field:"specs",renderBody};
      });
      translation.observe(articles);
      if(start||data.more)board.insertAdjacentHTML("beforeend",`<div class="model-pages">${start?`<button data-step="-15">‹ ${t("Назад","Previous","上一页")}</button>`:""}<span>${start+1}–${start+data.rows.length} / ${data.total}</span>${data.more?`<button data-step="15">${t("Дальше","Next","下一页")} ›</button>`:""}</div>`);
    }catch{
      if(signal.aborted||seq!==n)return;
      board.innerHTML=`<p>${message}</p><button data-retry>${t("Повторить","Retry","重试")}</button>`;
    }
  }
  board.onclick=async e=>{
    const btn=e.target.closest("button");
    if(!btn)return;
    if(btn.hasAttribute("data-retry"))return load();
    if(btn.hasAttribute("data-add"))return jump();
    if(btn.dataset.step)return load(offset+Number(btn.dataset.step));
    if(!handle)return login();
    btn.disabled=true;
    try{
      const action=btn.dataset.watch?"watch":"star";
      await call(action,{key:Number(btn.dataset.watch||btn.dataset.vote),value:btn.getAttribute("aria-pressed")!=="true"});
      await load(offset);
    }catch(err){
      btn.disabled=false;
      if(err.message==="401")return login();
      btn.title=btn.textContent=t("Повторить","Retry","重试");
    }
  };
  search.oninput=()=>{clearTimeout(timer);seq++;timer=setTimeout(()=>load(),350)};
  sort.onchange=()=>{clearTimeout(timer);load()};
  signal.addEventListener("abort",()=>clearTimeout(timer),{once:true});
  form.onsubmit=async e=>{
    e.preventDefault();
    if(sending||submit.disabled)return;
    if(!handle)return login();
    if(!confirm.hidden&&!form.elements.confirm.checked)return;
    const {brand,model,revision,tester,specs}=fields();
    const title=[brand,model,revision].map(v=>v.trim()).filter(Boolean).join(" ");
    const body=t("Прошу добавить поддержку ","Please add support for ","请支持 ")+title+
      (!custom.hidden&&specs.trim()?"\n⚙ "+specs.trim():"")+
      (tester?t("\nМогу проверить прошивку на своём роутере","\nI can test a build on my router","\n我可以测试固件"):"");
    sending=true;submit.disabled=true;
    try{
      const r=await call("suggest",{brand,model,revision,body,...(!custom.hidden&&photo?{files:[{name:"router.jpg",data:photo}]}:{})});
      if(signal.aborted)return;
      if(r.existing){
        note.innerHTML=`<a href="${url(r.id)}">${t("Уже предложили, открыть заявку","Already suggested, view request","申请已存在，点击查看")} →</a>`;
        return;
      }
      try{sessionStorage.removeItem(draftKey)}catch{}
      location.hash=url(r.id);
    }catch(err){
      if(err.message==="401")return login();
      note.textContent=err.message==="400"?t("Проверьте название и ревизию","Check the model and revision","请检查型号和版本"):t("Заявку не удалось отправить, попробуйте ещё раз","Could not send request, try again","提交失败，请重试");
    }finally{sending=false;submit.disabled=false}
  };
  search.value=(modelSearch||"").slice(0,80);
  const funds=fetch("https://api.beamwrt.cc/site/support?funds=1",{
    credentials:"omit",signal:AbortSignal.any([signal,AbortSignal.timeout(4000)])
  }).then(response=>response.ok?response.json():null).catch(()=>null);
  void funds.then(data=>{
    if(signal.aborted||!Array.isArray(data?.modelFunds))return;
    funded=new Set(data.modelFunds.filter(f=>!f.closed).map(f=>f.topic));
    if(funded.size)load(offset);
  });
  load();
}
