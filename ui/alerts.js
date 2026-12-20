import {translator} from "./translation.js";
import {setupSound} from "./inbox-notice.js";
import { voterId } from "./forum-read.js";

export function badge(count,t,talkUnread) {
  if(Number.isInteger(talkUnread)){
    for(const a of document.querySelectorAll('#device-rail a[href="#community/talk"],#quick-dock a[href="#community/talk"]')){
      a.querySelector(".talk-badge")?.remove();
      if(!talkUnread)continue;
      const b=document.createElement("span");
      b.className="talk-badge";
      b.textContent=talkUnread>99?"99+":String(talkUnread);
      b.title=t("Уведомления об обсуждениях","Discussion notifications","讨论通知")+" · "+talkUnread;
      a.append(b);
    }
  }
  if(!Number.isSafeInteger(count)||count<0)return;
  const link=document.querySelector("#alerts-open");
  if(link){
    const chip=link.querySelector("output");
    chip.hidden=!count;
    chip.textContent=count>99?"99+":String(count||"");
    link.title=t("Уведомления","Notifications","通知")+(count?" · "+count:"");
    link.setAttribute("aria-label",link.title);
  }
  const current=document.querySelector(".alert-box summary output");
  if(current) current.textContent=count||"";
}
export function trackAlerts(account,handle,t,signal) {
  if(account.dataset.tracking || signal.aborted) return;
  account.dataset.tracking="1";
  let requestId=0;
  async function refresh(){
    if(!account.isConnected || document.hidden || signal.aborted)return;
    try{
      const token=++requestId;
      const res=await fetch("https://api.beamwrt.cc/site/community",{
        method:"POST",headers:{"content-type":"application/json"},credentials:"include",
        body:JSON.stringify({id:voterId(),action:"unread",asMember:handle}),
        signal:AbortSignal.any([signal,AbortSignal.timeout(7500)])
      });
      if(res.ok){const data=await res.json();if(token===requestId && account.isConnected && !signal.aborted)badge(data.unread,t,data.talkUnread)}
    }catch{}
  }
  refresh();
  window.addEventListener("beam-alerts-read",()=>requestId++,{signal});
  window.addEventListener("storage",event=>{if(event.key==="beam-alerts-read")refresh()},{signal});
  const timer=setInterval(refresh,60000);
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
  document.addEventListener("visibilitychange",refresh,{signal});
}

export function alertPanel(parent,{api,t,lang,icon,signal,open}) {
  const panel=document.createElement("details");
  panel.className="account-settings alert-box";
  const labels={
    replies:t("Ответы в моих темах","Replies to my topics","我的主题有新回复"),
    mentions:t("Упоминания и цитаты","Mentions and quotes","提及与引用"),
    followed:t("Ответы в подписках","Replies in followed topics","已关注主题的回复"),
  };
  const error=t("Не удалось обновить, попробуйте ещё раз","Update failed, please retry","更新失败，请重试");
  const off=t("Отписаться","Unfollow","取消关注");
  panel.innerHTML=`<summary>${icon("bell")}${t("Уведомления и подписки","Notifications and subscriptions","通知与关注")}<output></output>${icon("chevron-down")}</summary>
  <div class="alert-content"><small role="status"></small>
  <div class="notice-tools"><details data-delivery><summary>${icon("settings-2")}${t("Настроить уведомления","Notification settings","通知设置")}${icon("chevron-down")}</summary>
  <div data-prefs hidden><strong>${t("Когда уведомлять","Notify me about","通知类型")}</strong>
  ${Object.entries(labels).map(([id,label])=>'<label><input type="checkbox" name="'+id+'">'+label+'</label>').join("")}
  <strong>${t("Личные сообщения и поддержка","Direct messages and support","私信与支持")}</strong>
  <label><input type="checkbox" data-inbox-sound> ${t("Звук сообщений в этом браузере","Message sound in this browser","此浏览器中的消息提示音")}</label>
  <button type="button" class="btn" data-inbox-demo>${t("Прослушать","Preview sound","试听")}</button>
  <small data-inbox-status role="note"></small>
  <label><input type="checkbox" name="inboxPush"> ${t("Push о новых сообщениях","Push for new messages","新消息推送")}</label>
  <label><input type="checkbox" data-inbox-preview disabled> ${t("Показывать отправителя и текст в push на этом устройстве","Show sender and text in push on this device","在此设备的推送中显示发件人和内容")}</label>
  <small>${t("Сначала включите push в этом браузере. Текст может быть виден на заблокированном экране.","Enable push in this browser first. Text may appear on the lock screen.","请先开启浏览器推送。锁屏上可能显示消息内容。")}</small>
  <label><input type="checkbox" name="inboxMail"> ${t("Письма о новых сообщениях","Email for new messages","新消息邮件")}</label>
  <small>${t("Письма приходят только о непрочитанных сообщениях. Имя и текст в письме скрыты.","Emails cover unread messages only and omit the sender and text.","邮件只提醒未读消息，不显示发件人和内容。")}</small>
  <strong>${t("Исправления для привязанных роутеров","Fixes for linked routers","已关联路由器的修复")}</strong>
  <label><input type="checkbox" name="fixPush"> ${t("Push об исправлениях","Push notifications for fixes","修复推送")}</label>
  <label><input type="checkbox" name="fixMail"> ${t("Письма об исправлениях","Email notifications for fixes","修复邮件")}</label>
  <small>${t("Доставка только через включённые ниже каналы. Уже установленные исправления пропускаем после синхронизации.","Enable each channel below. Installed fixes are skipped after sync.","请在下方启用通知渠道。同步后将跳过已安装的修复。")}</small>
  <button type="button" class="btn" data-push disabled>Push</button>
  <small data-info>${t("На сайте уведомления хранятся 30 дней, push включается отдельно в каждом браузере до выхода из профиля","Notifications stay for 30 days. Enable push per browser until sign-out.","站内通知保留 30 天。请在每个浏览器中单独开启推送，退出登录后停止。")}</small></div>
  <div data-email-panel hidden></div></details>
  <details data-watches><summary>${icon("bell")}${t("Мои подписки","Following","我的关注")} <span></span>${icon("chevron-down")}</summary><div></div></details></div>
  <div class="fr-line"><strong>${t("Последние события","Recent activity","最近通知")}</strong>
  <button type="button" data-refresh>${icon("refresh-cw")}${t("Обновить","Refresh","刷新")}</button>
  <button type="button" data-seen hidden>${t("Прочитать все","Mark all as read","全部标为已读")}</button></div>
  <div class="notice-tabs" role="group" aria-label="${t("Фильтр событий","Filter events","筛选通知")}">
  ${[["all",t("Все","All","全部")],["unread",t("Непрочитанные","Unread","未读")],["mentions",t("Упоминания","Mentions","提及")],["replies",t("Ответы","Replies","回复")],["followed",t("Подписки","Following","关注")]].map(([key,label])=>`<button type="button" data-alert-filter="${key}" aria-pressed="${key==="all"}">${label}</button>`).join("")}</div>
  <div data-items></div><button class="btn" type="button" data-more-alerts hidden>${t("Показать ещё","Show more","显示更多")}</button></div>`;
  parent.append(panel);
  const $=s=>panel.querySelector(s), status=$("[role=status]"), push=$("[data-push]"), prefs=$("[data-prefs]"), items=$("[data-items]"), seen=$("[data-seen]"), more=$("[data-more-alerts]");
  const translation=translator({lang,t,signal,list:panel});
  const titles=new WeakMap();
  function topicTitle(node,target,item){
    target.dataset.translationTitle="";
    target.textContent=item.title;
    target.title=item.title;
    titles.set(node,{node,id:item.topic||item.id,title:item.title});
  }
  let filter="all";
  const tabs=[...panel.querySelectorAll("[data-alert-filter]")];
  for(const tab of tabs)tab.onclick=()=>{if(!loading)load(0,tab.dataset.alertFilter)};
  const compact=document.createElement("select");
  compact.className="notice-filter";
  compact.setAttribute("aria-label",$(".notice-tabs").getAttribute("aria-label"));
  for(const tab of tabs)compact.add(new Option(tab.textContent,tab.dataset.alertFilter));
  compact.onchange=()=>load(0,compact.value);
  $(".notice-tabs").before(compact);
  const delivery=$("[data-delivery]");

  if(open)parent.prepend(panel);
  const showMail=mailPanel($("[data-email-panel]"),{api,t,lang});
  setupSound(panel,t,signal);
  const checks=[...prefs.querySelectorAll("input[name]")];
  const url=item=>"#community/"+item.kind+"/"+(item.topic||item.id)+(item.rid?"/0/"+item.rid:"");
  const supported="Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  let active=false, newest=0, last=0, loading=false;
  const updatePush=()=>{
    push.textContent=active?t("Отключить push","Disable push","关闭推送"):t("Включить push в этом браузере","Enable push in this browser","在此浏览器开启推送");
    push.disabled=!supported;
    push.setAttribute("aria-pressed",String(active));
  };
  async function waitFor(promise,ms=12000){
    let timer;
    try{
      return await Promise.race([promise,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error("timeout")),ms);
      })]);
    }finally{clearTimeout(timer)}
  }
  const preview=$("[data-inbox-preview]");
  preview.onchange=async e=>{
    e.stopPropagation();
    const value=preview.checked;
    preview.disabled=push.disabled=true;
    try{
      const sub=await waitFor((await waitFor(navigator.serviceWorker.ready)).pushManager.getSubscription());
      if(!sub)throw Error();
      const saved=await api({action:"forumPush",sub,lang,inboxPreview:value});
      if(!saved.active||saved.inboxPreview!==value)throw Error();
      status.textContent=t("Настройки сохранены","Settings saved","设置已保存");
    }catch{preview.checked=!value;status.textContent=error}
    finally{preview.disabled=!active;push.disabled=!supported}
  };
  async function syncPush(toggle){
    if(!supported){
      push.hidden=true;
      $("[data-info]").textContent=t("Уведомления доступны на сайте. На iPhone добавьте сайт на экран «Домой» и откройте с иконки","In-app alerts are available. On iPhone, add the site to your Home Screen and open it there.","可使用站内通知。在 iPhone 上请添加到主屏幕后打开。");
      return;
    }
    push.disabled=true;
    push.textContent=toggle?t("Сохраняем…","Saving…","保存中…"):t("Проверяем push…","Checking push…","正在检查推送…");
    try{
      if(toggle&&!active&&Notification.permission!=="granted"){
        if(await waitFor(Notification.requestPermission(),45000)!=="granted"){
          status.textContent=t("Разрешите уведомления в настройках браузера","Allow notifications in browser settings","请在浏览器设置中允许通知");
          return;
        }
      }
      const reg=await waitFor(navigator.serviceWorker.ready);
      let sub=await waitFor(reg.pushManager.getSubscription());
      if(!sub&&toggle&&!active){
        const res=await fetch("https://api.beamwrt.cc/site/key",{signal:AbortSignal.timeout(9000)});
        sub=await waitFor(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:(await res.json()).key}),20000);
      }
      const state=sub&&await api({action:"forumPush",sub,lang,...(toggle?{value:!active}:{})});
      active=!!state?.active;
      preview.checked=active&&!!state.inboxPreview;
      preview.disabled=!active;
      if(toggle)status.textContent=active?t("Push включены","Push enabled","已开启推送"):t("Push отключены","Push disabled","已关闭推送");
    }catch{status.textContent=t("Не удалось подключиться к службе уведомлений, попробуйте ещё раз","Push service unavailable, please retry","推送服务暂不可用，请重试")}finally{updatePush()}
  }
  push.onclick=()=>syncPush(true);
  prefs.onchange=async e=>{
    for(const input of checks) input.disabled=true;
    try{
      await api({action:"alertSettings",...Object.fromEntries(checks.map(i=>[i.name,i.checked]))});
      status.textContent=t("Настройки сохранены","Settings saved","设置已保存");
    }catch{e.target.checked=!e.target.checked;status.textContent=error}
    finally{for(const input of checks) input.disabled=false}
  };
  async function mark(id,all){
    const data=await api({action:"seen",until:id,all});
    if(signal.aborted)return;
    window.dispatchEvent(new Event("beam-alerts-read"));
    try{localStorage.setItem("beam-alerts-read",String(Date.now()))}catch{}
    badge(data.unread,t,data.talkUnread);
    seen.hidden=!data.unread||!["all","unread"].includes(filter);
  }
  async function load(before,next=filter){
    if(loading)return;
    loading=true;
    compact.disabled=true;
    for(const b of [...tabs,more,seen,$("[data-refresh]")])b.disabled=true;
    items.setAttribute("aria-busy","true");
    status.textContent=items.childNodes.length?"":t("Загрузка…","Loading…","加载中…");
    try{
      const data=await api({action:"inbox",before,filter:next});
      if(signal.aborted)return;
      filter=next;
      for(const tab of tabs)tab.setAttribute("aria-pressed",String(tab.dataset.alertFilter===filter));
      badge(data.unread,t,data.talkUnread);
      status.textContent="";
      if(!before){
        items.replaceChildren();
        newest=data.items[0]?.id||0;
        seen.hidden=!data.unread||!["all","unread"].includes(filter);
        prefs.hidden=false;
        showMail(data.mail);
        for(const input of checks)input.checked=!!data.settings[input.name];
        const list=$("[data-watches] div");
        list.replaceChildren();
        $("[data-watches] span").textContent=data.watches.length;
        if(!data.watches.length)list.textContent=t("Нажмите «Подписаться» в интересующей теме","Follow a topic to see it here","在主题中点击关注即可在此查看");
        for(const topic of data.watches){
          const row=document.createElement("div"), a=document.createElement("a"), btn=document.createElement("button");
          a.href=url(topic);topicTitle(row,a,topic);
          btn.type="button";btn.textContent=off;
          btn.onclick=async()=>{
            btn.disabled=true;
            try{await api({action:"watch",key:topic.id,value:false});await load()}
            catch{btn.disabled=false;status.textContent=error}
          };
          row.append(a,btn);list.append(row);
        }
        if(!newest)items.textContent=filter==="unread"?t("Всё прочитано","All caught up","全部已读"):filter!=="all"?t("Нет событий","No events","暂无通知"):t("Здесь появятся ответы и упоминания","Replies and mentions will appear here","回复和提及将在此显示");
      }
      for(const item of data.items){
        last=item.id;
        const a=document.createElement("a"), line=document.createElement("small"), title=document.createElement("b");
        a.href=url(item);a.className="notice-link";a.classList.toggle("unread",!item.seen);
        topicTitle(a,title,item);
        const when=document.createElement("time"), glyph=document.createElement("span");
        const date=new Date(item.created*1000);
        when.dateTime=date.toISOString();
        when.textContent=date.toLocaleString(lang,{dateStyle:"short",timeStyle:"short"});
        glyph.className="notice-symbol";
        glyph.setAttribute("aria-hidden","true");
        glyph.innerHTML=item.reason==="mentions"?"@":icon(item.reason==="followed"?"bell":"message-circle");
        line.textContent=[item.actor,labels[item.reason]].filter(Boolean).join(" · ");
        a.append(glyph,title,line,when);
        a.onclick=async e=>{
          if(item.seen||e.ctrlKey||e.metaKey)return;
          e.preventDefault();
          try{await mark(item.id,false)}catch{}
          if(!signal.aborted)location.hash=a.hash;
        };
        const row=document.createElement("div");
        row.className="notice-row";
        row.append(a);
        if(!item.seen){
          const btn=document.createElement("button");
          btn.type="button";
          btn.title=t("Отметить прочитанным","Mark as read","标为已读");
          btn.setAttribute("aria-label",btn.title+" · "+item.title);
          btn.textContent="✓";
          btn.onclick=async()=>{
            btn.disabled=true;
            try{
              await mark(item.id,false);
              item.seen=true;
              a.classList.remove("unread");
              btn.remove();
              if(filter==="unread"){
                row.remove();
                if(!items.children.length)await load();
              }
            }catch{btn.disabled=false;status.textContent=error}
          };
          row.append(btn);
        }
        items.append(row);
      }
      const entries=[...panel.querySelectorAll(".notice-link,[data-watches] div>div")].map(node=>titles.get(node)).filter(Boolean);
      for(const {node,id,title} of entries)translation.apply(node,id,title);
      translation.observe(entries);
      more.hidden=!data.more;
    }catch{status.textContent=error}finally{items.removeAttribute("aria-busy");loading=false;compact.value=filter;compact.disabled=false;for(const b of [...tabs,more,seen,$("[data-refresh]")])b.disabled=false}
  }
  seen.onclick=async()=>{
    if(loading||!newest)return;
    seen.disabled=true;
    try{await mark(newest,true);await load()}
    catch{status.textContent=error}finally{seen.disabled=false}
  };
  more.onclick=()=>load(last);
  $("[data-refresh]").onclick=()=>load();
  let stale=false;
  function refreshIfStale(){
    if(stale && panel.open && !document.hidden && !loading && !delivery.open){
      stale=false;
      load();
    }
  }
  window.addEventListener("storage",event=>{
    if(event.key==="beam-alerts-read"){stale=true;refreshIfStale()}
  },{signal});
  document.addEventListener("visibilitychange",refreshIfStale,{signal});
  delivery.ontoggle=refreshIfStale;
  panel.ontoggle=()=>{if(panel.open){load();syncPush(false)}};
  panel.open=open;
  if(open)requestAnimationFrame(()=>{
    if(!signal.aborted&&panel.isConnected)panel.scrollIntoView({block:"start",behavior:"instant"});
  });
}

function mailPanel(box,{api,t,lang}) {
  box.innerHTML=`<label><input type="checkbox" data-email-toggle>${t("Получать уведомления на почту","Email notifications","接收邮件通知")}</label>
    <small>${t("Только выбранные выше события, если вы ещё не прочитали их на сайте, не чаще одного письма в 15 минут","Only unread events selected above, at most one email every 15 minutes","仅发送上面已选择的未读事件，每 15 分钟最多一封")}</small>
    <div data-verify hidden>
      <small>${t("Подтвердите адрес для уведомлений, он будет храниться в зашифрованном виде до отключения писем","Verify your address. It stays encrypted until you turn off emails.","请验证邮箱。地址将加密保存，关闭通知时删除。")}</small>
      <div class="flow"><input type="email" autocomplete="email" required maxlength="254" placeholder="name@example.com" aria-label="${t("Электронная почта","Email","邮箱")}">
      <button type="button" class="btn" data-send-code>${t("Получить код","Send code","发送验证码")}</button></div>
      <div class="flow" data-code-row hidden><input type="text" autocomplete="one-time-code" inputmode="numeric" maxlength="8" pattern="[0-9]{8}" required placeholder="${t("Код из письма","Email code","邮件验证码")}" aria-label="${t("Код из письма","Email code","邮件验证码")}">
      <button type="button" class="btn primary" data-confirm-mail>${t("Подтвердить","Verify","确认")}</button></div>
    </div><small role="status"></small>`;
  const get=s=>box.querySelector(s),toggle=get("[data-email-toggle]"), verify=get("[data-verify]"), email=get("[type=email]"), code=get("[type=text]"), row=get("[data-code-row]"), send=get("[data-send-code]"), confirm=get("[data-confirm-mail]"), status=get("[role=status]");
  let active=false,busy=false;
  function reset(value){
    active=toggle.checked=value;
    verify.hidden=row.hidden=true;
    email.value=code.value="";
  }
  async function update(action){
    if(busy)return;
    if(action!=="mailOff" && (!email.reportValidity() || (action==="mailConfirm"&&!code.reportValidity())))return;
    busy=true;
    for(const el of box.querySelectorAll("input,button"))el.disabled=true;
    status.textContent=t("Подождите…","Please wait…","请稍候…");
    try{
      const res=await api({action,lang,...(action==="mailOff"?{}:{email:email.value}),...(action==="mailConfirm"?{code:code.value}:{})});
      if(res.sent){
        row.hidden=false;
        code.value="";
        status.textContent=t("Введите код из письма в течение 10 минут","Enter the code within 10 minutes","请在10分钟内输入验证码");
      }else{
        reset(res.active);
        status.textContent=active?t("Письма включены","Email enabled","邮件通知已开启"):t("Письма отключены, адрес удалён","Email disabled, address removed","邮件通知已关闭，地址已删除");
      }
    }catch(e){
      if(active)toggle.checked=true;
      status.textContent=e.message==="429"?t("Слишком много запросов, попробуйте позже","Too many requests, try later","请求过多，请稍后再试"):
        e.message==="400"||e.message==="403"?t("Проверьте адрес и код, возможно, нужен новый код","Check the address and code or request another code","请检查邮箱和验证码或重新获取"):
        t("Не удалось обновить уведомления, попробуйте ещё раз","Could not update notifications, try again","更新失败，请重试");
    }finally{
      busy=false;
      for(const el of box.querySelectorAll("input,button"))el.disabled=false;
      if(!row.hidden)code.focus();
    }
  }
  toggle.onchange=()=>{
    status.textContent="";
    if(active)return update("mailOff");
    if(!toggle.checked)return reset(false);
    verify.hidden=false;email.focus();
  };
  email.oninput=()=>{row.hidden=true;code.value="";status.textContent=""};
  send.onclick=()=>update("mailSend");
  confirm.onclick=()=>update("mailConfirm");
  for(const el of [email,code])el.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();(el===email?send:confirm).click()}};
  return value=>{
    box.hidden=typeof value!=="boolean";
    if(!busy && (verify.hidden || value))reset(!!value);
  };
}
