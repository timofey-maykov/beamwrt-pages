export const fixes = [
  {pkg:"kmod-ath12k", version:"7.3.8.7.2-r8", reboot:true,
    title:["Драйвер Wi-Fi","Wi-Fi driver","无线驱动"],
    text:["Убирает лишнее ожидание ответа о регионе при переключении MLO. Включает исправление учёта восьми клиентов из r7.","Avoids a redundant wait for country replies when switching MLO modes. Includes the eight-user fix from r7.","切换 MLO 模式时避免重复等待地区响应，包含 r7 的八用户统计修复。"]},
  {pkg:"be7000-mlo-fix", version:"1.6.8-r2",
    title:["Режимы MLO","MLO modes","MLO 模式"],
    text:["Исправляет переключение режимов 5 ГГц и восстановление настроек. Добавляет диагностику радиомодулей в LuCI.","Fixes 5 GHz mode switching and settings restoration. Adds radio diagnostics in LuCI.","修复 5 GHz 模式切换与配置恢复，在 LuCI 中添加无线诊断。"]},
  {pkg:"be7000-addons-fix", version:"1.6.8-r1",
    title:["Дополнения LuCI","LuCI add-ons","LuCI 扩展"],
    text:["Исправляет работу страницы «Дополнения». После установки обновите вкладку LuCI.","Fixes the Add-ons page. Reload the LuCI tab after installation.","修复扩展页面，安装后请刷新 LuCI。"]}
].map(f=>({...f,model:"xiaomi,be7000",release:"1.6.8",abi:"633d07812d0a02b6c9911f82074f5e29"}));

export function applicable(router){
  return fixes.filter(f=>router.model===f.model && router.version===f.release &&
    !router.appliedFixes?.includes(f.pkg+"@"+f.version));
}
export function homeFixes(shadow,t){
  const a=document.createElement("a");
  a.href="#fixes";
  a.className="home-fixes";
  a.textContent=t("Исправления","Fixes","修复")+" · "+fixes[0].release+"  /  "+fixes.map(f=>t(...f.title)).join(" · ")+" ↗";
  shadow.querySelector(".pitch").append(a);
}
export function showFixes(root,t,pkg){
  root.innerHTML=`<p class="description">${t("Обновления без перепрошивки. Проверьте модель и версию в LuCI. Если в LuCI есть «Система → Beam WRT → Исправления», выберите «Установить всё» или отдельный пакет. Для установки по SSH откройте нужную карточку.","Updates without reflashing. Check the model and release in LuCI. If available, use System → Beam WRT → Fixes in LuCI to install one or all updates. For SSH, open a card below.","无需刷机。请在 LuCI 核对型号和版本，如有「系统 → Beam WRT → 修复」，可安装单个或全部修复。也可展开下方 SSH 命令。")}</p>
  <div class="fix-cards">${fixes.map(f=>`<article class="panel">
  <small>Xiaomi BE7000 · Beam WRT ${f.release}</small>
  <h2>${t(...f.title)} <code>${f.version.split("-").pop()}</code></h2>
  <p>${t(...f.text)}</p>
  ${f.reboot?`<strong>${t("После обновления драйвера перезагрузите роутер. Связь прервётся.","Reboot required. Connectivity will be interrupted.","需要重启，网络将中断。")}</strong>`:""}
  <details ${pkg===f.pkg?"open":""}><summary>${t("Установка по SSH","Install via SSH","通过 SSH 安装")}</summary><pre>apk update &amp;&amp; apk add --upgrade ${f.pkg}</pre></details>
  </article>`).join("")}</div>`;
}
export async function fixNotice(account,handle,t,signal){
  if(account.dataset.fixCheck || location.hostname!=="beamwrt.cc")return;
  account.dataset.fixCheck="1";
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
