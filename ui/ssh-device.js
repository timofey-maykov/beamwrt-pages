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
  h.textContent+=" · "+label;
  help.textContent=t("Добавьте открытый ключ в локальной LuCI в разделе «Система → Администрирование → SSH-ключи». Затем вставьте отпечаток роутера из раздела «Удалённое управление». Ключ даёт root-доступ к роутеру и действует вне профиля Beam WRT — в том числе при прямом SSH из локальной сети. Кнопка «Забыть ключ в этом браузере» удаляет только локальную запись; на роутере ключ остаётся действующим, пока вы не отзовёте его в локальной LuCI (Система → Удалённое управление → Доверенные браузеры).",
    "Add the public key in local LuCI under System → Administration → SSH-Keys. Enter the router fingerprint from Remote Access. The key grants root access to the router and works outside the Beam WRT profile — including direct SSH from the local network. “Forget key in this browser” removes only the local record; the key stays valid on the router until you revoke it in local LuCI (System → Remote access → Trusted browsers).",
    "在本地 LuCI 系统 → 管理权 → SSH 密钥中添加公钥，然后从远程管理复制路由器指纹。此密钥授予路由器 root 权限，也适用于 Beam WRT 个人资料之外，包括本地网络的直接 SSH。“在此浏览器中忘记密钥”只删除本地记录；在本地 LuCI（系统 → 远程管理 → 受信任的浏览器）撤销前，密钥在路由器上仍然有效。");
  text.readOnly=true;text.value=pub;text.rows=4;
  const pin=document.createElement("input");pin.placeholder="SHA256:…";pin.value=key.pin;
  pin.setAttribute("aria-label",t("Отпечаток роутера","Router fingerprint","路由器指纹"));
  const save=document.createElement("button"),close=document.createElement("button"),copy=document.createElement("button");
  for(const b of [save,close,copy]){b.className="btn";b.type="button";}
  copy.textContent=t("Копировать ключ","Copy public key","复制公钥");
  copy.onclick=async()=>{text.select();await navigator.clipboard.writeText(pub).catch(()=>{});};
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
  dialog.append(h,help,text,copy,pin,save,forget,close);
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
  const res=await fetch("/ui/ssh.wasm");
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
