import {fileControls} from "./fingerprints.js";
// One non-exportable signing key per local browser and paired router.
// Only the public key and a locally confirmed host fingerprint are displayed.
async function store(id, value) {
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open("beam-ssh-local",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("devices");
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction("devices",value?"readwrite":"readonly");
      const s=tx.objectStore("devices");
      const req=value?s.put(value,id):s.get(id);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally { db.close(); }
}
const pinPattern=/^SHA256:[A-Za-z0-9+/]{43}$/;
async function getKey(id){
  let key=await store(id);
  if(!key){
    const pair=await crypto.subtle.generateKey({name:"Ed25519"},false,["sign","verify"]);
    const raw=new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey));
    key={privateKey:pair.privateKey,raw,pin:""};
    await store(id,key);
  }
  if(key.privateKey.extractable || key.raw.length!==32) throw Error("Invalid local key");
  return key;
}
async function forgetKey(id){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open("beam-ssh-local",1);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try {
    await new Promise((resolve,reject)=>{
      const tx=db.transaction("devices","readwrite");
      tx.objectStore("devices").delete(id);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    });
  } finally { db.close(); }
}
export async function pairing(t,id){
  const key=await getKey(id);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",key.raw));
  const label="Beam-browser-"+Array.from(digest.slice(0,6),v=>v.toString(16).padStart(2,"0")).join("");
  const pub="ssh-ed25519 "+btoa("\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20"+String.fromCharCode(...key.raw))+" "+label;
  const dialog=document.createElement("dialog");
  dialog.className="brm-pair";
  const h=document.createElement("h3"),help=document.createElement("p"),text=document.createElement("textarea");
  h.textContent=t("Ключ этого браузера","This browser’s key","此浏览器的密钥");
  h.id="brm-title";h.tabIndex=-1;h.autofocus=true;
  dialog.setAttribute("aria-labelledby",h.id);
  function part(tag,cls,content){
    const el=document.createElement(tag);
    el.className=cls;
    el.textContent=content;
    return el;
  }
  const identity=part("span","brm-id",label);
  const first=part("strong","brm-step",t("Открытый ключ браузера → роутер","Browser public key → router","浏览器公钥 → 路由器"));
  help.textContent=t("Закрытый ключ остаётся в этом браузере. В локальной LuCI откройте «Система → Удалённое управление → Добавить браузер» и вставьте весь ключ. В старых версиях используйте «Система → Администрирование → SSH-ключи».",
    "The private key stays in this browser. In local LuCI, open System → Remote access → Add browser and paste the full key. On older versions use System → Administration → SSH-Keys.",
    "私钥保留在此浏览器中。在本地 LuCI 打开系统 → 远程管理 → 添加浏览器，粘贴完整公钥。旧版本请使用系统 → 管理权 → SSH 密钥。");
  const second=part("strong","brm-step",t("Отпечаток SSH-ключа роутера → браузер","Router SSH fingerprint → browser","路由器 SSH 指纹 → 浏览器"));
  const pinHelp=part("p","",t("Вставьте отпечаток SSH из раздела «Система → Удалённое управление». У сертификата LuCI другой отпечаток.","Paste the SSH fingerprint from System → Remote access. The LuCI certificate has a different fingerprint.","粘贴系统 → 远程管理中的 SSH 指纹。LuCI 证书指纹与此不同。"));
  const warning=part("aside","brm-warning","");
  warning.append(part("strong","",t("Ключ даёт права root","This key grants root access","此密钥授予 root 权限")),
    part("div","",t("Он работает и вне профиля Beam WRT, включая SSH по локальной сети. Удаление из браузера не отзывает доступ. Для отзыва откройте в LuCI «Система → Удалённое управление → Доверенные браузеры».",
      "The key also works outside Beam WRT, including SSH over your LAN. Forgetting it here does not revoke access. In LuCI, use System → Remote access → Trusted browsers to revoke it.",
      "此密钥也可在个人资料之外用于局域网 SSH。仅在浏览器中删除不会撤销权限。请在 LuCI 系统 → 远程管理 → 受信任的浏览器中撤销。")));
  const feedback=part("div","brm-feedback","");
  feedback.setAttribute("role","status");
  text.readOnly=true;text.value=pub;text.rows=3;
  text.setAttribute("aria-label",t("Открытый ключ","Public key","公钥"));
  const pin=document.createElement("input");pin.placeholder="SHA256:…";pin.value=key.pin;
  pin.setAttribute("aria-label",t("Отпечаток роутера","Router fingerprint","路由器指纹"));
  const save=document.createElement("button"),close=document.createElement("button"),copy=document.createElement("button");
  for(const b of [save,close,copy]){b.className="btn";b.type="button";}
  copy.textContent=t("Копировать ключ","Copy public key","复制公钥");
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(pub);feedback.textContent=t("Ключ скопирован","Key copied","密钥已复制");}
    catch{text.focus();text.select();feedback.textContent=t("Скопируйте выделенный ключ вручную","Copy the selected key manually","请手动复制选中的密钥");}
  };
  save.textContent=t("Подтвердить отпечаток","Confirm fingerprint","确认指纹");
  close.textContent=t("Закрыть","Close","关闭");
  close.onclick=()=>dialog.close();
  const forget=document.createElement("button");forget.className="btn";forget.type="button";
  forget.textContent=t("Забыть ключ в этом браузере","Forget key in this browser","在此浏览器中忘记密钥");
  forget.onclick=async()=>{
    if(!confirm(t("Удалить локальную запись ключа в этом браузере? На роутере ключ останется действующим — отзовите его в локальной LuCI (Система → Удалённое управление → Доверенные браузеры).",
      "Delete the local key record in this browser? The key stays valid on the router — revoke it in local LuCI (System → Remote access → Trusted browsers).",
      "删除此浏览器中的本地密钥记录？密钥在路由器上仍然有效——请在本地 LuCI（系统 → 远程管理 → 受信任的浏览器）中撤销。"))) return;
    try{await forgetKey(id);}catch{}
    dialog.close();
  };
  save.onclick=async()=>{
    const next=pin.value.trim();
    if(!pinPattern.test(next)){pin.setCustomValidity(t("Нужен отпечаток SHA256","SHA256 fingerprint required","需要 SHA256 指纹"));pin.reportValidity();return;}
    if(key.pin && next!==key.pin && !confirm(t("Сменить доверенный ключ роутера?","Replace trusted router key?","替换可信路由器密钥？")))return;
    await store(id,{...key,pin:next});dialog.close();
  };
  pin.oninput=()=>pin.setCustomValidity("");
  save.classList.add("brm-primary");
  forget.classList.add("brm-forget");
  const actions=part("div","brm-actions","");
  actions.append(copy,feedback);
  const footer=part("div","brm-footer","");
  footer.append(forget,close);
  dialog.append(h,identity,warning,first,help,text,actions,second,pinHelp,pin,fileControls(t,"SSH",pin),save,footer);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
}
let loading;
async function load(){
  await new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="/ui/ssh-go.js";script.onload=resolve;script.onerror=reject;document.head.append(script);
  });
  const go=new globalThis.Go();
  const res=await fetch("/ui/ssh.wasm?v=pty1");
  if(!res.ok)throw Error("SSH unavailable");
  const {instance}=await WebAssembly.instantiate(await res.arrayBuffer(),go.importObject);
  void go.run(instance);
}
export async function sshDevice(id){
  const key=await store(id);
  if(!key || !pinPattern.test(key.pin) || key.privateKey.extractable)return null;
  await (loading ??= load().catch(e=>{loading=null;throw e;}));
  return {publicKey:key.raw,pin:key.pin,sign:async bytes=>{
    try{return new Uint8Array(await crypto.subtle.sign("Ed25519",key.privateKey,bytes));}
    catch{return new Uint8Array();}
  }};
}
