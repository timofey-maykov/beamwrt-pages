import {fixes as allFixes} from "./fix-data.js";
export const fixes=allFixes.filter(f=>!f.paused&&!f.installedOnly);
const recoveryAvailable=!allFixes.some(f=>f.paused&&["beam-fixes","be7000-addons-fix"].includes(f.pkg));

export function recoveryHint(router){
  if(!recoveryAvailable)return "";
  if(router.model!=="xiaomi,be7000" || router.version!=="1.6.8")return "";
  const addon=router.appliedFixes?.find(x=>x.startsWith("be7000-addons-fix@"));
  // Older managers report only targets already reached. Missing data is inconclusive.
  if(!addon)return "unknown";
  return addon==="be7000-addons-fix@1.6.8-r9"?"r9":"";
}
function recoveryGuide(t){
  const addon=fixes.find(f=>f.pkg==="be7000-addons-fix" && f.release==="1.6.8" && f.model==="xiaomi,be7000");
  if(!addon || !/^1\.6\.8-r[0-9]+$/.test(addon.version))return "";
  const file=addon.pkg+"-"+addon.version+".apk";
  return `<aside class="panel fix-repair">
    <h2>${t("LuCI пишет «Установка не подтверждена»?","Does LuCI say “Installation not confirmed”?","LuCI 提示“未确认安装”？")}</h2>
    <p>${t("Только для Xiaomi BE7000 с Beam WRT 1.6.8, если be7000-addons-fix остаётся на r9 после неудачного обновления. С r10 и выше пропустите инструкцию для r9.","Only for Xiaomi BE7000 on Beam WRT 1.6.8 if be7000-addons-fix stays on r9 after a failed update. Skip these r9 steps on r10 or later.","仅适用于 Beam WRT 1.6.8 的 Xiaomi BE7000，且更新失败后 be7000-addons-fix 仍为 r9。r10 或更高版本请跳过这些 r9 步骤。")}</p>
    <ol>
      <li>${t("В LuCI откройте «Система → Пакеты» и нажмите «Обновить списки».","In LuCI open System → Software and click Update lists.","在 LuCI 中打开「系统 → 软件包」，点击「更新列表」。")}</li>
      <li>${t("В поле установки по имени введите","In the install-by-name field enter","在按名称安装的输入框中输入")} <code>beam-repair-r9</code> ${t("и подтвердите установку.","and confirm installation.","并确认安装。")}</li>
      <li>${t("Обновите страницу. В разделе «Система → Beam WRT» нажмите «Проверить сейчас» и подтвердите обновление установщика, если оно доступно.","Reload the page. Under System → Beam WRT click Check now and confirm the manager update if offered.","刷新页面，在「系统 → Beam WRT」点击「立即检查」，如有提示，请确认将安装器更新。")}</li>
    </ol>
    <p>${t("Если r9 ставили файлом и возник конфликт версий, через «Загрузить пакет» установите","If you installed r9 from a file and see a version conflict, use Upload Package to install","如果通过文件安装 r9 后出现版本冲突，请使用「上传软件包」安装")} <a href="https://timofey-maykov.github.io/be7000-openwrt/feed/beam-1.6.0/aarch64_cortex-a73/base/${file}">${file}</a>.</p>
  </aside>`;
}
const manager=fixes.find(f=>f.pkg==="beam-fixes" && f.roamd && !allFixes.some(a=>a.installedOnly && a.pkg==="roamd" && a.release===f.release));
const personalFixes=manager?[...fixes,{
  model:manager.model,release:manager.release,abi:manager.abi,pkg:"roamd",version:manager.roamd,
  title:["Роуминг Wi-Fi · roamd","Wi-Fi roaming · roamd","Wi-Fi 漫游 · roamd"],
  summary:["Исправления RRM и диагностика задержек","RRM fixes and latency diagnostics","RRM 修复和延迟诊断"],
  text:["В LuCI откройте Система → Beam WRT → Исправления и обновите roamd.",
    "Update roamd in LuCI under System → Beam WRT → Fixes.","在 LuCI 系统 → Beam WRT → 修复中更新 roamd。"]
}]:[...fixes];
const zmManager=fixes.find(f=>f.model==="xiaomi,be7000" && f.release==="1.6.8" &&
  f.pkg==="beam-fixes" && /^1[.]6[.]8-r28$/.test(f.version));
const optional=allFixes.filter(f=>f.installedOnly);
personalFixes.push(...optional.filter(f=>!f.paused));
if(zmManager&&!optional.some(f=>f.pkg==="zapret-manager-beam"&&f.release===zmManager.release)) personalFixes.push({
  model:zmManager.model,release:zmManager.release,abi:zmManager.abi,
  pkg:"zapret-manager-beam",version:"9.90.3.97-r11",title:Array(3).fill("Zapret Manager"),
  summary:["Настройки Zapret2 и 21 стратегия Flowseal","Zapret2 settings and 21 Flowseal strategies","Zapret2 设置和 21 个 Flowseal 策略"],
  text:["В LuCI откройте Система → Beam WRT → Исправления и обновите Zapret Manager. В веб-панели Zapret2 можно выбрать стратегию и вернуть предыдущие настройки.",
    "Update Zapret Manager in System → Beam WRT → Fixes. The Zapret2 web panel lets you select a strategy and restore previous settings.",
    "请在系统 → Beam WRT → 修复中更新 Zapret Manager。可在 Zapret2 网页中选择策略或恢复上一次设置。"]
});
export function applicable(router){
  return personalFixes.filter(f=>f.installedOnly ?
    router.model===f.model && router.version===f.release && router.appliedFixes?.includes("pending-"+f.pkg+"@"+f.version) :(f.pkg!=="roamd" || router.appliedFixes?.some(x=>x==="pending-roamd@1.2.0_p1-r4" || /^roamd@1[.]2[.]0_p1-r[23]$/.test(x))) &&
    (f.pkg!=="zapret-manager-beam" || router.appliedFixes?.some(x=>/^zapret-manager-beam@9[.]90[.]3[.]97-r([1-9]|10)$/.test(x))) &&
    !f.standalone && router.model===f.model && router.version===f.release &&
    (router.appliedFixes || f.pkg==="beam-fixes") && !router.appliedFixes?.includes(f.pkg+"@"+f.version));
}
function pendingFor(routers){
  const pending=new Set(routers.flatMap(applicable));
  return personalFixes.filter(f=>pending.has(f));
}
function releasesOf(items,key="release"){
  return [...new Set(items.map(item=>item[key]))].join(", ");
}
export function homeFixes(shadow,t){
  const a=document.createElement("a");
  a.href="#fixes";
  a.className="home-fixes";
  a.textContent=t("Каталог исправлений","Fix catalog","修复目录")+" ↗";
  (shadow.querySelector(".release-tools")||shadow.querySelector(".pitch")).append(a);
  const account=document.querySelector("#account");
  if(account?.dataset.fixCheck)personalHome(a,t);
}
function personalHome(link,t){
  if(link)link.textContent=t("Мои исправления","My fixes","我的修复")+" ↗";
}
// A bundle may have a separate signed upgrade path for each previously installed revision.
// Only the canonical entry describes the feature. Eligibility remains device-specific.
export function publicBundles(version){
  return allFixes.filter(f=>f.release===version && f.model==="xiaomi,be7000" &&
    f.installedOnly && !f.paused && /^bundle-/.test(f.pkg) && !/-(?:up|upgrade|r[0-9]+)$/.test(f.pkg));
}
export function showFixes(root,t,pkg,signal,icon=()=>"",release,stable){
  if(pkg==="zapret-manager-beam" || optional.some(f=>f.pkg===pkg)){
    const item=personalFixes.find(f=>f.pkg===pkg && (!release || release===f.release));
    root.textContent=item?t(...item.title)+" · "+item.version+" · "+t(...item.summary)+". "+t(...item.text):
      t("Обновление сейчас недоступно","Update currently unavailable","更新暂不可用");
    return;
  }
  if(pkg==="beam-remote"){
    const mgr=allFixes.find(f=>f.pkg==="beam-fixes" && f.release==="1.6.8");
    if(!mgr || mgr.paused || (release && release!==mgr.release) || Number(mgr.version.split("-r")[1])<26){
      root.textContent=t("Обновление службы сейчас недоступно","Service update currently unavailable","服务更新暂不可用");
      return;
    }
    root.textContent=t(
      "Служба удалённого управления 1.0-r2 исправляет обрыв LuCI при выключенном SSH. В локальной LuCI откройте «Система → Beam WRT → Исправления», обновите установщик до r26 или новее и нажмите «Проверить сейчас». Установите обновление службы, если оно появилось. Сеансы прервутся, подключитесь заново. Настройки и разрешения сохранятся.",
      "Remote access service 1.0-r2 fixes LuCI disconnects when SSH is off. In local LuCI, open System → Beam WRT → Fixes, update the manager to r26 or later and select Check now. Install the service update if offered. Reconnect after the service restarts. Settings and permissions are preserved.",
      "远程管理服务 1.0-r2 修复了关闭 SSH 时 LuCI 断开的问题。在本地 LuCI 的系统 → Beam WRT → 修复中将修复管理器更新到 r26 或更高版本，然后点击立即检查。如果出现服务更新，请安装。服务重启后请重新连接，设置和权限会保留。"
    );
    return;
  }
  if(release&&!fixes.some(f=>f.release===release && (f.pkg===pkg || pkg==="roamd"&&f.roamd || pkg==="luci-app-beam-remote"&&f.remoteUi))){
    root.textContent=t("Для этой версии исправление недоступно","Fix unavailable for this version","此版本不适用");return;
  }
  if(!allFixes.length){root.textContent=t("Не удалось загрузить каталог. Обновите страницу.","Catalog unavailable. Reload this page.","目录暂不可用，请刷新页面。");return;}
  if(!personalFixes.length||allFixes.some(f=>f.pkg===pkg&&f.paused)){
    root.textContent=t("Распространение временно приостановлено","Distribution temporarily paused","暂时停止分发");
    return;
  }
  if(pkg==="luci-app-beam-remote"){
    const manager=fixes.find(f=>f.pkg==="beam-fixes");
    root.textContent=manager?.remoteUi ? t(
      "Удалённое управление · LuCI. Обновление 1.0-r2 доступно только при установленном агенте и панели 1.0-r1. В разделе «Система → Beam WRT → Исправления» нажмите «Проверить сейчас». Обновление сохраняет разрешения и не включает доступ автоматически.",
      "Remote access · LuCI. Version 1.0-r2 updates an existing 1.0-r1 panel and requires the agent. Select System → Beam WRT → Fixes → Check now. Permissions are preserved and access is not enabled automatically.",
      "远程管理 · LuCI。仅在已安装代理和 1.0-r1 面板时提供 1.0-r2 更新。在系统 → Beam WRT → 修复中选择立即检查。更新保留权限，不会自动开启远程访问。"
    ):t("Обновление панели сейчас недоступно","Panel update currently unavailable","面板更新暂不可用");
    return;
  }
  let previous, busy=false, activeGroup="all";
  const paint=(selected,personal,guide=false,routers=[])=>{
    const installed=personal?fixes.filter(f=>{
      const matching=routers.filter(r=>r.model===f.model && r.version===f.release);
      return matching.length && matching.every(r=>r.appliedFixes?.includes(f.pkg+"@"+f.version));
    }):[];
    const versions=personal?releasesOf(routers,"version"):releasesOf(selected);
    const keys=rows=>rows.map(f=>[f.release,f.pkg,f.version]);
    const state=JSON.stringify([versions,guide,personal,keys(installed),keys(selected)]);
    if(previous===state || signal.aborted)return;
    previous=state;
    const other=personal?fixes.filter(f=>routers.some(r=>f.release===r.version&&r.model===f.model)&&!selected.includes(f)&&!installed.includes(f)):[];
    const symbols={roamd:"wifi","beam-fixes":"download","kmod-ath12k":"cpu","be7000-mlo-fix":"network","be7000-addons-fix":"boxes","luci-app-beam-bdf":"wifi"};
    const sentences=text=>text.split(/(?<=[.!?])\s+|(?<=。)/u);
    function card(f){
      const name=f.pkg, open=pkg===name;
      const [first,...rest]=sentences(t(...f.text));
      const brief=f.summary?t(...f.summary):first;
      const details=f.summary?[first,...rest]:rest;
      const line=x=>t(x.replace(/\.$/u,""),x,x);
      const steps=items=>items.length?'<ol>'+items.map(x=>'<li>'+line(x)+'</li>').join('')+'</ol>':'';
      return `<details class="fx-row panel" ${open?'open':''}>
        <summary>
          <span class="fx-symbol">${icon(Object.hasOwn(symbols,name)?symbols[name]:'package')}</span>
          <span class="fx-copy"><span class="fx-title">${t(...f.title)} <span class="fx-rev">${f.version.split('-').pop()}${f.standalone?' · SSH':''}</span></span>
          <span class="fx-brief">${brief}</span></span>
          ${f.reboot?`<span class="fx-warn">${icon('rotate-ccw')}${t('Перезагрузка','Reboot required','需重启')}</span>`:''}
          <span class="fx-chevron">${icon('chevron-down')}</span>
        </summary>
        <div class="fx-info">
          ${f.standalone?`<p>${t("Установите пакет через SSH, установщик в LuCI пока его не поддерживает","Install via SSH, the LuCI installer does not yet support this package.","请通过 SSH 安装，LuCI 安装程序暂不支持此软件包。")}</p>`:''}
          ${f.usage?`<p>${details.map(line).join('</p><p>')}</p><h3>${name==='luci-app-beam-bdf'?t('Как сменить профиль','Switch profiles','切换配置'):t('Как пользоваться','How to use','使用方法')}</h3>${steps(sentences(t(...f.usage)))}`:details.length?steps(details):''}
          ${f.rollback?`<section class="fx-undo"><h3>${icon('rotate-ccw')}${name==='luci-app-beam-bdf'?t("Возврат на Beam WRT","Return to Beam WRT","恢复 Beam WRT"):t("Как откатить","Rollback","回退方法")}</h3><p>${sentences(t(...f.rollback)).map(line).join('</p><p>')}</p></section>`:''}
          ${f.reboot?`<p>${t('После установки перезагрузите роутер. Связь ненадолго прервётся.','Reboot after installation. The connection will drop briefly.','安装后请重启路由器，连接将暂时中断。')}</p>`:''}
          ${(f.installedOnly||name==="roamd"||name==="zapret-manager-beam")?"":`<details class="fx-ssh"><summary>${icon("terminal")}${t("Установка по SSH","Install via SSH","通过 SSH 安装")}</summary><pre>apk update &amp;&amp; apk add --upgrade ${name}</pre></details>`}
        </div>
      </details>`;
    }
    const groups=[
      ["available",personal?t("Доступные обновления","Available updates","可用更新"):t("Каталог пакетов","Package catalog","软件包目录"),selected],
      ["installed",t("Установлено","Installed","已安装"),installed],
      ["other",t("Другие пакеты","Other packages","其他软件包"),other]
    ].filter(([, ,rows])=>rows.length);
    const tabs=[["all",t("Все","All","全部"),groups.flatMap(([, ,rows])=>rows)],...groups];
    if(!groups.some(([id])=>id===activeGroup)||groups.length<2)activeGroup="all";
    root.innerHTML=`<section class="fx">
      <div class="fx-top"><strong>${icon('router')} Xiaomi BE7000</strong><span>Beam WRT ${versions.replaceAll("&","&amp;").replaceAll("<","&lt;")}</span></div>
      ${personal&&!selected.length?`<p class="fx-ok">${icon('circle-check')}${t("По последнему отчёту доступных исправлений нет","No fixes available according to the latest report.","根据最新报告，暂无可用修复。")}</p>`:
      `<p class="fx-path">${t('Установка в LuCI','Install in LuCI','在 LuCI 中安装')} <b>${t('Система → Beam WRT → Исправления','System → Beam WRT → Fixes','系统 → Beam WRT → 修复')}</b></p>`}
      ${personal&&groups.length>1?`<div class="flow fx-filters">${tabs.map(([id,label,rows])=>`<button class="btn" type="button" data-group="${id}" aria-pressed="${id===activeGroup}">${id==="available"?t("Доступно","Available","可用"):label} · ${rows.length}</button>`).join("")}</div>`:""}
      ${groups.map(([id,label,rows])=>`<section class="fx-section" data-group="${id}"><h2 class="fx-group">${id==="installed"?icon("circle-check"):""}${label} <span>${rows.length}</span></h2><div class="fix-cards">${rows.map(card).join("")}</div></section>`).join("")}
      ${guide&&recoveryAvailable?`<details class="fx-help"><summary>${icon('circle-help')}${t('Не удалось установить r9?','Installation of r9 failed?','r9 安装失败？')}</summary>${recoveryGuide(t)}</details>`:''}
      </section>`;
    if(!personal||groups.length<2)return;
    const controls=root.querySelectorAll(".fx-filters button");
    function selectGroup(id){
      activeGroup=id;
      for(const btn of controls)btn.setAttribute("aria-pressed",String(btn.dataset.group===id));
      for(const section of root.querySelectorAll(".fx-section"))section.hidden=id!=="all"&&section.dataset.group!==id;
    }
    for(const btn of controls)btn.onclick=()=>selectGroup(btn.dataset.group);
    selectGroup(activeGroup);
  };
  const versions=[...new Set([stable,...allFixes.filter(f=>!f.paused).map(f=>f.release)].filter(Boolean))]
    .sort((a,b)=>b.localeCompare(a,"en",{numeric:true}));
  function catalog(version){
    if(!versions.includes(version)){
      root.textContent=t("Для этой версии исправлений нет","No fixes for this version","此版本暂无修复");
      return;
    }
    if(root.querySelector(".fx-versions")?.dataset.version===version){
      root.querySelector(".fx-offline")?.remove();
      return;
    }
    const nav=document.createElement("nav");
    nav.className="fx-versions";
    nav.dataset.version=version;
    nav.setAttribute("aria-label",t("Версия прошивки","Firmware version","固件版本"));
    for(const v of versions){
      const a=document.createElement("a");
      a.href="#fixes/@"+v;
      if(v===version)a.setAttribute("aria-current","page");
      a.textContent=v+(v===stable?t(" · стабильная"," · stable"," · 稳定版"):"");
      nav.append(a);
    }
    const bundles=publicBundles(version);
    const general=fixes.filter(f=>f.release===version);
    previous=undefined;
    if(general.length)paint(general,false,version==="1.6.8");
    else root.replaceChildren();
    const overview=document.createElement("section");
    overview.className="fx-overview";
    if(bundles.length){
      const list=document.createElement("section"),heading=document.createElement("h2");
      heading.textContent=t("Для версии ","For version ","适用版本 ")+version;
      list.append(heading);
      for(const f of bundles){
        const item=document.createElement("article"),row=document.createElement("details");
        const title=document.createElement("summary"),rev=document.createElement("span"),summary=document.createElement("p");
        rev.textContent=f.version.split("-").at(-1);
        title.append(rev,t(...f.title));
        summary.textContent=t(...f.summary);
        row.open=list.childElementCount===1;
        row.append(title,summary);
        item.append(row);
        list.append(item);
      }
      const guide=document.createElement("aside");
      guide.innerHTML=`<h2>${t("Как установить","How to install","如何安装")}</h2>
        <p>${t("Откройте LuCI на Xiaomi BE7000","Open LuCI on your Xiaomi BE7000","在小米 BE7000 上打开 LuCI")}</p>
        <strong>${t("Система → Beam WRT → Исправления","System → Beam WRT → Fixes","系统 → Beam WRT → 修复")}</strong>
        <p>${t('Нажмите "Проверить сейчас". Роутер покажет подходящие пакеты.','Select "Check now" to see compatible packages.','点击“立即检查”查看适用的软件包。')}</p>`;
      overview.append(list,guide);
    }else if(!general.length)overview.textContent=t("Для этой версии опубликованных исправлений нет","No published fixes for this version","此版本暂无已发布的修复");
    root.prepend(nav,overview);
  }
  if(pkg?.startsWith("@"))return catalog(pkg.slice(1));
  async function refresh(){
    if(signal.aborted || busy)return;
    busy=true;
    try{
      const res=await fetch("https://api.beamwrt.cc/site/devices",{method:"POST",credentials:"include",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list"}),
        signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
      if(res.status===401)return catalog(stable||versions[0]);
      if(!res.ok)throw Error();
      const {devices}=await res.json();
      const target=devices.find(r=>r.id===pkg);
      const linked=devices.filter(r=>allFixes.some(f=>r.model===f.model));
      if(!linked.length&&!target)return catalog(stable||versions[0]);
      const routers=target?[target]:linked;
      if(!routers.some(r=>personalFixes.some(f=>f.release===r.version&&r.model===f.model))){
        previous=undefined;const message=document.createElement("p");
        message.textContent=t("Для этих версий нет подтверждённых исправлений","No verified fixes for these versions","这些版本没有已验证的修复")+" · "+[...new Set(routers.map(r=>r.version))].join(", ");
        const a=document.createElement("a");
        a.className="hc-row";a.href="#fixes/@"+(stable||versions[0]);
        a.textContent=t("Каталог исправлений","Fix catalog","修复目录");root.replaceChildren(message,a);return;
      }
      paint(pendingFor(routers),true,routers.some(r=>recoveryHint(r)),routers);
    }catch{
      if(!previous&&!signal.aborted&&!root.querySelector(".fx-versions")){
        catalog(stable||versions[0]);
        const note=document.createElement("p");
        note.className="fx-offline";
        note.textContent=t("Не удалось проверить установленные исправления. Повторим запрос через минуту.","Could not check installed fixes. Retrying in a minute.","无法检查已安装的修复，一分钟后重试。");root.prepend(note);
      }
    }finally{busy=false}
  }
  if(fixes.some(f=>f.pkg===pkg)){
    paint(fixes.filter(f=>f.pkg===pkg&&(!release||f.release===release)),false,["beam-fixes","be7000-addons-fix"].includes(pkg));
    return;
  }
  const timer=setInterval(()=>{if(!document.hidden)refresh()},60000);
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()},{signal});
  refresh();
}
export async function fixNotice(account,handle,t,signal,syncDevices){
  if(account.dataset.fixCheck || location.hostname!=="beamwrt.cc")return;
  account.dataset.fixCheck="1";
  personalHome(document.querySelector("#view")?.shadowRoot?.querySelector(".home-fixes"),t);
  let bar, pending=false;
  function clear(){
    bar?.remove();
    bar=null;
  }
  signal.addEventListener("abort",clear,{once:true});
  async function refresh(){
   if(pending||signal.aborted||!account.isConnected)return;
   pending=true;
   try{
    const res=await fetch("https://api.beamwrt.cc/site/devices",{method:"POST",credentials:"include",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list"}),
      signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
    if(!res.ok){if(res.status===401&&!signal.aborted){clear();syncDevices?.([])}return;}
    const data=await res.json();
    if(signal.aborted || !account.isConnected)return;
    if(data.handle!==handle || !Array.isArray(data.devices)){clear();syncDevices?.([]);return}
    syncDevices?.(data.devices);
    const matches=pendingFor(data.devices);
    if(!matches.length){clear();return;}
    const key="beam-fixes:"+handle;
    const revision=personalFixes.filter(f=>matches.includes(f)||
      (fixes.includes(f)&&data.devices.some(r=>r.model===f.model&&r.version===f.release))
    ).map(f=>f.release+":"+f.pkg+"@"+f.version).join(",");
    if(localStorage.getItem(key)===revision){clear();return;}
    if(bar?.dataset.revision===revision)return;
    clear();
    bar=document.createElement("aside");
    bar.dataset.revision=revision;
    bar.className="fix-notice";
    const link=document.createElement("a");
    link.href="#fixes";
    link.textContent=t("Опубликованы исправления для вашего","Fixes published for your","已发布修复")+" Xiaomi BE7000 · "+releasesOf(matches)+" ↗";
    const close=document.createElement("button");
    close.textContent="×";
    close.setAttribute("aria-label",t("Скрыть до следующего выпуска","Dismiss until the next release","关闭至下次发布"));
    link.onclick=close.onclick=()=>{clear();try{localStorage.setItem(key,revision)}catch{}};
    bar.append(link,close);
    document.querySelector("header").after(bar);
   }catch{}finally{pending=false}
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()},{signal});
  const poll=setInterval(()=>{if(bar&&!document.hidden)refresh()},60000);
  signal.addEventListener("abort",()=>clearInterval(poll),{once:true});
  await refresh();
}
