import {siteRoot} from './site-path.js';
import {esc,related,score,titles} from './help-topics.js';
import {openInbox,helpTickets} from './inbox.js';
import {releaseDocs} from './reader.js';
import {fixes,applicable,publicBundles} from './fixes.js';

const releasePattern=/^\d{1,4}\.\d{1,4}\.\d{1,5}(?:-[a-zA-Z0-9.-]{1,25})?$/;
export function handoff(raw){
 if(!raw||raw.length>140)return null;
 const [model,version,up,ram,fixes,reboot,...extra]=raw.split(',');
 if(model!=='rc06'||!releasePattern.test(version)||extra.length||
   !(fixes==='-'&&reboot==='-'||/^\d{1,6}$/.test(fixes)&&['0','1'].includes(reboot))||![up,ram].every(x=>/^\d{1,8}$/.test(x)))return null;
 return {version,up,ram,fixes,reboot};
}
export function center(root,{device,t,icon,args,signal,lang,link},{topics,results,commands,classify}){
 const ids=['wifi','store','boot','usb','crash','space'],labels=[
 ['Wi-Fi и MLO','Wi-Fi & MLO','Wi-Fi 与 MLO'],['Установка пакетов','Installing packages','软件包安装'],
 ['Роутер не загружается','Boot problems','启动异常'],['USB и extroot','USB & extroot','USB 与 extroot'],
 ['Перезагрузки','Unexpected restarts','意外重启'],['Память роутера','Router memory','路由器内存']
 ].map(x=>t(...x));
 const notes=[t('Обрывы, низкая скорость','Dropouts, slow speeds','断线、速度慢'),t('Магазин, ошибки APK','Store, APK errors','商店、APK 错误'),t('Нет доступа к LuCI','LuCI unavailable','无法访问 LuCI'),t('Диск не определяется','Disk not detected','未检测到磁盘'),t('Сбои и отчёты','Crash reports','崩溃报告'),t('Мало свободной ОЗУ','Low RAM','可用内存不足')];
 const talk=t('Спросить сообщество','Ask the community','向社区提问'),contact=t('Написать в поддержку','Contact support','联系支持'),all=t('Все','All','全部'),mine=t('Мои обращения','My tickets','我的工单');
 const hand=args[0]==='luci'?handoff(args[1]):null;

 const base=document.createElement('section');base.className='hc';
 const $=s=>base.querySelector(s),btn=(name,text,cls='')=>'<button class="'+cls+'" data-'+name+'>'+text+'</button>';
 const curves=Array.from({length:36},(_,i)=>'<path fill="none" stroke="currentColor" opacity=".21" d="M0 '+(370-i*3)+' C300 '+(148-i*3)+',400 '+(520-i*14)+',900 '+(48-i*6)+'"/>').join('');
 base.innerHTML=`<section class="hc-hero"><svg class="hc-waves" viewBox="0 0 900 260" preserveAspectRatio="none" aria-hidden="true">${curves}</svg>
 <img src="${siteRoot}assets/${esc(device.art)}" alt=""><h2>${t('Чем помочь?','How can we help?','需要什么帮助？')}</h2>
 <label>${icon('search')}<input type="search" maxlength="100" aria-label="${t('Поиск','Search','搜索')}" placeholder="${t('Например, пропал Wi-Fi','Try Wi-Fi disconnected','例如 Wi-Fi 断线')}"></label>
 <div>${icon('router')}<select aria-label="${t('Устройство','Device','设备')}"></select></div><label class="hc-custom" hidden>Beam WRT <input maxlength="42" aria-label="Beam WRT" placeholder="x.y.z" autocomplete="off"></label></section>
 <div class="hc-version" role="status"></div>
 <div class="hc-grid"><div><section class="hc-card"><div class="hc-bar"><h3>${t('Что случилось?','What went wrong?','遇到什么问题？')}</h3>${btn('other',t('Другая проблема','Other issue','其他问题')+' →')}</div>
 <div class="hc-cards"></div><div class="hc-results"></div><div class="hc-details"></div></section>
 <section class="hc-card"><div class="hc-bar"><h3>${t('Обсуждения сообщества','Community discussions','社区讨论')}</h3><a href="#community/talk">${all} →</a></div>
 <div class="hc-talks"></div><a class="btn" href="#community/talk/ask">${icon('messages-square')}${talk}</a></section></div>
 <div><section class="hc-card hc-contact">${icon('messages-square')}<h3>${t('Личная поддержка','Private support','私人支持')}</h3>
 <p>${t('Ответ придёт в сообщения на сайте. Без аккаунта можно подтвердить почту.','Replies arrive in your inbox. Guests can verify their email.','回复将发送到站内信。访客可以验证邮箱。')}</p>${btn('contact',icon('message-circle')+contact,'btn')}</section>
 <section class="hc-card"><div class="hc-bar"><h3>${mine}</h3>${btn('all',all+' →')}</div><div class="hc-tickets"></div></section>
 <section class="hc-card"><h3>${t('Полезные инструкции','Helpful guides','实用指南')}</h3><div class="hc-docs"></div><div data-release></div><details class="hc-download"><summary>${t('Диагностика из LuCI','Diagnostics from LuCI','LuCI 诊断')}</summary><p>${t('Для Xiaomi BE7000 с APK. Установите пакет через «Система → Программное обеспечение → Загрузить пакет», затем откройте LuCI в новой вкладке. На странице обзора нажмите «Помощь и диагностика».','Xiaomi BE7000 with APK. Install via System → Software → Upload package. Open LuCI in a new tab and choose Help and diagnostics on Overview.','适用于使用 APK 的 Xiaomi BE7000。在系统 → 软件包中上传并安装，在新标签页打开 LuCI 总览，点击帮助和诊断。')}</p><a class="btn" href="https://beamwrt.cc/downloads/luci-app-beam-help-1.0-r1.apk">LuCI · APK ↓</a></details></section></div></div>`;
 root.replaceChildren(base);
 const select=$('select'),search=$('input'),cards=$('.hc-cards'),details=$('.hc-details');
 const language=['ru','en','zh'].indexOf(lang);
 let routers=[],docs=[],rows=[],id='',answer='',finding='',owner=false,loaded=false,failed=false;
 const selected=()=>routers.find(r=>'router-'+r.id===select.value);
 const custom=$('.hc-custom input');
 const release=()=>selected()?.version||(select.value==='manual'?custom.value.trim().replace(/^v/,''):select.value==='snapshot'?hand.version:select.value);
 const archive=slug=>link('docs/'+(release()===device.version?'':'@'+release()+'/')+slug);
 let generation=0,changed=false,versions=[],snapshot;
 function menu(value){
  select.replaceChildren();
  if(hand)select.add(new Option('LuCI · Xiaomi BE7000 · '+hand.version,'snapshot'));
  routers.forEach((r,i)=>select.add(new Option(label(r)+' · '+r.id.slice(0,6),'router-'+r.id)));
  for(const v of new Set([device.version,...versions]))select.add(new Option(device.name+' · '+v,v));
  select.add(new Option(t('Другая версия…','Other version…','其他版本…'),'manual'));
  select.value=value;
 }
 async function pick(){
  const n=++generation,v=release();
  $('.hc-custom').hidden=select.value!=='manual';
  if(snapshot)snapshot.hidden=select.value!=='snapshot';
  docs=[];draw();
  if(!releasePattern.test(v)){$('.hc-version').textContent=t('Введите версию из LuCI, например ','Enter the version shown in LuCI, e.g. ','输入 LuCI 中的版本，例如 ')+device.version;return}
  try{
   const loaded=await releaseDocs(device,lang,v);
   if(n!==generation||signal.aborted)return;
   if(!versions.length){versions=loaded.versions;menu(select.value)}
   docs=loaded.rows;
   $('.hc-version').textContent=docs.length?'':t('Для этой версии пока нет инструкций. Можно обратиться в поддержку.','No guides yet for this build. Contact support.','此版本暂无文档，可以联系支持。');
   draw()
  }catch{if(n===generation)$('.hc-version').textContent=t('Инструкции временно недоступны','Guides unavailable','文档暂不可用')}
 }
 const label=r=>(r.model==='xiaomi,be7000'?'Xiaomi BE7000':r.model)+' · '+r.version;
 menu(hand?'snapshot':device.version);
 const metrics=hand?['Beam WRT '+hand.version,t('Время работы','Uptime','运行时间')+' ≈ '+hand.up+t(' мин',' min',' 分钟'),'RAM ≈ '+hand.ram+' MiB',hand.fixes==='-'?'':t('Доступно исправлений','Available fixes','可用修复')+' '+hand.fixes,hand.reboot==='1'?t('Ожидается перезагрузка','Restart pending','等待重启'):''].filter(Boolean).join('\n'):'';
 if(metrics||args[0]==='luci'){
  const block=snapshot=document.createElement('div');block.className='hc-card';
  block.textContent=metrics||t('Не удалось проверить данные LuCI','Invalid LuCI snapshot','LuCI 数据无效');
  if(metrics)block.append(document.createElement('br'),Object.assign(document.createElement('button'),{className:'btn',textContent:contact,onclick:()=>support(false)}));
  $('.hc-hero').after(block);
 }
 const support=withCheck=>{
  const r=selected(),title=withCheck?labels[ids.indexOf(id)]:search.value.trim();
  const doc=withCheck?[topics[id][3]+' '+answer,finding?results[finding]:''].filter(Boolean).join('\n'):'';
  const data=[select.value==='snapshot'?metrics:!r&&releasePattern.test(release())&&(changed||args[0]==='luci')?device.name+' · Beam WRT '+release():'',doc].filter(Boolean).join('\n');
  openInbox(t,'','',{newTicket:true,title,body:data?'[b]'+t('Проверка','Check','检查')+'[/b]\n'+data+'\n\n':'',router:r?.id,name:r?label(r):''});
 };
 $('[data-contact]').onclick=$('[data-other]').onclick=()=>support(false);
 $('[data-all]').onclick=()=>openInbox(t,'','',{});
 const tickets=$('.hc-tickets');
 let busy=false;
 async function refresh(){
  if(busy||signal.aborted)return;
  busy=true;
  try{
   const data=await helpTickets(signal);owner=data.admin;
   if(owner){
    $('.hc-contact h3').textContent=t('Поддержка','Support','支持');
    $('.hc-contact p').textContent=t('Обращения пользователей','User tickets','用户工单');
    $('[data-contact]').textContent=t('Открыть очередь','Open queue','打开队列');
   }
   tickets.innerHTML=data.rows.filter(r=>r.kind==='ticket').slice(0,3).map(r=>'<button class="hc-row"><span>'+esc(r.subject)+'<small>'+(r.unread?'● '+t('Новый ответ','New message','新消息'):r.closed?t('Закрыто','Closed','已关闭'):t('Открыто','Open','处理中'))+' · '+new Date(r.created*1000).toLocaleDateString(lang)+'</small></span>›</button>').join('')||'<p>'+t('Здесь появятся ваши обращения','Your tickets will appear here','工单将显示在这里')+'</p>';
   tickets.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>openInbox(t,'',data.rows.filter(r=>r.kind==='ticket')[i].id,{ }));
  }catch(e){
   tickets.textContent=e.message==='401'?t('Войдите или подтвердите почту для просмотра обращений.','Sign in or verify email to view tickets.','登录或验证邮箱以查看工单。'):t('Список временно недоступен','Temporarily unavailable','暂不可用');
  }finally{busy=false}
 }
 refresh();window.addEventListener('beam-ticket-change',refresh,{signal});window.addEventListener('focus',refresh,{signal});
 const timer=setInterval(()=>{if(!document.hidden)refresh()},45000);signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
 const line=(href,name)=>'<a class="hc-row" href="'+esc(href)+'"><span>'+esc(name)+'</span>›</a>';
 const guide=d=>line(archive(d.slug),d.title);
 function draw(){
  const q=search.value.trim(),r=selected();
  const matches=ids.map((key,i)=>score([key,labels[i],notes[i],topics[key][1],topics[key][3],key==='store'?'Resource busy обновление исправления fix APK':''].join(' '),q));
  cards.innerHTML=ids.map((key,i)=>matches[i]?'<button class="hc-tile" data-index="'+i+'"><i>'+icon(['wifi','package','router','usb','rotate-ccw','cpu'][i])+'</i><span>'+labels[i]+'<small>'+notes[i]+'</small></span>'+icon('chevron-right')+'</button>':'').join('');
  cards.querySelectorAll('button').forEach(b=>b.onclick=()=>choose(ids[b.dataset.index],true));
  if (/не удалось подтвердить установку|установка не подтверждена|failed repair|installation (?:not confirmed|could not be confirmed)|无法确认安装/i.test(q)){
    const hint=document.createElement("article");
    hint.className="hc-card repair-advice";
    const heading=document.createElement("strong");
    heading.textContent=t("LuCI не подтвердила установку","LuCI could not confirm installation","LuCI 无法确认安装");
    const advice=document.createElement("p");
    advice.textContent=t("Обновите страницу и нажмите «Проверить сейчас». Если пакет остался в списке, сохраните системный журнал и результат «Починить». При обращении в поддержку укажите версию прошивки и название пакета. Уберите из журнала пароли и ключи.","Reload and select Check now. If the package is still listed, save the system log and the Repair report. Send support the firmware version and package name. Remove passwords and keys from logs.","刷新页面并点击立即检查。若软件包仍在列表中，请保存系统日志和修复报告，联系支持时提供固件版本和软件包名称，删除日志中的密码和密钥。");
    const ask=document.createElement("button");
    ask.className="btn";
    ask.textContent=contact;
    ask.onclick=()=>support(false);
    hint.append(heading,advice,ask);
    cards.prepend(hint);
  }
  const ranked=docs.map(d=>[d,score(d.title,q)*3+score(d.text,q)]).filter(a=>a[1]).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const pool=(r?applicable(r):fixes.filter(f=>f.release===release()&&f.model==='xiaomi,be7000'&&device.id==='rc06'));
  const relevant=pool.filter(f=>score(f.pkg+' '+f.title.join(' ')+' '+f.text.join(' '),q));
  $('.hc-results').innerHTML=(q?ranked.map(([d])=>guide(d)).join('')+relevant.slice(0,3).map(f=>line('#fixes/'+f.pkg+'/'+f.release,'APK · '+(f.title[language]||f.pkg))).join(''):'');
  if(!cards.children.length&&!$('.hc-results').children.length)cards.textContent=t('Нет готовой проверки. Можно задать вопрос.','No checks found. Ask for help.','没有匹配的检查。');
  $('.hc-talks').innerHTML=related(rows,q,t)||'<p>'+(!loaded?'…':failed?t('Обсуждения временно недоступны','Discussions temporarily unavailable','讨论暂不可用'):t('Похожих тем пока нет','No similar topics yet','暂无类似话题'))+'</p>';
  const count=pool.length+(!r&&device.id==='rc06'?publicBundles(release()).length:0);
  $('[data-release]').innerHTML=count?line(r?'#fixes/'+encodeURIComponent(r.id):'#fixes/@'+release(),t('Исправления','Fixes','修复')+' · '+esc(release())+' ('+count+')'):'<p>'+t('Нет подтверждённых исправлений для выбранной версии.','No verified fixes for this selection.','所选版本没有已确认的修复。')+'</p>';
  const docLink=$('[data-doc]');
  if(docLink){const d=docs.find(d=>d.slug===docLink.dataset.doc);docLink.hidden=!d;if(d)docLink.href=archive(d.slug)}
  $('.hc-docs').innerHTML=['fixes','2-update','3-rollback-and-problems'].map(k=>docs.find(d=>d.slug===k)).filter(Boolean).map(guide).join('');
 }
 function choose(key,scroll=false){
  if(!Object.hasOwn(topics,key))return;
  id=key;answer=finding='';
  const [,title,doc,q,yes,no]=topics[id];
  cards.hidden=true;$('.hc-results').hidden=true;
  details.innerHTML=`${btn('back','← '+t('Все проблемы','All issues','全部问题'))}<h3>${title}</h3><p>${q}</p><div class="flow">${[t('Да','Yes','是'),t('Нет','No','否'),t('Не знаю','Not sure','不确定')].map((s,i)=>btn('answer="'+i+'"',s,'btn')).join('')}</div>
  <div hidden data-advice><p class="hc-tip"></p><details><summary>${t('Проверить через SSH · необязательно','Optional SSH check','可选 SSH 检查')}</summary>
  <p>${t('Выполните на роутере. Вывод останется в этом браузере.','Run on the router. Output stays in this browser.','在路由器上执行，输出仅保留在浏览器中。')}</p>
  <pre></pre><textarea aria-label="SSH" maxlength="4096" rows="3"></textarea><p role="status"></p></details>
  <a class="hc-row" data-doc="${id==='store'&&docs.some(d=>d.slug==='fixes')?'fixes':doc}">${icon('book-open')}${t('Инструкция','Guide','指南')} →</a><div data-related></div></div>
  <div class="flow">${btn('ask',contact,'btn primary')}<a href="#community/talk/ask/${id}" class="btn">${talk}</a></div>`;
  $('[data-back]').onclick=()=>{id='';details.replaceChildren();cards.hidden=$('.hc-results').hidden=false;history.replaceState(null,'','#help');draw()};
  $('[data-ask]').onclick=()=>support(true);
  $('pre').textContent=commands[id];
  $('textarea').oninput=e=>{const f=classify(id,e.target.value);finding=['unknown','none'].includes(f)?'':f;$('[role=status]').textContent=results[f]};
  details.querySelectorAll('[data-answer]').forEach((b,i)=>b.onclick=()=>{
    answer=b.textContent;details.querySelectorAll('[data-answer]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    $('[data-advice]').hidden=false;$('.hc-tip').textContent=[yes,no,t('Начните с инструкции.','Start with the guide.','请先查看指南。')][i];
    $('[data-related]').innerHTML=related(rows,labels[ids.indexOf(id)],t,2);
  });
  draw();if(scroll)details.scrollIntoView({block:'nearest'});
 }
 search.oninput=()=>{if(id)$('[data-back]').click();draw()};select.onchange=()=>{changed=true;if(id)$('[data-back]').click();pick();if(select.value==='manual')custom.focus()};
 custom.oninput=()=>{if(id)$('[data-back]').click();pick()};
 draw();choose(args[0]);
 titles(signal).then(data=>{rows=data;if(id)$('[data-related]').innerHTML=related(rows,labels[ids.indexOf(id)],t,2)}).catch(()=>failed=true).finally(()=>{loaded=true;draw()});
 pick();
 fetch('https://api.beamwrt.cc/site/devices',{method:'POST',credentials:'include',signal,headers:{'Content-Type':'application/json'},body:'{"action":"list"}'}).then(r=>r.ok?r.json():{}).then(data=>{
  routers=(data.devices||[]).filter(r=>releasePattern.test(r.version)&&r.model==='xiaomi,be7000'&&device.id==='rc06');
  menu(!changed&&!hand&&routers.length===1?'router-'+routers[0].id:select.value);pick();
 }).catch(()=>{});
}
