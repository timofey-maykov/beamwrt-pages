import {portrait} from "./forum-profile.js";
const esc=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export function selection(args){
  const p=new URLSearchParams(args[1]||"");
  const handle=p.get("handle")||"", page=Number(p.get(handle?"post":"page"))||1;
  const query=new URLSearchParams({view:"users",page});
  for(const key of ["days","day","filter","q","kind","handle"])if(p.has(key))query.set(key,p.get(key));
  function url(changes){
    const next=new URLSearchParams(p);
    for(const [k,v] of Object.entries(changes)) v?next.set(k,v):next.delete(k);
    return "#admin/users/"+esc(next.toString());
  }
  return {query,p,page,url};
}

export function directory(root,{t,args,lang},data){
  const {p,page,url}=selection(args);
  const filter=p.get("filter")||"all",day=Number(p.get("day")),days=data.days||Number(p.get("days"))||7;
  const date=n=>new Date(n*1000).toLocaleDateString(lang,{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const short=n=>new Date(n*86400000).toLocaleDateString(lang,{day:"numeric",month:"short",timeZone:"UTC"});
  const all=t("Все","All","全部"),active=t("Писали","Posted","发过帖"),fresh=t("Новые","New","新增");
  const period=day?date(day*86400):days+" "+t("дней","days","天");
  const kind={talk:t("Темы","Topics","主题"),idea:t("Идеи","Ideas","建议"),reply:t("Ответы","Replies","回复")};
  const reset={filter:null,day:null,page:null,q:null};
  const link=(name,opts,on=false)=>`<a class="btn" href="${url(opts)}" ${on?'aria-current="true"':""}>${name}</a>`;
  const paging=data.more||page>1?`<div class="fr-line ad-between">${page>1?link("← "+t("Назад","Previous","上一页"),{[data.profile?"post":"page"]:page-1}):""}<span>${page}</span>${data.more?link(t("Дальше","Next","下一页")+" →",{[data.profile?"post":"page"]:page+1}):""}</div>`:"";
  root.classList.add("users-panel");
  if(data.profile){
    const m=data.profile, tab=p.get("kind")||"all";
    root.innerHTML=`<a data-directory href="${url({handle:null,kind:null,post:null})}">← ${t("К списку пользователей","Back to users","返回用户列表")}</a>
    <section class="fr-card user-info"><div class="fr-line"><span class="user-photo"></span><div><h2>@${esc(m.handle)}</h2><small>${t("Регистрация","Joined","注册时间")} · ${date(m.joined)}</small></div></div>
    ${[m.city,m.bio,m.gear,m.signature].filter(Boolean).map(x=>`<p>${esc(x)}</p>`).join("")}</section>
    <div class="fr-line ad-between"><h3>${t("Публикации","Posts","发帖")} · ${filter==="active"?period:t("За всё время","All time","全部时间")}</h3>
    <div class="fr-line">${Object.entries({all,...kind}).map(([k,v])=>link(v,{kind:k,post:null},k===tab)).join("")}</div></div>
    ${data.rows.map(r=>`<a class="ad-event" href="#admin/${r.kind}/${r.topic}${r.rid?"/0/"+r.rid:""}"><small>${r.rid?kind.reply:kind[r.kind]} · ${date(r.created)}</small><b>${esc(r.title)} ↗</b><span>${esc(r.excerpt)}</span></a>`).join("")||`<p>${t("Нет публикаций","No posts","暂无帖子")}</p>`}${paging}`;
    portrait(root.querySelector(".user-photo"),m.avatar,m.handle);
    return;
  }
  const {totals,today,series}=data;
  function metric(label,n,f){
    return `<a class="ad-metric" href="${url({...reset,filter:f})}" ${!day&&filter===f?'aria-current="true"':""}><span>${label}</span><strong>${n}</strong></a>`;
  }
  function chart(label,f,field){
    const values=Array.from({length:days},(_,i)=>{
      const d=today-days+i+1;
      return {d,n:series.reduce((sum,s)=>sum+(s.day===d?s[field]:0),0)};
    });
    const max=Math.max(1,...values.map(x=>x.n));
    return `<section class="fr-card"><h3>${label}</h3><div class="user-chart chart-${f}" data-length="${days}" style="--days:${days}">${values.map(({d,n})=>{
      const title=short(d)+" · "+n;
      return `<a title="${title}" aria-label="${label}, ${title}" href="${url({...reset,filter:f,day:d})}" aria-current="${day===d&&filter===f}"><i style="height:${n/max*78}%"></i><b>${n||""}</b><small>${new Date(d*86400000).getUTCDate()}</small></a>`;
    }).join("")}</div><div class="fr-line ad-between"><small>${short(today-days+1)}</small><small>UTC</small><small>${short(today)}</small></div></section>`;
  }
  root.innerHTML=`<div class="fr-line ad-between"><h2>${t("Пользователи","Users","用户")}</h2><div class="fr-line">${[7,30].map(d=>link(d+" "+t("дней","days","天"),{...reset,days:d},days===d)).join("")}<button data-refresh>↻ ${t("Обновить","Refresh","刷新")}</button></div></div>
    <div class="ad-metrics">${metric(t("Всего аккаунтов","Total accounts","账户总数"),totals.total,"all")}${metric(t("Новые за период","New accounts","新增用户"),totals.fresh,"new")}${metric(t("Писали за период","Active authors","活跃作者"),totals.active,"active")}</div>
    <div class="user-charts">${chart(t("Регистрации","Registrations","注册人数"),"new","fresh")}${chart(t("Авторы по дням","Daily authors","每日作者"),"active","active")}</div>
    <small>${t("Нажмите на столбец, чтобы увидеть участников за день. Учитываются только открытые темы, идеи и ответы.","Select a bar to see that day’s users. Only visible topics, ideas and replies count.","点击柱形查看当天用户。只统计公开主题、建议和回复。")}</small>
    <section class="fr-card user-list"><div class="fr-line ad-between"><h3>${filter==="all"?all:(filter==="new"?fresh:active)+" · "+period} · ${data.matches}</h3>
    <form class="fr-line"><input type="search" name="q" maxlength="25" placeholder="${t("Поиск по нику","Find username","查找用户名")}" aria-label="${t("Ник","Username","用户名")}" value="${esc(p.get("q")||"")}"><button class="btn">${t("Найти","Search","搜索")}</button>${p.has("q")||filter!=="all"?link(t("Сбросить","Reset","重置"),reset):""}</form></div>
    ${data.rows.map(r=>`<a class="user-row" href="${url({handle:r.handle})}"><strong>@${esc(r.handle)}</strong><small>${t("Регистрация","Joined","注册")} · ${date(r.joined)}</small><small>${t("Публикации","Posts","发帖")} · ${r.n}</small><span>→</span></a>`).join("")||`<p>${t("Нет пользователей по этому фильтру","No matching users","没有匹配的用户")}</p>`}${paging}</section>`;
  for(const el of root.querySelectorAll(".user-charts section")){
    el.scrollLeft=el.scrollWidth;
    const selected=el.querySelector('[aria-current=true]');
    if(selected)el.scrollLeft+=selected.getBoundingClientRect().left-el.getBoundingClientRect().left-el.clientWidth/2;
  }
  if(day||p.has("q")||page>1)root.querySelector(".user-list").scrollIntoView({block:"nearest"});
  root.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    const input=e.currentTarget.elements.q;
    const q=input.value.trim().toLowerCase().replace(/^@/,"");
    if(!/^[a-z0-9_]{0,24}$/.test(q)){input.setCustomValidity(t("Проверьте ник","Check username","请检查用户名"));input.reportValidity();input.oninput=()=>input.setCustomValidity("");return}
    location.hash=url({q,page:null}).replaceAll("&amp;","&");
  };
}
