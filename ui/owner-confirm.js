// Reuse the site's normal login page. No account credentials in this dialog.
export async function confirmOwner(t, challenge, request) {
  const dialog = document.createElement("dialog");
  dialog.className = "brm-pair";
  const heading = document.createElement("h3");
  heading.textContent = t("Подтвердите вход владельца","Verify owner sign-in","验证站长身份");
  const help = document.createElement("p");
  help.textContent = t(
    "В новой вкладке выйдите из профиля и войдите снова через Яндекс или ключ доступа (Touch ID). Вернитесь сюда и нажмите «Подтвердить». На это есть две минуты.",
    "In a new tab, sign out and sign in again with Yandex or a passkey (Touch ID). Return here and confirm within two minutes.",
    "请在新标签页退出后使用 Yandex 或通行密钥（Touch ID）重新登录，并在两分钟内返回此处确认。");
  const link = document.createElement("a");
  link.href="/#community/profile"; link.target="_blank"; link.rel="noopener noreferrer";
  link.textContent=t("Открыть профиль","Open profile","打开个人资料");
  const submit=document.createElement("button"), cancel=document.createElement("button");
  submit.textContent=t("Подтвердить","Confirm","确认");
  cancel.textContent=t("Отмена","Cancel","取消");
  for(const el of [link,submit,cancel]) el.className="btn";
  const status=document.createElement("p");
  status.setAttribute("role","status");
  dialog.append(heading,help,link,status,submit,cancel);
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
    submit.onclick=async()=>{
      submit.disabled=true;
      const r=await request("confirm",{nonce:challenge.nonce}).catch(()=>null);
      if(!dialog.open)return;
      if(r?.status===200 && r.sid===challenge.sid && r.ticket){
        result=r;dialog.close();return;
      }
      if(r?.status===428 || r?.status===403 || r?.status===401){
        status.textContent=t("Новый вход владельца не подтверждён.","A new owner sign-in is required.","请重新验证站长身份。");
        submit.disabled=false;
      }else{
        status.textContent=t("Не удалось подтвердить вход. Начните заново.","Confirmation failed. Start again.","验证失败，请重新开始。");
      }
    };
    dialog.showModal();
  });
}
