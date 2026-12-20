export function pollView({t,esc,labels}) {
  const question = p => esc(p.id===1 && p.title==="Что сделать дальше?" ? t("Что сделать дальше?","What should we work on next?","下一步做什么？") : p.title);
  const count = p => p.votes.reduce((sum,v)=>sum+v.n,0);
  const controls = '<div class="translation-controls"><small data-translation-note hidden></small><button type="button" data-original-toggle hidden></button></div>';
  const votes = p => t("Голосов","Votes","票数")+" · "+count(p);
  const option = (p,v) => esc(p.id===1 ? labels[v] || v : v);
  const status = t("Идёт голосование","Voting open","投票中");
  const colors=["#428bff","#22bfac","#a484ff","#f8aa4e","#eb668d","#31b9ed","#b3c955","#ec82d9"];
  function unit(n) {
    const ru = n%10===1 && n%100!==11 ? "голос" :
      n%10>=2 && n%10<=4 && !(n%100>=12 && n%100<=14) ? "голоса" : "голосов";
    return t(ru,n===1?"vote":"votes","票");
  }
  function chart(p) {
    const total=count(p);
    if(p.votes.filter(v=>v.n>0).length<2) return "";
    let cursor=0;
    const segments=p.options.map((v,i)=>{
      const n=p.votes.find(x=>x.choice===v)?.n||0;
      if(!n)return "";
      const length=n*100/total,gap=Math.min(length*.12,.8),start=cursor;
      cursor+=length;
      return `<circle cx="100" cy="100" r="88" stroke="${colors[i]}" pathLength="100" stroke-dasharray="${length-gap} 100" stroke-dashoffset="${-start-gap/2}"/>`;
    }).join("");
    return `<div class="poll-ring" aria-hidden="true"><svg viewBox="0 0 200 200" fill="none" stroke-width="18">${segments}</svg><div><strong>${total}</strong>${unit(total)}</div></div>`;
  }
  function results(p,interactive=false) {
    const total=count(p);
    const high=Math.max(0,...p.votes.map(v=>v.n));
    const unique=total>1 && p.votes.filter(v=>v.n===high).length===1;
    return `<div class="poll" role="group" aria-label="${t("Варианты ответа","Options","选项")}">${p.options.map((v,i)=>{
      const vote=p.votes.find(x=>x.choice===v), n=vote?.n||0;
      const share=total?n/total:0;
      const percent=n && share<.01 ? "&lt;1" : share<1 && share>.99 ? "&gt;99" : Math.round(100*share);
      const tag=unique && n===high ? `<span class="poll-lead">${t("Лидер","Leading","领先")}</span>`:"";
      return `<button type="button" data-act="pick" data-key="${p.id}" data-option="${i}" style="--series:${colors[i]};--ratio:${share}" aria-pressed="${!!vote?.mine}" ${interactive?"":"disabled"}>
        ${interactive?'<i aria-hidden="true"></i>':""}
        <span class="poll-title"><span data-translation-field="option${i}">${option(p,v)}</span>${tag}${vote?.mine?`<em>${t("Ваш голос","Your vote","您的投票")}</em>`:""}</span>
        <small>${n} ${unit(n)}</small><b>${percent}%</b>
        <span class="poll-track" aria-hidden="true"><i></i></span></button>`;
    }).join("")}</div>`;
  }
  function animate(list,prev) {
    if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for(const button of list.querySelectorAll(".ballot .poll button")){
      const start=prev?.id===Number(button.dataset.key)?prev.widths[button.dataset.option]:0;
      const end=Number(button.style.getPropertyValue("--ratio"));
      if(start!==end)button.querySelector(".poll-track i").animate(
        [{transform:"scaleX("+(start||0)+")"},{transform:"scaleX("+end+")"}],
        {duration:440,easing:"cubic-bezier(.2,.7,.2,1)"});
    }
  }
  function snapshot(list){
    const buttons=[...list.querySelectorAll(".ballot .poll button")];
    return {id:Number(buttons[0]?.dataset.key),widths:buttons.map(b=>Number(b.style.getPropertyValue("--ratio")))};
  }
  function render(rows,{admin,manage,handle,offset}) {
    const p=rows.find(r=>!r.closed), archive=rows.filter(r=>r.closed===1), trash=rows.filter(r=>r.closed===2);
    const tools=r=>!r.editVersion?"":r.closed===2?
      `<button class="btn" data-act="restorePoll" data-key="${r.id}">${t("Вернуть в архив","Restore to archive","恢复到归档")}</button>`:
      `<button class="btn" data-act="editPoll" data-key="${r.id}">${t("Изменить","Edit","编辑")}</button>
       <button class="btn" data-act="deletePoll" data-key="${r.id}">${t("Удалить","Delete","删除")}</button>`;
    let html="";
    if(p) {
      const mine=p.votes.some(v=>v.mine), ring=chart(p);
      html=`<article class="ballot${ring?" has-ring":""}" ${manage?"":`data-translation data-poll-translation="${p.id}"`}>
        <div class="poll-top"><strong>${status}</strong><span>${votes(p)}</span></div>
        <h3 data-translation-field="question">${question(p)}</h3>
        ${handle&&!manage?`<p>${mine?t("Чтобы изменить голос, выберите другой вариант","Select another option to change your vote","选择其他选项可更改投票"):t("Выберите один вариант","Choose one option","请选择一项")}</p>`:""}
        <div class="poll-chart">${results(p,!!handle&&!manage)}${ring}</div>
        ${manage?"":controls}
        <div class="poll-foot">
        ${manage?"":handle?`<button class="btn primary" data-act="vote" data-key="${p.id}" disabled>${mine?t("Изменить голос","Change vote","更改投票"):t("Проголосовать","Vote","投票")}</button>`:
        `<button class="btn primary" data-act="join-poll">${t("Войти и проголосовать","Sign in to vote","登录后投票")}</button>`}
        ${tools(p)}
        ${admin?`<button data-act="close" data-key="${p.id}">${t("Завершить опрос","Close poll","结束投票")}</button>`:""}
        </div>
      </article>`;
    } else if(!offset) html=`<p class="poll-empty">${t("Открытых опросов пока нет","No open polls","暂无进行中的投票")}</p>`;
    if(archive.length) html+=`<section class="poll-archive"><h3>${t("Завершённые опросы","Past polls","已结束的投票")}</h3>${archive.map(r=>`<details ${manage?"":`data-translation data-poll-translation="${r.id}"`}><summary><span data-translation-field="question">${question(r)}</span><small>${votes(r)}</small></summary>${results(r)}${manage?"":controls}<div class="poll-foot">${tools(r)}</div></details>`).join("")}</section>`;
    if(trash.length)html+=`<section class="poll-archive"><h3>${t("Удалённые опросы","Deleted polls","已删除投票")}</h3>${trash.map(r=>`<div class="fr-line"><span>${question(r)}</span>${tools(r)}</div>`).join("")}</section>`;
    return html;
  }
  function pick(btn) {
    const group=btn.closest(".poll"),article=btn.closest(".ballot");
    for(const b of group.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b===btn));
    const submit=article.querySelector('[data-act="vote"]');
    submit.dataset.option=btn.dataset.option;
    submit.disabled=!!btn.querySelector("em");
    let selection=article.querySelector(".poll-selection");
    if(!selection){
      selection=document.createElement("span");
      selection.className="poll-selection";
      selection.setAttribute("role","status");
      submit.after(selection);
    }
    selection.textContent=submit.disabled?"":t("Выбрано","Selected","已选择")+" · "+btn.querySelector("[data-translation-field]").textContent;
  }
  function compose(root,poll) {
    const locked=poll&&(poll.id===1||count(poll)>0);
    root.innerHTML=`<form class="fr-card poll-edit" data-editor="publish">
      <label>${t("Вопрос","Question","问题")}<input name="title" required minlength="4" maxlength="100" placeholder="${t("Что добавить в следующую версию?","What should we add next?","下个版本应该添加什么？")}"></label>
      <strong>${t("Варианты ответа","Answer options","选项")} · <span data-count></span> / 8</strong>
      <div class="poll-options"></div>
      <button type="button" data-more>＋ ${t("Добавить вариант","Add option","添加选项")}</button>
      <details><summary>${t("Предпросмотр","Preview","预览")}</summary><section></section></details>
      <small>${poll?(locked?t("Можно изменить вопрос. Варианты закреплены, голоса сохранятся","Only the question can change. Options and votes are preserved.","只能修改问题，选项与票数将保留。"):t("Варианты можно менять до первого голоса","Options can change until the first vote","首次投票前可修改选项")):t("После публикации текущий опрос завершится, результаты останутся в архиве","Publishing closes the current poll and keeps its results","发布后当前投票将结束并保留结果")}</small>
      <div class="fr-line"><button class="btn primary">${poll?t("Сохранить","Save","保存"):t("Опубликовать","Publish","发布")}</button><button type="button" data-act="cancel">${t("Отмена","Cancel","取消")}</button></div></form>`;
    const form=root.querySelector("form"), items=form.querySelector(".poll-options"),more=form.querySelector("[data-more]");
    function update() {
      const options=Array.from(items.querySelectorAll("input"));
      more.disabled=options.length>=8;
      form.querySelector("[data-count]").textContent=options.length;
      options.forEach((el,i)=>{
        el.placeholder=t("Вариант ","Option ","选项 ")+(i+1);
        el.setAttribute("aria-label",el.placeholder);
        const remove=el.parentElement.lastElementChild;
        remove.disabled=options.length<=2;
        remove.setAttribute("aria-label",t("Удалить вариант ","Remove option ","删除选项 ")+(i+1));
      });
      const preview=form.querySelector("details section");
      const p={id:poll?.id||0,title:form.elements.title.value||form.elements.title.placeholder,options:options.map(el=>el.value||el.placeholder),votes:[]};
      preview.innerHTML=`<h3 data-translation-field="question">${question(p)}</h3>${results(p)}`;
    }
    function add(){
      if(items.children.length>=8)return;
      const row=document.createElement("div");
      row.innerHTML='<input name="option" required maxlength="80"><button type="button">×</button>';
      items.append(row);
      row.lastElementChild.onclick=()=>{
        if(items.children.length<=2)return;
        row.remove();update();more.focus();
      };
      update();
    }
    if(poll){
      form.dataset.editor="editPoll";
      form.dataset.poll=poll.id;
      form.dataset.version=poll.editVersion;
      form.elements.title.value=poll.title;
      for(const value of poll.options){
        add();
        const input=items.lastElementChild.firstElementChild;
        input.value=value;
        if(locked){
          input.readOnly=true;
          input.nextElementSibling.hidden=true;
          if(poll.id===1){
            input.type="hidden";
            const label=document.createElement("span");
            label.textContent=labels[value]||value;
            input.after(label);
          }
        }
      }
      more.hidden=!!locked;
      update();
    }else{add();add();}
    more.onclick=()=>{add();items.lastElementChild.firstElementChild.focus()};
    form.oninput=update;
  }
  return {render,pick,compose,animate,snapshot};
}
