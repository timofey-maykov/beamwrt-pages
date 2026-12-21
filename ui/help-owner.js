import {richComposer} from './inbox-rich.js';
export function manageTicket({t,r,request,update}){
 const win=document.createElement('dialog');
 win.className='hc-owner';
 win.innerHTML=`<form><div class="flow"><strong>${t('Уведомить о выходе исправления','Notify when a fix ships','修复发布时通知')}</strong><button type="button" class="btn" data-close>×</button></div>
 <p>${t('После появления этой версии в каталоге в обращение придёт одно сообщение. Пакет автоматически не установится.','One message when this exact version is listed. No automatic install.','此版本上线后发送一条消息。不会自动安装。')}</p>
 <label>Beam WRT<input name="release" required placeholder="x.y.z"></label>
 <label>${t('Пакет','Package','软件包')}<select name="pkg"></select></label>
 <label>${t('Версия пакета','Package version','软件包版本')}<input name="revision" required placeholder="x.y.z-rN"></label>
 <select aria-label="Language" name="lang"><option value="ru">Русский</option><option value="en">English</option><option value="zh">中文</option></select>
 <button class="btn primary">${t('Сохранить','Save','保存')}</button> <button class="btn" data-cancel type="button">${t('Снять уведомление','Cancel alert','取消通知')}</button></form>
 <hr><details><summary>GitHub Issue</summary><p>${t('Напишите публичное описание без личных данных. Откроется черновик GitHub, проверьте его перед публикацией.','Write a public summary without private data. Review the draft on GitHub.','请勿输入个人信息。在 GitHub 确认后发布。')}</p>
 <form><input required maxlength="100" placeholder="Title"><textarea required rows="6" maxlength="1000" placeholder="Steps to reproduce"></textarea><button class="btn">GitHub ↗</button></form></details><p role="alert"></p>`;
 const [form,issue]=win.querySelectorAll('form'),f=form.elements,error=win.querySelector('[role=alert]');
 for(const pkg of ['beam-fixes','be7000-addons-fix','be7000-mlo-fix','luci-app-beam-bdf','luci-app-beam-quick','luci-app-beam-remote','roamd','kmod-ath12k'])f.pkg.add(new Option(pkg,pkg));
 if(r.router)f.release.value=r.router.version;
 if(r.target){
  const [,release,pkg,rev]=r.target.target.split('@');
  f.release.value=release;f.pkg.value=pkg;f.revision.value=rev;f.lang.value=r.target.lang;
  if(r.target.sent){for(const e of form.elements)if(!e.hasAttribute('data-close'))e.disabled=true;error.textContent=t('Уже отправлено','Already sent','已发送')}
 }else win.querySelector('[data-cancel]').hidden=true;
 async function save(target){
  try{await request('target',{id:r.id,target,lang:f.lang.value});win.close();update()}
  catch{error.textContent=t('Проверьте пакет и версию','Check the package and version','请检查软件包和版本')}
 }
 form.onsubmit=e=>{e.preventDefault();save(['xiaomi,be7000',f.release.value.trim(),f.pkg.value,f.revision.value.trim()].join('@'))};
 win.querySelector('[data-cancel]').onclick=()=>save('');
 win.querySelector('[data-close]').onclick=()=>win.close();
 const box=issue.querySelector('textarea'),title=issue.querySelector('input');
 richComposer({form:issue,box,t,state:{files:[]},editing:true,error});
 issue.onsubmit=e=>{
  e.preventDefault();
  const body=box.value.replace(/\[(b|i|s|code)\]([\s\S]*?)\[\/\1\]/gi,(_,tag,value)=>{const mark={b:'**',i:'*',s:'~~',code:'\x60\x60\x60\n'}[tag.toLowerCase()]||'';return mark+value+(tag==='code'?'\n\x60\x60\x60':mark)});
  window.open('https://github.com/timofey-maykov/be7000-openwrt/issues/new?'+new URLSearchParams({title:title.value,body}),'_blank','noopener,noreferrer');
 };
 document.body.append(win);win.onclose=()=>win.remove();win.showModal()
}
