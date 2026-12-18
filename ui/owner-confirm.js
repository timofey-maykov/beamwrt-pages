// Keep the profile open. Only the API can accept a fresh owner verification.
async function verify(path, payload) {
  const r = await fetch("https://api.beamwrt.cc/site/" + path, {
    method: "POST", credentials: "include", headers: {"Content-Type":"application/json"},
    body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error("verification failed");
  return r.json();
}
export async function confirmOwner(t, challenge, request) {
  const dialog = document.createElement("dialog");
  dialog.className = "brm-pair";
  const heading = document.createElement("h3");
  heading.textContent = t("Подтвердите подключение","Confirm connection","确认连接");
  dialog.setAttribute("aria-label",heading.textContent);
  const help = document.createElement("p");
  help.textContent = t(
    "Выходить из профиля не нужно. Подтвердите вход ключом доступа на этом устройстве или через привязанный Яндекс ID. На это есть две минуты.",
    "Stay signed in. Verify with a passkey on this device or your linked Yandex ID within two minutes.",
    "无需退出个人资料。请在两分钟内使用此设备上的通行密钥或已绑定的 Yandex ID 进行验证。");
  function button(text) {
    const b = document.createElement("button");
    b.type="button"; b.className="btn"; b.textContent=text;
    return b;
  }
  const key=button(t("Ключ доступа / Touch ID","Passkey / Touch ID","通行密钥 / Touch ID"));
  key.classList.add("brm-primary");
  const ya=button(t("Яндекс ID","Yandex ID","Yandex ID"));
  const submit=button(t("Подтвердить","Confirm","确认"));
  const cancel=button(t("Отмена","Cancel","取消"));
  const actions=document.createElement("div");
  actions.className="brm-actions";
  const status=document.createElement("p");
  status.setAttribute("role","status");
  actions.append(ya,cancel);
  dialog.append(heading,help,key,actions,status);
  document.body.append(dialog);
  return new Promise(resolve=>{
    let result=null;
    const timer=setTimeout(()=>dialog.close(),120000);
    dialog.onclose=()=>{
      clearTimeout(timer);
      dialog.remove();
      if(!result) request("close",{sid:challenge.sid}).catch(()=>{});
      resolve(result);
    };
    cancel.onclick=()=>dialog.close();
    const busy=flag=>{key.disabled=ya.disabled=submit.disabled=flag;};
    const failed=()=>{
      status.textContent=t("Подтверждение не получено. Повторите или выберите другой способ.","Not verified. Retry or choose another method.","未能验证，请重试或选择其他方式。");
      busy(false);
    };
    const finish=async()=>{
      busy(true);
      const r=await request("confirm",{nonce:challenge.nonce}).catch(()=>null);
      if(!dialog.open)return;
      if(r?.status===200 && r.sid===challenge.sid && r.ticket){
        result=r;dialog.close();return;
      }
      if([428,403,401].includes(r?.status)) return failed();
      status.textContent=t("Не удалось подтвердить вход. Начните заново.","Confirmation failed. Start again.","验证失败，请重新开始。");
    };
    submit.onclick=finish;
    key.onclick=async()=>{
      busy(true);
      status.textContent=t("Подтвердите вход на устройстве…","Verify on your device…","请在设备上验证…");
      try {
        const {ceremony}=await import("./key-login.js");
        const options=await verify("member",{action:"owner-verify-start"});
        if(!dialog.open)return;
        const response=await ceremony(options,false);
        if(!dialog.open)return;
        const checked=await verify("member",{action:"owner-verify-finish",response});
        if(!dialog.open)return;
        if(!checked.handle)throw Error();
        await finish();
      } catch { if(dialog.open)failed(); }
    };
    ya.onclick=async()=>{
      busy(true);
      const tab=window.open("about:blank","_blank");
      if(!tab){
        status.textContent=t("Разрешите открытие вкладки для Яндекса.","Allow a new tab for Yandex.","请允许打开 Yandex 新标签页。");
        busy(false);return;
      }
      tab.opener=null;
      try {
        const {url}=await verify("auth",{action:"owner-verify",provider:"yandex"});
        if(!dialog.open){tab.close();return;}
        const dest=new URL(url);
        if(dest.origin!=="https://oauth.yandex.ru" || dest.pathname!=="/authorize")throw Error();
        tab.location.replace(dest.href);
        status.textContent=t("После входа через Яндекс вернитесь сюда и нажмите «Подтвердить».","After signing in with Yandex, return here and press Confirm.","使用 Yandex 登录后，请返回并点击确认。");
        actions.insertBefore(submit,cancel);
        busy(false);
      } catch { tab.close(); if(dialog.open)failed(); }
    };
    dialog.showModal();
  });
}
