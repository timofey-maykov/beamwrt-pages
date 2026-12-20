const local=(ru,en,zh)=>({ru,zh}[document.documentElement.lang.split("-")[0]]||en);
function el(tag,text,cls){
  const n=document.createElement(tag);
  if(text)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
async function api(action,scope,code){
  const r=await fetch("https://api.beamwrt.cc/site/otp",{
    method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,scope,code}),signal:AbortSignal.timeout(15000)
  });
  if(!r.ok)throw Error(String(r.status));
  return r.json();
}
function promptCode(t,title,run,setup){
  const box=el("dialog",null,"brm-pair otp-dialog");
  box.setAttribute("aria-label",title);
  const form=el("form"),content=el("div"),error=el("p"),actions=el("div",null,"brm-actions");
  error.setAttribute("role","alert");
  const label=el("label",setup?t("Код из приложения","Authenticator code","验证器代码"):
    t("Код из приложения или резервный код","Authenticator or backup code","验证器代码或备用码"));
  const input=el("input");
  input.setAttribute("aria-label",label.textContent);
  input.autocomplete="one-time-code";
  input.name="otp";
  input.spellcheck=false;
  input.autocapitalize="off";
  input.required=true;
  input.maxLength=24;
  input.inputMode="numeric";
  input.pattern=setup?"[0-9]{6}":"[0-9]{6}|[a-fA-F0-9]{24}";
  input.placeholder="000000";
  label.append(input);
  if(!setup){
    const backup=el("button",t("Ввести резервный код","Use a backup code","使用备用码"),"btn");
    backup.type="button";
    backup.onclick=()=>{input.inputMode="text";input.placeholder="";input.focus();backup.remove();};

    actions.append(backup);
  }
  const submit=el("button",t("Подтвердить","Confirm","确认"),"btn brm-primary");
  const cancel=el("button",t("Отмена","Cancel","取消"),"btn");
  cancel.type="button";
  actions.prepend(submit);actions.append(cancel);
  form.append(content,label,error,actions);
  box.append(el("h3",title),form);
  document.body.append(box);
  return new Promise(resolve=>{
    let result=null;
    box.onclose=()=>{box.remove();resolve(result);};
    cancel.onclick=()=>box.close();
    let saving=false;
    box.oncancel=e=>{if(saving)e.preventDefault();};
    function report(e){
      error.textContent=({
        428:t("Войдите в профиль заново и начните настройку в течение пяти минут.","Sign in again and set up within five minutes.","请重新登录并在五分钟内完成设置。"),
        410:t("Время истекло, начните заново","Expired. Start again.","已过期，请重试。"),
        429:t("Слишком много попыток, подождите минуту","Too many attempts. Wait a minute.","尝试次数过多，请稍后重试。"),
        403:t("Код неверный или уже использован, попробуйте следующий","Invalid or used code. Try the next one.","代码无效或已使用，请尝试下一个。")
      })[e.message]||t("Не удалось выполнить запрос, проверьте состояние настройки","Request failed. Check your settings.","请求失败，请检查设置。");
    }
    if(setup){
      label.hidden=submit.hidden=true;
      setup(content).then(()=>{label.hidden=submit.hidden=false;input.focus();}).catch(report);
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      if(saving||submit.hidden)return;
      saving=submit.disabled=cancel.disabled=true;
      error.textContent="";
      try{
        result=await run(input.value.trim().toLowerCase());
        if(result.recovery){
          const codes=el("pre",result.recovery.join("\n"));
          const done=el("button",t("Коды сохранены","I saved the codes","已保存备用码"),"btn");
          done.type="button";done.onclick=()=>box.close();
          box.replaceChildren(el("h3",t("Сохраните резервные коды","Save backup codes","保存备用码")),
            el("p",t("Каждый код действует один раз и только для этой настройки. Сохраните их отдельно от телефона, повторно они не появятся.",
            "Each code works once for this setting only. Store them separately from your phone. They will not be shown again.",
            "每个备用码仅可用于此设置一次。请与手机分开保管，之后无法再查看。")),codes,done);
          done.focus();return;
        }
        box.close();
      }catch(e){report(e);input.value="";input.focus();}
      finally{saving=submit.disabled=cancel.disabled=false;}
    };
    box.showModal();
    if(!setup)input.focus();
  });
}
export async function loginOtp(){
  const data=await promptCode(local,local("Вход в Beam WRT","Sign in to Beam WRT","登录 Beam WRT"),code=>api("login","",code));
  if(!data)throw Error("cancelled");
  return data;
}
async function setup(t,scope,content){
  const {default:qr}=await import("qrcode-generator");
  const {seed,handle}=await api("begin",scope);
  const account=scope?handle+" · router "+scope:handle;
  const uri="otpauth://totp/beamwrt.cc:"+encodeURIComponent(account)+"?secret="+encodeURIComponent(seed)+
    "&issuer=beamwrt.cc&algorithm=SHA1&digits=6&period=30";
  if(/Macintosh|Mac OS X|iPhone|iPad|iPod/.test(navigator.userAgent)){
    const apple=el("button",t("Добавить в «Пароли» Apple","Add to Apple Passwords","添加到 Apple 密码"),"btn otp-apple");
    apple.type="button";
    // Keep the enrollment URI out of link previews, copying and link analytics.
    apple.onclick=()=>location.assign("apple-"+uri);
    content.append(apple,el("p",scope?t(
      "Выбери отдельную запись для этого роутера в «Паролях», чтобы сохранить код входа на сайт. Для SSH и LuCI используется одна запись.",
      "Choose a separate entry for this router to keep your website code. SSH and LuCI use the same generator.",
      "请为此路由器选择单独的条目，以保留网站登录验证码。SSH 和 LuCI 共用此生成器。"):t(
      "Выбери запись для beamwrt.cc в «Паролях» и введи шестизначный код ниже.",
      "Choose the beamwrt.cc entry in Passwords and enter its six-digit code below.",
      "在“密码”中选择 beamwrt.cc 条目，然后在下方输入六位验证码。")));
  }
  const q=qr(0,"M");
  q.addData(uri);
  q.make();
  const canvas=el("canvas"),size=q.getModuleCount();
  canvas.width=canvas.height=(size+8)*5;
  const c=canvas.getContext("2d");
  c.fillStyle="white";c.fillRect(0,0,canvas.width,canvas.height);c.fillStyle="black";
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(q.isDark(y,x))c.fillRect((x+4)*5,(y+4)*5,5,5);
  // Safari can offer verification code setup from the context menu of a raster QR.
  const image=el("img");
  image.alt=t("QR-код для настройки","Setup QR code","设置二维码");
  image.src=canvas.toDataURL("image/png");
  const manual=el("details");
  manual.append(el("summary",t("Ввести ключ вручную","Enter key manually","手动输入密钥")),el("code",seed));
  content.append(el("strong",account),el("p",t("Отсканируйте QR-код в приложении-аутентификаторе. Не передавайте этот ключ другим.",
    "Scan in your authenticator app. Keep the key private.","请用验证器扫码，不要分享密钥。")),image,manual);
}
export async function configureOtp(t,scope,enabled){
  const title=scope?t("Код для SSH и LuCI","SSH and LuCI code","SSH 和 LuCI 验证码"):t("Код для входа на сайт","Website sign-in code","网站登录验证码");
  return promptCode(t,(enabled?t("Отключить · ","Disable · ","关闭 · "):"")+title,
    code=>api(enabled?"disable":"enable",scope,code),enabled?null:content=>setup(t,scope,content));
}
export function siteOtp(parent,t){
  const card=el("section",null,"beam-keys");
  const title=el("strong",t("Двухэтапный вход","Two-step sign-in","两步登录"));
  const note=el("small",t("При новом входе на сайт потребуется код из приложения. Для каждого роутера код настраивается отдельно в разделе «Мои роутеры».",
    "New sign-ins require an authenticator code when enabled. Set up each router separately in My routers.",
    "开启后每次登录网站均需验证器代码。请在我的路由器中单独设置每台设备。"));
  const btn=el("button",null,"btn"),status=el("small");
  btn.type="button";
  card.append(title,note,status,btn);parent.append(card);
  async function update(){
    btn.disabled=true;
    try{
      const {enabled,remaining}=await api("status","");
      status.textContent=enabled?t("Осталось резервных кодов · ","Backup codes left · ","剩余备用码 · ")+remaining:"";
      btn.textContent=enabled?t("Отключить коды входа","Disable sign-in codes","关闭登录验证码"):t("Настроить коды входа","Set up sign-in codes","设置登录验证码");
      btn.onclick=async()=>{await configureOtp(t,"",enabled);update();};
    }catch{
      btn.textContent=t("Повторить проверку","Retry","重试");btn.onclick=update;
    }finally{btn.disabled=false;}
  }
  update();
}
export function connectionOtp(t,verify){
  return promptCode(t,t("Код для роутера","Router code","路由器验证码"),async code=>{
    const r=await verify(code);
    if(r.error==="otp-required")throw Error("403");
    if(r.status===429)throw Error("429");
    return r;
  });
}
