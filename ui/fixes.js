import {fixes} from "./fix-data.js";
export {fixes};

export function recoveryHint(router){
  if(router.model!=="xiaomi,be7000" || router.version!=="1.6.8")return "";
  const addon=router.appliedFixes?.find(x=>x.startsWith("be7000-addons-fix@"));
  // Older managers report only targets already reached. Missing data is inconclusive.
  if(!addon)return "unknown";
  return addon==="be7000-addons-fix@1.6.8-r9"?"r9":"";
}
function recoveryGuide(t){
  return `<aside class="panel fix-repair">
    <h2>${t("r9 → r12. LuCI пишет «Установка не подтверждена»?","r9 → r12. Does LuCI say “Installation not confirmed”?","r9 → r12。LuCI 提示“未确认安装”？")}</h2>
    <p>${t("Только для Xiaomi BE7000 с Beam WRT 1.6.8, если be7000-addons-fix остаётся на r9 после неудачного обновления. С r10 и выше пропустите инструкцию для r9.","Only for Xiaomi BE7000 on Beam WRT 1.6.8 if be7000-addons-fix stays on r9 after a failed update. Skip these r9 steps on r10 or later.","仅适用于 Beam WRT 1.6.8 的 Xiaomi BE7000，且更新失败后 be7000-addons-fix 仍为 r9。r10 或更高版本请跳过这些 r9 步骤。")}</p>
    <ol>
      <li>${t("В LuCI откройте «Система → Программное обеспечение» и нажмите «Обновить списки».","In LuCI open System → Software and click Update lists.","在 LuCI 中打开「系统 → 软件包」，点击「更新列表」。")}</li>
      <li>${t("В поле установки по имени введите","In the install-by-name field enter","在按名称安装的输入框中输入")} <code>beam-repair-r9</code> ${t("и подтвердите установку.","and confirm installation.","并确认安装。")}</li>
      <li>${t("Обновите страницу. В разделе «Система → Beam WRT» нажмите «Проверить сейчас» и подтвердите обновление установщика до r8, если оно доступно.","Reload the page. Under System → Beam WRT click Check now and confirm the r8 manager update if offered.","刷新页面，在「系统 → Beam WRT」点击「立即检查」，如有提示，请确认将安装器更新至 r8。")}</li>
    </ol>
    <p>${t("Если r9 ставили файлом и возник конфликт версий, через «Загрузить пакет» установите","If you installed r9 from a file and see a version conflict, use Upload Package to install","如果通过文件安装 r9 后出现版本冲突，请使用「上传软件包」安装")} <a href="https://timofey-maykov.github.io/be7000-openwrt/feed/beam-1.6.0/aarch64_cortex-a73/base/be7000-addons-fix-1.6.8-r12.apk">be7000-addons-fix r12</a>.</p>
  </aside>`;
}
export function applicable(router){
  return fixes.filter(f=>router.model===f.model && router.version===f.release &&
    (router.appliedFixes || f.pkg==="beam-fixes") && !router.appliedFixes?.includes(f.pkg+"@"+f.version));
}
export function homeFixes(shadow,t){
  const a=document.createElement("a");
  a.href="#fixes";
  a.className="home-fixes";
  a.textContent=t("Каталог исправлений","Fix catalog","修复目录")+" · "+fixes[0].release+" ↗";
  shadow.querySelector(".pitch").append(a);
  const account=document.querySelector("#account");
  if(account?.dataset.fixCheck)personalHome(a,t);
}
function personalHome(link,t){
  if(link)link.textContent=t("Мои исправления","My fixes","我的修复")+" · "+fixes[0].release+" ↗";
}
export function showFixes(root,t,pkg,signal){
  let previous, busy=false;
  const paint=(selected,personal,guide=false)=>{
    const state=guide+":"+personal+":"+selected.map(f=>f.pkg).join(",");
    if(previous===state || signal.aborted)return;
    previous=state;
    const other=personal?fixes.filter(f=>!selected.includes(f)):[];
    const more=other.length?'<details class="panel"><summary>'+t("Все остальные исправления и инструкции","Other fixes and instructions","其他修复及说明")+'</summary>'+other.map(f=>`<p><a href="#fixes/${f.pkg}">${t(...f.title)} · ${f.version}</a></p>`).join("")+'</details>':"";
    if(personal && !selected.length){
      root.innerHTML='<p class="description">'+t("Все доступные исправления установлены.","All available fixes are installed.","所有可用修复均已安装。")+'</p>'+more;
      return;
    }
  root.innerHTML=(guide?recoveryGuide(t):"")+`<p class="description">${t("Обновления без перепрошивки. Проверьте модель и версию в LuCI. Если в LuCI есть «Система → Beam WRT → Исправления», выберите «Установить всё» или отдельный пакет. Для установки по SSH откройте нужную карточку.","Updates without reflashing. Check the model and release in LuCI. If available, use System → Beam WRT → Fixes in LuCI to install one or all updates. For SSH, open a card below.","无需刷机。请在 LuCI 核对型号和版本，如有「系统 → Beam WRT → 修复」，可安装单个或全部修复。也可展开下方 SSH 命令。")}</p>
  <div class="fix-cards">${selected.map(f=>`<article class="panel">
  <small>Xiaomi BE7000 · Beam WRT ${f.release}</small>
  <h2>${t(...f.title)} <code>${f.version.split("-").pop()}</code></h2>
  <p>${t(...f.text)}</p>
  ${f.usage?`<h3>${t("Как пользоваться","How to use","使用方法")}</h3><p>${t(...f.usage)}</p>`:""}
  ${f.rollback?`<h3>${t("Как вернуть настройки","How to revert","如何恢复")}</h3><p>${t(...f.rollback)}</p>`:""}
  ${!f.reboot?`<p>${t("Установка без перезагрузки","No reboot on installation","安装无需重启")}</p>`:""}
  ${f.reboot?`<strong>${t("После обновления драйвера перезагрузите роутер. Связь прервётся.","Reboot required. Connectivity will be interrupted.","需要重启，网络将中断。")}</strong>`:""}
  <details ${pkg===f.pkg?"open":""}><summary>${t("Установка по SSH","Install via SSH","通过 SSH 安装")}</summary><pre>apk update &amp;&amp; apk add --upgrade ${f.pkg}</pre></details>
  </article>`).join("")}</div>`+more;
  };
  async function refresh(){
    if(signal.aborted || busy)return;
    busy=true;
    try{
      const res=await fetch("https://api.beamwrt.cc/site/devices",{method:"POST",credentials:"include",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list"}),
        signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
      if(res.status===401)return paint(fixes,false,true);
      if(!res.ok)throw Error();
      const {devices}=await res.json();
      const linked=devices.filter(r=>fixes.some(f=>r.model===f.model&&r.version===f.release));
      if(!linked.length)return paint(fixes,false,true);
      const target=linked.find(r=>r.id===pkg);
      const routers=target?[target]:linked;
      paint(fixes.filter(f=>routers.some(r=>applicable(r).includes(f))),true,routers.some(r=>recoveryHint(r)));
    }catch{
      if(!previous&&!signal.aborted)root.textContent=t("Не удалось проверить установленные исправления. Повторим запрос через минуту.","Could not check installed fixes. Retrying in a minute.","无法检查已安装的修复，一分钟后重试。");
    }finally{busy=false}
  }
  if(fixes.some(f=>f.pkg===pkg)){
    paint(fixes.filter(f=>f.pkg===pkg),false,true);
    return;
  }
  const timer=setInterval(()=>{if(!document.hidden)refresh()},60000);
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()},{signal});
  refresh();
}
export async function fixNotice(account,handle,t,signal){
  if(account.dataset.fixCheck || location.hostname!=="beamwrt.cc")return;
  account.dataset.fixCheck="1";
  personalHome(document.querySelector("#view")?.shadowRoot?.querySelector(".home-fixes"),t);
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
