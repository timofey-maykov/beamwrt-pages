import { attachRail } from "./rail.js";
import { draw } from "./beam.js";
import { applicable } from "./fixes.js";
import { siteRoot } from "./site-path.js";

const symbols = {
  "community/talk":"message-circle", devices:"router", routers:"network", build:"settings-2", store:"package",
  fixes:"wrench", releases:"layers", install:"download", update:"refresh-cw",
  demo:"play", themes:"monitor", learn:"book-open", docs:"book-open",
  help:"activity", sos:"rotate-ccw", stability:"shield-check", status:"server",
  about:"circle-help", community:"messages-square", support:"heart"
};

export function sidebar(groups, {names,icon,t,signal}) {
  const rail = document.createElement("aside");
  rail.id = "device-rail";
  rail.setAttribute("aria-label",t("Личный кабинет","Dashboard","控制面板"));
  const item = k => `<a href="#${k}">${icon(symbols[k] || "layout-dashboard")}${k==="home"?t("Главная","Home","首页"):names[k]}</a>`;
  const pinned = ["home","routers","fixes","store","community/talk"];
  rail.innerHTML = `<div class="beam-signature" translate="no"><a href="#home"><img src="${siteRoot}assets/logo.svg" width="32" height="32" alt="">Beam <span>WRT</span></a></div>`+pinned.map(item).join("")+groups.map(([heading,keys],index) =>
    `<details name="device-sections"${index===0?" open":""}><summary>${icon(["layers","play","circle-help","heart"][index])}${heading}</summary>${keys.filter(k=>!pinned.includes(k)).map(item).join("")}</details>`
  ).join("");
  document.querySelector("header").after(rail);
  attachRail(rail,{t,signal});
}

export function mountHome(shadow,{t,icon,names,models}) {
  const hero=shadow.querySelector(".hero");
  const body=shadow.querySelector(".features").parentNode;
  const news=hero.querySelector(".bulletin");
  const links=hero.querySelector(".actions");
  const lab=hero.querySelector(".browser-launch");
  const release=hero.querySelector(".badge");
  const main=document.createElement("section");
  main.className="wrap entry";
  const action=(id,title,symbol,primary=false)=>`<a class="btn ${primary?"primary":""}" href="#${id}">${icon(symbol)}${title}</a>`;
  main.innerHTML=`<div class="personal" hidden></div>
    <div class="intro">
      <div class="pitch">
        <a class="current-release" href="#releases"><i></i>Beam WRT ${models[0].version} · ${t("Что нового","What's new","更新内容")} ${icon("arrow-right")}</a>
        <h1 translate="no">Beam <span>WRT</span></h1>
        <p>${t("Прошивка для роутеров на базе OpenWrt. Управляйте Wi-Fi, VPN и домашними сервисами в одном интерфейсе.","OpenWrt firmware for routers. Manage Wi-Fi, VPN and home services in one place.","基于 OpenWrt 的路由器固件，在一个界面中管理 Wi-Fi、VPN 和家庭服务。")}</p>
        <div class="entry-actions">${action("install",t("Скачать и установить","Download & install","下载并安装"),"download",true)}${action("update",t("Обновить","Upgrade","升级"),"refresh-cw")}</div>
      </div>
      <div class="model-choice">
      ${models.slice(0,3).map(d=>`<a href="#devices/${d.id}"><img alt="" src="${siteRoot}assets/${d.art}"><div><small>${t("Поддерживается","Supported","已支持")}</small><strong>${d.name}</strong>${d.model} · Beam WRT ${d.version}</div>${icon("chevron-right")}</a>`).join("")}
      <a class="suggest" href="#devices/request">${t("Предложить другую модель","Request another model","申请其他型号")}${icon("arrow-right")}</a>
      </div>
    </div>
    <h2 class="entry-title">${t("С чего начать","Get started","快速入门")}</h2>
    <div class="task-links"></div>`;
  const visual=hero.querySelector(".visual");
  main.querySelector(".intro").prepend(visual);
  const latest=models[0].history?.find(item=>item.version===models[0].version);
  if(latest){
    const note=document.createElement("p");
    note.className="release-note";
    note.textContent=t(latest.notes.ru,latest.notes.en,latest.notes.zh);
    main.querySelector(".pitch").append(note);
  }
  const tools=document.createElement("div");
  tools.className="release-tools";
  links.querySelector("a").remove();
  const demo=document.createElement("a");
  demo.href="#demo";
  demo.textContent=names.demo;
  tools.append(demo);
  main.querySelector(".entry-actions").after(tools);
  hero.replaceWith(main);
  draw(visual.querySelector("canvas"));
  const more=document.createElement("section");
  more.className="project-info";
  links.append(lab,release);
  const shortcuts=document.createElement("a");
  shortcuts.href="#devices";
  shortcuts.textContent=names.devices;
  shortcuts.className="btn";
  links.append(shortcuts);
  more.append(links);
  if(news)more.append(news);
  body.prepend(more);
}

export function updateHome(shadow,devices,{t,icon,names,models,lang,esc}){
  const entry=shadow?.querySelector(".entry");
  if(!entry)return;
  const linked=devices.length>0;
  const personal=entry.querySelector(".personal");
  personal.hidden=!linked;
  entry.querySelector(".intro").hidden=linked;
  entry.querySelector(".entry-title").textContent=t("Быстрый доступ","Quick access","快捷操作");
  const tasks=linked?[
    ["fixes",names.fixes,t("Проверить версии пакетов","Check package versions","检查软件包版本")],
    ["store",names.store,t("Найти пакет для роутера","Find a router package","查找软件包")],
    ["help",names.help,t("Проверить подключение","Check connectivity","检查连接")]
  ]:[
    ["docs",names.docs,t("Установка, настройка и восстановление","Installation, setup and recovery","安装、设置和恢复")],
    ["store",names.store,t("Найти пакет для роутера","Find a router package","查找软件包")],
    ["help",t("Возникла проблема","Something went wrong","遇到问题"),t("Найти решение по симптомам","Find a solution by symptom","按症状查找解决方案")]
  ];
  entry.querySelector(".task-links").innerHTML=tasks.map(([key,title,text])=>
    `<a href="#${key}"><span class="entry-icon">${icon(symbols[key])}</span>${icon("arrow-up-right")}<strong>${title}</strong>${text}</a>`).join("");
  const visual=entry.querySelector(".visual");
  if(!linked && !entry.querySelector(".intro").contains(visual))
    entry.querySelector(".intro").prepend(visual);
  personal.replaceChildren();
  if(!linked)return;
  personal.innerHTML=`<h1>${t("Моя сеть","My network","我的网络")}</h1>`+devices.map(r=>{
    const model=models.find(d=>d.board===r.model);
    const date=new Date(r.updated*1000);
    const pending=applicable(r);
    return `<article class="router-report"><div><small>${t("В профиле","Linked","已关联")} · ${esc(r.id.slice(0,6))}</small>
      <h2>${esc(model?.name || r.model)}</h2>
      <p class="report-time">Beam WRT ${esc(r.version)}<br>${t("Последний отчёт","Last report","上次报告")} ${Number.isFinite(date.getTime())?date.toLocaleString(lang,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"—"}</p>
      <div class="entry-actions"><a class="btn primary" href="#routers">${icon("router")}${names.routers}</a>
      <a class="btn" href="#fixes/${encodeURIComponent(r.id)}">${icon("wrench")}${names.fixes}${pending.length?' · '+pending.length:''}</a></div>
      ${pending.length?`<p class="pending-names">${pending.slice(0,3).map(f=>esc(t(...f.title))).join(" · ")}</p>`:""}</div>
      ${model?`<img alt="" src="${siteRoot}assets/${model.art}">`:""}</article>`;
  }).join("");
  personal.querySelector(".router-report").prepend(visual);
}
