import {voterId} from "./forum-read.js";

const escape = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

export function reportDialog({api,t,key,rid,signal}) {
  const dialog=document.createElement("dialog");
  dialog.className="forum mod-dialog";
  dialog.innerHTML=`<form><h2>${t("Жалоба на публикацию","Report a post","举报帖子")}</h2>
    <label>${t("Что случилось","What happened","举报原因")}<textarea name="reason" required minlength="5" maxlength="400"></textarea></label>
    <p role="status"></p><div class="fr-line"><button type="submit" class="btn primary">${t("Отправить жалобу","Send report","发送举报")}</button>
    <button type="button" class="btn" data-close>${t("Закрыть","Close","关闭")}</button></div></form>`;
  const form=dialog.querySelector("form"), note=dialog.querySelector("[role=status]");
  const send=form.querySelector('[type="submit"]');
  dialog.querySelector("[data-close]").onclick=()=>dialog.close();
  const abort=()=>dialog.close();
  signal.addEventListener("abort",abort,{once:true});
  dialog.addEventListener("close",()=>{
    signal.removeEventListener("abort",abort);
    dialog.remove();
  },{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();
    send.disabled=true;
    try {
      await api({action:"report",key,rid,reason:form.elements.reason.value.trim()});
      note.textContent=t("Жалоба отправлена","Report sent","举报已提交");
    } catch {
      note.textContent=t("Не удалось отправить жалобу. Проверьте причину и повторите.","Unable to submit. Check the reason and try again.","无法提交，请检查原因后重试。");
      send.disabled=false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}

export async function reportQueue(root,{t,lang,signal,args}) {
  const resolved=args[1]==="closed";
  const date=value=>new Date(value*1000).toLocaleString(lang);
  const base="#admin/reports";
  root.innerHTML=`<div class="fr-line ad-between"><h2>${t("Жалобы","Reports","举报")}</h2>
    <div class="fr-line"><a class="btn" aria-current="${!resolved}" href="${base}">${t("На рассмотрении","Pending","待处理")}</a>
    <a class="btn" aria-current="${resolved}" href="${base}/closed">${t("Рассмотренные","Closed","已处理")}</a></div></div>
    <p role="status"></p><div data-queue></div><button class="btn" data-more hidden>${t("Показать ещё","Show more","显示更多")}</button>`;
  const queue=root.querySelector("[data-queue]"), status=root.querySelector("[role=status]"), more=root.querySelector("[data-more]");
  const api=async body=>{
    const response=await fetch("https://api.beamwrt.cc/site/community",{
      method:"POST",credentials:"include",signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),
      headers:{"Content-Type":"application/json"},body:JSON.stringify({id:voterId(),manage:true,...body})
    });
    if(!response.ok)throw Error(String(response.status));
    return response.json();
  };
  let after,loading=false;
  async function load(){
    if(loading)return;
    loading=true;
    status.textContent=t("Загружаю…","Loading…","正在加载…");
    try {
      const data=await api({action:"reports",resolved,after});
      for(const item of data.rows){
        const topic=item.kind=== "talk" || item.kind==="idea"
          ? `<a href="#admin/${item.kind}/${item.topic}${item.reply?"/0/"+item.reply:""}">${escape(item.title)} ↗</a>`:"";
        const author=item.member?`<a href="#admin/users/handle=${encodeURIComponent(item.author)}">@${escape(item.author)}</a>`:"";
        queue.insertAdjacentHTML("beforeend",`<article class="fr-card report-card" data-report="${item.id}">
          <h3>${topic || t("Публикация недоступна","Post unavailable","帖子不可用")}</h3>
          <small>${date(item.created)} · @${escape(item.reporter)} ${author?" → "+author:""}</small>
          <p><strong>${t("Причина","Reason","原因")}</strong><br>${escape(item.reason)}</p>
          ${item.excerpt?`<blockquote>${escape(item.excerpt)}</blockquote>`:""}
          ${resolved?`<p>${item.outcome==="reviewed"?t("Рассмотрено","Reviewed","已审查"):t("Отклонено","Dismissed","已驳回")} · @${escape(item.resolver)} · ${date(item.resolved)}</p>`:
          `<div class="fr-line"><button type="button" class="btn primary" data-outcome="reviewed">${t("Отметить рассмотренной","Mark reviewed","标为已审查")}</button>
          <button type="button" class="btn" data-outcome="dismissed">${t("Отклонить жалобу","Dismiss report","驳回举报")}</button></div>`}</article>`);
        after=item.id;
      }
      more.hidden=!data.more;
      status.textContent=queue.children.length?"":t("Жалоб нет","No reports","暂无举报");
    }catch{
      status.textContent=t("Не удалось загрузить жалобы","Could not load reports","无法加载举报");
      more.hidden=false;
    }finally{loading=false}
  }
  more.onclick=load;
  queue.onclick=async event=>{
    const button=event.target.closest("[data-outcome]");
    if(!button || button.closest("[data-report]").getAttribute("aria-busy")==="true")return;
    const card=button.closest("[data-report]");
    card.setAttribute("aria-busy","true");
    try {
      await api({action:"resolveReport",key:Number(card.dataset.report),outcome:button.dataset.outcome});
      card.remove();
      if(!queue.children.length)await load();
    }catch {
      card.removeAttribute("aria-busy");
      status.textContent=t("Не удалось закрыть жалобу. Обновите список и повторите.","Could not close the report. Refresh and try again.","无法关闭举报，请刷新后重试。");
    }
  };
  await load();
}
