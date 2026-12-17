// Keep the live editor in place, including its selection, files and undo history.
export function patchList(list,html,handle,prepare){
  const tpl=document.createElement("template");
  tpl.innerHTML=html;
  prepare?.(tpl.content);
  const editor=list.querySelector("[data-editor=reply]");
  const old=new Map([...list.querySelectorAll(":scope > article[data-entry]")].map(el=>[el.dataset.entry,el]));
  const anchor=editor?.contains(document.activeElement)?editor:
    [...old.values()].find(el=>el.getBoundingClientRect().bottom>80);
  const y=anchor?.getBoundingClientRect().top;
  let cursor=list.firstElementChild;
  for(const node of [...tpl.content.children]){
    let target=node;
    if(node.matches("[data-editor=reply]")&&editor?.dataset.author===handle)target=editor;
    else if(node.dataset.entry){
      const prior=old.get(node.dataset.entry);
      if(prior){
        const open=[...prior.querySelectorAll("details")].map(d=>d.open);
        node.querySelectorAll("details").forEach((d,i)=>{if(open[i])d.open=true});
        if(prior.isEqualNode(node))target=prior;
        else if(prior.querySelector(".post-main")?.isEqualNode(node.querySelector(".post-main"))){
          prior.querySelector(".post-author").replaceWith(node.querySelector(".post-author"));
          target=prior;
        }
      }
    }else if(cursor?.isEqualNode(node))target=cursor;
    if(target===editor){
      while(cursor&&cursor!==editor){const next=cursor.nextElementSibling;cursor.remove();cursor=next}
    }
    if(cursor!==target)list.insertBefore(target,cursor);
    else cursor=cursor.nextElementSibling;
  }
  while(cursor){const next=cursor.nextElementSibling;cursor.remove();cursor=next}
  if(anchor?.isConnected && y<innerHeight)window.scrollBy(0,anchor.getBoundingClientRect().top-y);
}

export function liveUpdates(signal,refresh){
  let pending=false;
  async function run(){
    if(pending||document.hidden||signal.aborted||document.querySelector("dialog[open]"))return;
    pending=true;
    try{await refresh()}catch{/* Retry on the next tick, keep the current view. */}
    finally{pending=false}
  }
  const timer=setInterval(run,25000);
  document.addEventListener("visibilitychange",run,{signal});
  window.addEventListener("online",run,{signal});
  signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
}
