// Public fingerprints only. File contents are read locally, never submitted.
export const validPin = value => typeof value==="string" && /^SHA256:[A-Za-z0-9+/]{43}$/.test(value);
const slot=id=>"beam.luci.pin.v1."+id;
export function savedPin(id){
  try{
    const value=localStorage.getItem(slot(id));
    return validPin(value)?value:"";
  }catch{return "";}
}
export function rememberPin(id,pin){
  if(!id||!validPin(pin))return false;
  try{
    const old=localStorage.getItem(slot(id));
    if(old&&old!==pin)return false;
    localStorage.setItem(slot(id),pin);
    return true;
  }catch{return false;}
}
export function fileControls(t,kind,input){
  const row=document.createElement("div");
  row.className="brm-actions brm-files";
  const file=document.createElement("input");
  file.type="file";file.accept=".txt,.sha256,text/plain";file.hidden=true;
  const load=document.createElement("button"),download=document.createElement("button");
  const status=document.createElement("div");
  status.className="brm-feedback";status.setAttribute("role","status");
  for(const b of [load,download]){b.type="button";b.className="btn";}
  load.textContent=t("Из файла","From file","从文件导入");
  download.textContent=t("Скачать отпечаток","Download fingerprint","下载指纹");
  const sync=()=>{download.disabled=!validPin(input.value.trim());};
  input.addEventListener("input",sync);sync();
  load.onclick=()=>file.click();
  const prefix="BeamWRT "+kind+" ";
  file.onchange=async()=>{
    const f=file.files[0];file.value="";
    if(!f)return;
    status.textContent="";
    try{
      if(f.size>256)throw Error();
      let value=(await f.text()).trim();
      if(value.startsWith(prefix))value=value.slice(prefix.length);
      if(!validPin(value))throw Error();
      input.value=value;
      input.dispatchEvent(new Event("input"));
      input.focus();
    }catch{
      status.textContent=t("Нужен текстовый файл с одним отпечатком","Expected a text file with one fingerprint","请选择只含一个指纹的文本文件")+" "+kind+" (SHA256:…).";
    }
  };
  download.onclick=()=>{
    const value=input.value.trim();
    if(!validPin(value))return;
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([prefix+value+"\n"],{type:"text/plain"}));
    a.download="beam-"+kind.toLowerCase()+"-fingerprint.txt";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  row.append(file,load,download,status);
  return row;
}

export function luciPinDialog(t,id,manage=false){
  const saved=savedPin(id);
  if(saved&&!manage)return Promise.resolve({pin:saved});
  return new Promise(resolve=>{
    const dialog=document.createElement("dialog");
    dialog.className="brm-pair";
    const add=(tag,text,cls="")=>{
      const el=document.createElement(tag);el.textContent=text;el.className=cls;dialog.append(el);return el;
    };
    const title=add("h3",t("Отпечаток сертификата LuCI","LuCI certificate fingerprint","LuCI 证书指纹"));
    dialog.setAttribute("aria-label",title.textContent);
    add("p",t("Сверьте отпечаток в локальной LuCI в разделе «Система → Удалённое управление». Для SSH используется другой отпечаток.",
      "Check the fingerprint in local LuCI under System → Remote access. SSH uses a different fingerprint.",
      "请在本地 LuCI 的系统 → 远程管理中核对指纹。SSH 使用不同的指纹。"));
    const input=add("input","");
    input.autocapitalize="off";input.setAttribute("autocorrect","off");input.placeholder="SHA256:…";input.autocomplete="off";input.spellcheck=false;
    input.setAttribute("aria-label",title.textContent);input.value=saved;
    dialog.append(fileControls(t,"LuCI",input));
    const label=add("label",t("Запомнить в этом браузере после проверки","Remember in this browser after verification","验证后在此浏览器记住"),"brm-remember");
    const remember=document.createElement("input");remember.type="checkbox";remember.checked=true;
    label.prepend(remember);
    const next=add("button",t("Подключиться","Connect","连接"),"btn brm-primary");
    if(saved){
      const forget=add("button",t("Забыть отпечаток LuCI","Forget LuCI fingerprint","忘记 LuCI 指纹"),"btn brm-forget");
      forget.onclick=()=>{
        try{localStorage.removeItem(slot(id));
          if("caches" in window)void forgetHomePin(id);
          dialog.close();}
        catch{alert(t("Хранилище недоступно","Storage unavailable","存储不可用"));}
      };
      label.remove();next.remove();input.readOnly=true;
      dialog.querySelector(".brm-files button").remove();
    }
    add("button",t("Отмена","Cancel","取消"),"btn").onclick=()=>dialog.close();
    let choice=null;
    input.oninput=()=>input.setCustomValidity("");
    next.onclick=()=>{
      input.value=input.value.trim().replace(/^sha256:/i,"SHA256:");
      if(!validPin(input.value.trim())){
        input.setCustomValidity(t("Нужен отпечаток SHA256","SHA256 fingerprint required","需要 SHA256 指纹"));
        input.reportValidity();return;
      }
      choice={pin:input.value.trim(),remember:remember.checked};
      dialog.close();
    };
    dialog.onclose=()=>{dialog.remove();resolve(choice);};
    document.body.append(dialog);dialog.showModal();
  });
}

async function forgetHomePin(id){
  try {
    const cache=await caches.open("bh-verified-v1");
    const key="/home/.verified-v1";
    const hit=await cache.match(key);
    if(!hit)return;
    const keep=(await hit.json()).filter(row=>row.id!==id);
    if(keep.length)await cache.put(key,new Response(JSON.stringify(keep)));
    else await cache.delete(key);
  } catch {}
}
