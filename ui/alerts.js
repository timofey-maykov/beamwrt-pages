import { voterId } from "./forum-read.js";

export function badge(count,t) {
  const link=document.querySelector("#account");
  if (!link || !Number.isInteger(count) || link.hasAttribute("aria-haspopup")) return;
  link.querySelector(".notice-count")?.remove();
  link.hash=count?"community/profile/alerts":"community/profile";
  const text=t("Непрочитанные","Unread","未读")+" · "+count;
  link.setAttribute("aria-label",t("Профиль","Profile","个人资料")+" "+link.title+(count?", "+text:""));
  if(count){
    const chip=document.createElement("span");
    chip.className="notice-count";
    chip.textContent=count>99?"99+":String(count);
    chip.title=text;
    link.append(chip);
  }
  const current=document.querySelector(".alert-box summary output");
  if(current) current.textContent=count||"";
}
export function trackAlerts(account,handle,t,signal) {
  if(account.dataset.tracking || signal.aborted) return;
  account.dataset.tracking="1";
  async function refresh(){
    if(!account.isConnected || document.hidden || signal.aborted)return;
    try{
      const res=await fetch("https://api.beamwrt.cc/site/community",{
        method:"POST",headers:{"content-type":"application/json"},credentials:"include",
        body:JSON.stringify({id:voterId(),action:"unread",asMember:handle}),
        signal:AbortSignal.any([signal,AbortSignal.timeout(7500)])
      });
      if(res.ok && account.isConnected)badge((await res.json()).unread,t);
    }catch{}
  }
  refresh();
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
  <div data-prefs hidden><strong>${t("Когда уведомлять","Notify me about","通知类型")}</strong>
  ${Object.entries(labels).map(([id,label])=>'<label><input type="checkbox" name="'+id+'">'+label+'</label>').join("")}
  <button type="button" class="btn" data-push disabled>Push</button>
  <small data-info>${t("На сайте уведомления хранятся 30 дней, push включается отдельно в каждом браузере до выхода из профиля","Notifications stay for 30 days. Enable push per browser until sign-out.","站内通知保留 30 天。请在每个浏览器中单独开启推送，退出登录后停止。")}</small></div>
  <details data-watches><summary>${t("Мои подписки","Following","我的关注")} <span></span></summary><div></div></details>
  <div class="fr-line"><strong>${t("Последние события","Recent activity","最近通知")}</strong>
  <button type="button" data-refresh>${t("Обновить","Refresh","刷新")}</button>
  <button type="button" data-seen hidden>${t("Прочитать все","Mark all as read","全部标为已读")}</button></div>
  <div data-items></div><button class="btn" type="button" data-more-alerts hidden>${t("Показать ещё","Show more","显示更多")}</button></div>`;
  parent.append(panel);
  const $=s=>panel.querySelector(s), status=$("[role=status]"), push=$("[data-push]"), prefs=$("[data-prefs]"), items=$("[data-items]"), seen=$("[data-seen]"), more=$("[data-more-alerts]");
  const checks=[...prefs.querySelectorAll("input")];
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
      active=!!sub && (await api({action:"forumPush",sub,lang,...(toggle?{value:!active}:{})})).active;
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
    badge(data.unread,t);
    seen.hidden=!data.unread;
  }
  async function load(before){
    if(loading)return;
    loading=true;
    status.textContent=t("Загрузка…","Loading…","加载中…");
    try{
      const data=await api({action:"inbox",before});
      if(signal.aborted)return;
      badge(data.unread,t);
      status.textContent="";
      if(!before){
        items.replaceChildren();
        newest=data.items[0]?.id||0;
        seen.hidden=!data.unread;
        prefs.hidden=false;
        for(const input of checks)input.checked=!!data.settings[input.name];
        const list=$("[data-watches] div");
        list.replaceChildren();
        $("[data-watches] span").textContent=data.watches.length;
        if(!data.watches.length)list.textContent=t("Нажмите «Подписаться» в интересующей теме","Follow a topic to see it here","在主题中点击关注即可在此查看");
        for(const topic of data.watches){
          const row=document.createElement("div"), a=document.createElement("a"), btn=document.createElement("button");
          a.href=url(topic);a.textContent=topic.title;
          btn.type="button";btn.textContent=off;
          btn.onclick=async()=>{
            btn.disabled=true;
            try{await api({action:"watch",key:topic.id,value:false});await load()}
            catch{btn.disabled=false;status.textContent=error}
          };
          row.append(a,btn);list.append(row);
        }
        if(!newest)items.textContent=t("Здесь появятся ответы и упоминания","Replies and mentions will appear here","回复和提及将在此显示");
      }
      for(const item of data.items){
        last=item.id;
        const a=document.createElement("a"), line=document.createElement("small"), title=document.createElement("b");
        a.href=url(item);a.className="ad-event";a.classList.toggle("unread",!item.seen);
        title.textContent=item.title;
        line.textContent=labels[item.reason]+" · @"+item.actor+" · "+new Date(item.created*1000).toLocaleString(lang,{dateStyle:"short",timeStyle:"short"});
        a.append(line,title);
        a.onclick=async e=>{
          if(item.seen||e.ctrlKey||e.metaKey)return;
          e.preventDefault();
          try{await mark(item.id,false)}catch{}
          if(!signal.aborted)location.hash=a.hash;
        };
        items.append(a);
      }
      more.hidden=!data.more;
    }catch{status.textContent=error}finally{loading=false}
  }
  seen.onclick=async()=>{
    try{await mark(newest,true);items.querySelectorAll(".unread").forEach(a=>a.classList.remove("unread"))}
    catch{status.textContent=error}
  };
  more.onclick=()=>load(last);
  $("[data-refresh]").onclick=()=>load();
  panel.ontoggle=()=>{if(panel.open){load();syncPush(false)}};
  panel.open=open;
  if(open)panel.scrollIntoView({block:"nearest"});
}
