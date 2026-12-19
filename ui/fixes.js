export const fixes = [
  {pkg:"beam-fixes", version:"1.6.8-r7",
    title:["Установщик исправлений","Fix manager","修复管理器"],
    text:["Если у вас r3 или r4, в LuCI откройте «Система → Beam WRT → Исправления», нажмите «Проверить сейчас» и установите be7000-addons-fix r12. Даже если уже предлагается r5, сначала установите r12. Обновите страницу и подтвердите установку «Установщика исправлений» r7. Дальше он будет показывать новые версии прямо в LuCI. Если раздела ещё нет, используйте команду ниже.","On r3 or r4 open System → Beam WRT → Fixes in LuCI, check now and install be7000-addons-fix r12. Even if r5 is offered, install r12 first. Reload and confirm Fix manager r7. Future updates appear directly in LuCI. If Fixes is missing, use the command below.","使用 r3 或 r4 时，在 LuCI 的系统 → Beam WRT → 修复中检查更新，安装 be7000-addons-fix r12。即使提示安装 r5，也请先安装 r12。刷新后确认安装修复管理器 r7。后续版本可直接在 LuCI 中更新。如果没有修复页面，请使用下面的命令。"]},
  {pkg:"kmod-ath12k", version:"7.3.8.7.2-r8", reboot:true,
    title:["Драйвер Wi-Fi","Wi-Fi driver","无线驱动"],
    text:["Убирает лишнее ожидание ответа о регионе при переключении MLO. Включает исправление учёта восьми клиентов из r7.","Avoids a redundant wait for country replies when switching MLO modes. Includes the eight-user fix from r7.","切换 MLO 模式时避免重复等待地区响应，包含 r7 的八用户统计修复。"]},
  {pkg:"be7000-mlo-fix", version:"1.6.8-r3",
    title:["Режимы MLO","MLO modes","MLO 模式"],
    text:["Восстанавливает файлы после прерванной установки r2. Если «Исправления» не работают, обновите be7000-mlo-fix через «Система → Программное обеспечение». Исправляет переключение режимов 5 ГГц и восстановление настроек. Добавляет диагностику радиомодулей в LuCI.","Repairs an interrupted r2 installation. If Fixes fails, update be7000-mlo-fix in System → Software. Fixes 5 GHz mode switching and settings restoration. Adds radio diagnostics in LuCI.","修复中断的 r2 安装。如果修复页面不可用，请在系统 → 软件包中更新 be7000-mlo-fix。修复 5 GHz 模式切换与配置恢复，在 LuCI 中添加无线诊断。"]},
  {pkg:"be7000-addons-fix", version:"1.6.8-r12",
    title:["Обновление установщика через LuCI","Fix manager upgrade in LuCI","在 LuCI 中更新修复管理器"],
    text:["Если установка дополнений до r11 включительно прервалась и APK выдаёт 1 error, в «Система → Программное обеспечение» обновите списки и установите beam-repair-168 по имени. Обновите страницу. При сбое r9 подсказывает, как восстановить установку. Добавляет переход с r3 и r4 на r7 без SSH. Включает изменения r9. В Arrakis график трафика загружается независимо от Wi-Fi. На странице обзора сразу виден статус WAN, если разрешён доступ к данным сети. Тема не переключается. Включены исправления r8. В разделе «Сервисы → Docker: стеки» появились шаблоны Plex и Jellyfin. Выберите папку с видео, а в медиасервере добавьте /library. Видео доступны только для чтения. Docker и серверы автоматически не устанавливаются. Включены все изменения r7, в том числе восстановление доступа к профилю.","If an add-on update through r11 failed with 1 error, update lists in System → Software, install beam-repair-168 by name and reload. Shows recovery steps if r9 fails. Upgrade the r3 or r4 manager to r7 without SSH. Includes r9. Arrakis loads traffic independently of Wi-Fi and shows WAN status on the overview when network permissions allow. Your selected theme stays unchanged. Includes r8. Find Plex and Jellyfin templates in Services → Docker: stacks. Choose a video folder, then add /library in the media server. Videos are mounted read-only. Docker and the servers are not installed automatically. Includes all r7 changes, including profile recovery.","如果附加组件（截至 r11）安装中断且 APK 提示 1 error，请在系统 → 软件包中更新列表，按名称安装 beam-repair-168，然后刷新页面。r9 安装失败时显示修复步骤。无需 SSH 即可从 r3 或 r4 更新到 r7。包含 r9。Arrakis 流量图不再等待 Wi-Fi 数据。网络权限允许时，概览页会立即显示 WAN 状态。不会切换当前主题。包含 r8 的修复。在服务 → Docker 堆栈中选择 Plex 或 Jellyfin 模板。选择视频目录后，在媒体服务器中添加 /library。视频目录以只读方式挂载。不会自动安装 Docker 或媒体服务器。包含 r7 的全部更新及账户恢复功能。"]}
].map(f=>({...f,model:"xiaomi,be7000",release:"1.6.8",abi:"633d07812d0a02b6c9911f82074f5e29"}));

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
      <li>${t("Обновите страницу. В разделе «Система → Beam WRT» нажмите «Проверить сейчас» и подтвердите обновление установщика до r7, если оно доступно.","Reload the page. Under System → Beam WRT click Check now and confirm the r7 manager update if offered.","刷新页面，在「系统 → Beam WRT」点击「立即检查」，如有提示，请确认将安装器更新至 r7。")}</li>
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
    if(personal && !selected.length){
      root.innerHTML='<p class="description">'+t("Все доступные исправления установлены.","All available fixes are installed.","所有可用修复均已安装。")+'</p>';
      return;
    }
  root.innerHTML=(guide?recoveryGuide(t):"")+`<p class="description">${t("Обновления без перепрошивки. Проверьте модель и версию в LuCI. Если в LuCI есть «Система → Beam WRT → Исправления», выберите «Установить всё» или отдельный пакет. Для установки по SSH откройте нужную карточку.","Updates without reflashing. Check the model and release in LuCI. If available, use System → Beam WRT → Fixes in LuCI to install one or all updates. For SSH, open a card below.","无需刷机。请在 LuCI 核对型号和版本，如有「系统 → Beam WRT → 修复」，可安装单个或全部修复。也可展开下方 SSH 命令。")}</p>
  <div class="fix-cards">${selected.map(f=>`<article class="panel">
  <small>Xiaomi BE7000 · Beam WRT ${f.release}</small>
  <h2>${t(...f.title)} <code>${f.version.split("-").pop()}</code></h2>
  <p>${t(...f.text)}</p>
  ${f.reboot?`<strong>${t("После обновления драйвера перезагрузите роутер. Связь прервётся.","Reboot required. Connectivity will be interrupted.","需要重启，网络将中断。")}</strong>`:""}
  <details ${pkg===f.pkg?"open":""}><summary>${t("Установка по SSH","Install via SSH","通过 SSH 安装")}</summary><pre>apk update &amp;&amp; apk add --upgrade ${f.pkg}</pre></details>
  </article>`).join("")}</div>`;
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
  if(pkg==="be7000-addons-fix" || pkg==="beam-fixes"){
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
