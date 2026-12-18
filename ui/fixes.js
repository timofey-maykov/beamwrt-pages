export const fixes = [
  {pkg:"beam-fixes", version:"1.6.8-r3",
    title:["Установщик исправлений","Fix manager","修复管理器"],
    text:["Установите по SSH один раз и обновите вкладку LuCI. В разделе «Система → Beam WRT» появятся проверка и установка исправлений. Привязанный роутер сообщит сайту, какие исправления уже стоят.","Install once via SSH, then reload LuCI. Check and install fixes under System → Beam WRT. Linked routers report applied fixes to the site.","通过 SSH 安装一次并刷新 LuCI。在系统 → Beam WRT 中检查和安装修复。绑定的路由器会同步已安装的修复。"]},
  {pkg:"kmod-ath12k", version:"7.3.8.7.2-r8", reboot:true,
    title:["Драйвер Wi-Fi","Wi-Fi driver","无线驱动"],
    text:["Убирает лишнее ожидание ответа о регионе при переключении MLO. Включает исправление учёта восьми клиентов из r7.","Avoids a redundant wait for country replies when switching MLO modes. Includes the eight-user fix from r7.","切换 MLO 模式时避免重复等待地区响应，包含 r7 的八用户统计修复。"]},
  {pkg:"be7000-mlo-fix", version:"1.6.8-r2",
    title:["Режимы MLO","MLO modes","MLO 模式"],
    text:["Исправляет переключение режимов 5 ГГц и восстановление настроек. Добавляет диагностику радиомодулей в LuCI.","Fixes 5 GHz mode switching and settings restoration. Adds radio diagnostics in LuCI.","修复 5 GHz 模式切换与配置恢复，在 LuCI 中添加无线诊断。"]},
  {pkg:"be7000-addons-fix", version:"1.6.8-r6",
    title:["Проверить сейчас в LuCI","Check now in LuCI","LuCI 立即检查"],
    text:["В разделе Система → Beam WRT → Исправления появилась кнопка Проверить сейчас. Она обновляет список без установки пакетов. После следующих обновлений дополнений страница обновится сама, если нет несохранённых изменений. При переходе со старой версии может понадобиться один раз обновить страницу. Включает Система → Beam Recovery. На сайте в разделе Роутеры заранее разрешите восстановление только для личного устройства. По умолчанию выключено. Сохраняет исправления Дополнений и установку Vantage.","Use Check now under System → Beam WRT → Fixes to refresh the list without installing packages. Includes System → Beam Recovery. Future add-on updates reload this page automatically if there are no pending changes. Older versions may need one initial refresh. Opt in under Routers on the site only for a private device. Off by default. Includes the Add-ons fixes and Vantage installer.","在系统 → Beam WRT → 修复中点击立即检查，仅刷新列表，不会安装软件包。包含系统 → Beam Recovery。后续扩展更新完成后，若没有待处理的更改，页面会自动刷新。从旧版升级时可能需要手动刷新一次。仅为自用设备在网站路由器页面提前启用恢复。默认关闭。保留扩展修复和 Vantage 安装功能。"]}
].map(f=>({...f,model:"xiaomi,be7000",release:"1.6.8",abi:"633d07812d0a02b6c9911f82074f5e29"}));

export function applicable(router){
  return fixes.filter(f=>router.model===f.model && router.version===f.release &&
    (router.appliedFixes || f.pkg==="beam-fixes") && !router.appliedFixes?.includes(f.pkg+"@"+f.version));
}
export function homeFixes(shadow,t){
  const a=document.createElement("a");
  a.href="#fixes";
  a.className="home-fixes";
  a.textContent=t("Исправления","Fixes","修复")+" · "+fixes[0].release+"  /  "+fixes.map(f=>t(...f.title)).join(" · ")+" ↗";
  shadow.querySelector(".pitch").append(a);
  const account=document.querySelector("#account");
  if(account?.dataset.fixCheck)personalHome(a,t);
}
function personalHome(link,t){
  if(link)link.textContent=t("Мои исправления","My fixes","我的修复")+" · "+fixes[0].release+" ↗";
}
export function showFixes(root,t,pkg,signal){
  let previous, busy=false;
  const paint=(selected,personal)=>{
    const state=personal+":"+selected.map(f=>f.pkg).join(",");
    if(previous===state || signal.aborted)return;
    previous=state;
    if(personal && !selected.length){
      root.innerHTML='<p class="description">'+t("Все доступные исправления установлены.","All available fixes are installed.","所有可用修复均已安装。")+'</p>';
      return;
    }
  root.innerHTML=`<p class="description">${t("Обновления без перепрошивки. Проверьте модель и версию в LuCI. Если в LuCI есть «Система → Beam WRT → Исправления», выберите «Установить всё» или отдельный пакет. Для установки по SSH откройте нужную карточку.","Updates without reflashing. Check the model and release in LuCI. If available, use System → Beam WRT → Fixes in LuCI to install one or all updates. For SSH, open a card below.","无需刷机。请在 LuCI 核对型号和版本，如有「系统 → Beam WRT → 修复」，可安装单个或全部修复。也可展开下方 SSH 命令。")}</p>
  <div class="fix-cards">${selected.map(f=>`<article class="panel">
  <small>Xiaomi BE7000 · Beam WRT ${f.release}</small>
  <h2>${t(...f.title)} <code>${f.version.split("-").pop()}</code></h2>
  <p>${t(...f.text)}</p>
  ${f.reboot?`<strong>${t("После обновления драйвера перезагрузите роутер. Связь прервётся.","Reboot required. Connectivity will be interrupted.","需要重启，网络将中断。")}</strong>`:""}
  <details ${pkg===f.pkg||personal&&f.pkg==="beam-fixes"?"open":""}><summary>${t("Установка по SSH","Install via SSH","通过 SSH 安装")}</summary><pre>apk update &amp;&amp; apk add --upgrade ${f.pkg}</pre></details>
  </article>`).join("")}</div>`;
  };
  async function refresh(){
    if(signal.aborted || busy)return;
    busy=true;
    try{
      const res=await fetch("https://api.beamwrt.cc/site/devices",{method:"POST",credentials:"include",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list"}),
        signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
      if(res.status===401)return paint(fixes,false);
      if(!res.ok)throw Error();
      const {devices}=await res.json();
      const linked=devices.filter(r=>fixes.some(f=>r.model===f.model&&r.version===f.release));
      if(!linked.length)return paint(fixes,false);
      const target=linked.find(r=>r.id===pkg);
      const routers=target?[target]:linked;
      paint(fixes.filter(f=>routers.some(r=>applicable(r).includes(f))),true);
    }catch{if(!previous)paint(fixes,false)}finally{busy=false}
  }
  const timer=setInterval(()=>{if(!document.hidden)refresh()},60000);
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()},{signal});
  refresh();
}
export async function fixNotice(account,handle,t,signal){
  if(account.dataset.fixCheck || location.hostname!=="beamwrt.cc")return;
  account.dataset.fixCheck="1";
  for(const host of document.querySelectorAll("[data-light]"))personalHome(host.shadowRoot?.querySelector(".home-fixes"),t);
  let bar, timer, pending=false;
  function clear(){
    bar?.remove();
    bar=null;
    clearInterval(timer);
  }
  signal.addEventListener("abort",clear,{once:true});
  async function refresh(){
   if(pending||signal.aborted||!account.isConnected)return;
   pending=true;
   try{
    const res=await fetch("https://api.beamwrt.cc/site/devices",{method:"POST",credentials:"include",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list"}),
      signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
    if(!res.ok){if(res.status===401)clear();return;}
    const data=await res.json();
    if(signal.aborted || !account.isConnected || data.handle!==handle)return;
    const matches=fixes.filter(f=>data.devices.some(r=>applicable(r).includes(f)));
    if(!matches.length){clear();return;}
    const key="beam-fixes:"+handle;
    const revision=fixes.filter(f=>data.devices.some(r=>r.model===f.model&&r.version===f.release)).map(f=>f.pkg+"@"+f.version).join(",");
    if(localStorage.getItem(key)===revision){clear();return;}
    if(bar?.dataset.revision===revision)return;
    clear();
    bar=document.createElement("aside");
    bar.dataset.revision=revision;
    bar.className="fix-notice";
    const link=document.createElement("a");
    link.href="#fixes";
    link.textContent=t("Опубликованы исправления для вашего","Fixes published for your","已发布修复")+" Xiaomi BE7000 · "+matches[0].release+" ↗";
    const close=document.createElement("button");
    close.textContent="×";
    close.setAttribute("aria-label",t("Скрыть до следующего выпуска","Dismiss until the next release","关闭至下次发布"));
    link.onclick=close.onclick=()=>{clear();try{localStorage.setItem(key,revision)}catch{}};
    bar.append(link,close);
    document.querySelector("header").after(bar);
    timer=setInterval(()=>{if(!document.hidden)refresh()},60000);
   }catch{}finally{pending=false}
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden && bar)refresh()},{signal});
  await refresh();
}
