import { attach } from "./editor.js";
import { readDescription, display, endpoint } from "./installer-content.js";

async function screenshot(file) {
  if(!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>10*1024*1024) throw Error();
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const g=canvas.getContext("2d");
    g.fillStyle="#fff";
    g.fillRect(0,0,canvas.width,canvas.height);
    g.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [0.93,0.82,0.68,0.5]){
      const src=canvas.toDataURL("image/jpeg",quality);
      if(src.startsWith("data:image/jpeg;base64,") && src.length<=800000)return src;
    }
    throw Error();
  } finally {bitmap.close();}
}

export async function editor(root,{t,lang,signal,icon}) {
  const data=await readDescription(signal,true);
  if(signal.aborted)return;
  let current=lang;
  const languages={ru:"Русский",en:"English",zh:"中文"};
  root.innerHTML=`<div class="ins-editor">
    <p class="ins-path">${t("Xiaomi BE7000 · Первая установка · Подготовка","Xiaomi BE7000 · First installation · Preparation","小米 BE7000 · 首次安装 · 准备")}</p>
    <div class="ins-columns"><div class="ins-fields"><h2>${t("Описание установщика","Installer description","安装程序介绍")}</h2><form class="fr-card" novalidate>
      <label class="fr-line"><input type="checkbox" data-visible> ${t("Показывать на сайте","Show on site","在网站上显示")}</label>
      <div class="fr-line" data-languages></div>
      <label>${t("Заголовок","Title","标题")}<input type="text" maxlength="120" data-title></label>
      <label>${t("Описание","Description","介绍")}<textarea name="body" rows="9" maxlength="3000"></textarea></label>
      <h3>${t("Скриншоты","Screenshots","截图")}</h3>
      <p>${t("До трёх изображений для всех языков, по 10 МБ каждое. Скрой пароли и ключи перед загрузкой","Up to three images shared across languages, 10 MB each. Hide passwords and keys before uploading.","所有语言共用最多三张图片，每张不超过 10 MB。上传前请遮盖密码和密钥。")}</p>
      <div data-images></div>
      <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="${t("Добавить скриншот","Add screenshot","添加截图")}">
    </form></div>
    <div class="ins-preview"><h3>${t("Предпросмотр","Preview","预览")}</h3>
    <p data-hidden>${t("После публикации блок будет скрыт на всех языках","Publishing will hide this section in all languages","发布后所有语言的此版块都将隐藏")}</p>
    <section class="fr-card" data-preview></section></div></div>
    <div class="fr-line ins-save"><button type="button" class="btn" data-jump>${t("Просмотр","Preview","预览")}</button><button type="button" class="btn primary" data-save></button><span role="status"></span></div>
  </div>`;
  const $=s=>root.querySelector(s);
  const title=$("[data-title]"),body=$("textarea"),visible=$("[data-visible]"),file=$("[type=file]"),save=$("[data-save]"),status=$('[role="status"]');
  visible.checked=data.visible;
  const jump=$("[data-jump]");
  const watch=new IntersectionObserver(([entry])=>{
    jump.textContent=entry.isIntersecting?t("К тексту","Edit","编辑"):t("Просмотр","Preview","预览");
    jump.onclick=()=>$(entry.isIntersecting?".ins-fields":".ins-preview").scrollIntoView({block:"start"});
  },{rootMargin:"0px 0px -28% 0px"});
  watch.observe($(".ins-preview"));
  signal.addEventListener("abort",()=>watch.disconnect(),{once:true});
  const rich=attach($("form"),{t,icon,onBodyChange:changed});
  const edit=$(".bb-write");
  const label=(...labels)=>labels[["ru","en","zh"].indexOf(current)];
  function button(parent,label,click){
    const b=document.createElement("button");
    b.type="button"; b.className="btn"; b.textContent=label; b.onclick=click;
    parent.append(b);
    return b;
  }
  function preview(){
    data.visible=visible.checked;
    data.texts[current]={title:title.value,body:body.value};
    $("[data-hidden]").hidden=data.visible;
    save.textContent=data.visible?t("Опубликовать","Publish","发布"):t("Сохранить и скрыть","Save and hide","保存并隐藏");
    display($("[data-preview]"),data,current,label);
    $("[data-preview]").lang=current;
  }
  function select(key){
    current=key;
    title.value=data.texts[key].title;
    rich.load(data.texts[key].body);
    title.lang=edit.lang=body.lang=key;
    for(const b of $("[data-languages]").children){
      b.setAttribute("aria-pressed",String(b.lang===key));
      b.classList.toggle("primary",b.lang===key);
    }
    preview();
  }
  for(const [code,name] of Object.entries(languages))button($("[data-languages]"),name,()=>select(code)).lang=code;
  function changed(){
    status.textContent=t("Есть неопубликованные изменения","Unpublished changes","有未发布的修改");
    preview();
  }
  for(const field of [title,visible])field.oninput=changed;
  function gallery(){
    const list=$("[data-images]");
    list.replaceChildren();
    data.images.forEach((src,i)=>{
      const row=document.createElement("div");
      row.className="fr-line";
      const img=new Image(); img.src=src;img.alt=String(i+1);row.append(img);
      button(row,t("Удалить","Remove","删除"),()=>{data.images.splice(i,1);gallery();changed();});
      for(const step of [-1,1]){
        const j=i+step;
        if(j<0||j>=data.images.length)continue;
        button(row,step<0?t("Выше","Move up","上移"):t("Ниже","Move down","下移"),()=>{
          [data.images[i],data.images[j]]=[data.images[j],data.images[i]];
          gallery();changed();
        });
      }
      list.append(row);
    });
    file.disabled=data.images.length>=3;
  }
  file.onchange=async()=>{
    if(!file.files.length)return;
    file.disabled=save.disabled=true;
    try {
      data.images.push(await screenshot(file.files[0]));
      changed();
    } catch {
      status.textContent=t("Не удалось добавить изображение, проверь формат и размер","Check image format and size","请检查图片格式和大小");
    } finally {file.value="";save.disabled=false;gallery();}
  };
  save.onclick=async()=>{
    if(rich.editingLink()){
      status.textContent=t("Вставь ссылку или закрой поле","Insert or dismiss the link","请插入或关闭链接");
      $(".bb-link [type=url]").focus();
      return;
    }
    for(const [code,copy] of Object.entries(data.texts)){
      if(!copy.title.trim() || !copy.body.trim() || copy.body.length>3000){
        select(code);
        if(!copy.title.trim())title.focus();else rich.focus();
        if(copy.body.length>3000){
          status.textContent=t("Сократи описание до 3000 символов","Shorten the description to 3000 characters","介绍不能超过 3000 个字符");
          return;
        }
        status.textContent=t("Заполни заголовок и описание","Enter a title and description","请填写标题和介绍");
        return;
      }
    }
    const controls=root.querySelectorAll(".ins-editor button,.ins-editor input,.ins-editor textarea");
    edit.contentEditable="false";
    controls.forEach(el=>el.disabled=true);
    status.textContent=t("Сохраняю…","Saving…","保存中…");
    try {
      const r=await fetch(endpoint+"?edit",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
      if(r.status===409){
        status.textContent=t("В другой вкладке уже есть изменения. Скопируй свой текст и обнови страницу","Another tab saved changes. Copy your text and refresh.","其他窗口已保存修改，请复制你的文字后刷新。");
        return;
      }
      if(!r.ok)throw Error();
      data.revision=(await r.json()).revision;
      status.textContent=data.visible?t("Опубликовано","Published","已发布"):t("Блок скрыт","Section hidden","已隐藏");
    } catch {
      status.textContent=t("Сохранение не подтверждено, проверь подключение и права доступа","Save not confirmed. Check connection and permissions.","未确认保存，请检查连接和权限。");
    } finally {edit.contentEditable="true";controls.forEach(el=>el.disabled=false);gallery();}
  };
  select(current);gallery();
}
