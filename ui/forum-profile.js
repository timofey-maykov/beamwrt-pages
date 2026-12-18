import {openInbox} from "./inbox.js";
import {translator} from "./translation.js";

const element = (name, text, cls) => {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

export function portrait(target, avatar, handle) {
  target.replaceChildren();
  if (!avatar) {
    target.textContent = handle[0].toUpperCase();
    return;
  }
  const photo = new Image(128,128);
  photo.alt = "";
  photo.src = "data:image/jpeg;base64," + avatar;
  target.append(photo);
}

async function thumbnail(file) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5*1024*1024)
    throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const size = Math.min(bitmap.width,bitmap.height);
  ctx.fillStyle = "#eef3fc";
  ctx.fillRect(0,0,128,128);
  ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,128,128);
  bitmap.close();
  for (const quality of [.86,.72,.58,.42]) {
    const data = canvas.toDataURL("image/jpeg",quality).split(",")[1];
    if (data.length <= 16384) return data;
  }
  throw Error();
}

function fields(t) {
  return [
    ["bio", t("О себе","About me","关于我"),320],
    ["city", t("Город","City","城市"),60],
    ["gear", t("Оборудование","Equipment","设备"),150],
    ["signature", t("Подпись под сообщениями","Forum signature","论坛签名"),120]
  ];
}

function dialog(t) {
  const d = element("dialog",null,"public-profile");
  const close = element("button","×","profile-close");
  close.setAttribute("aria-label",t("Закрыть","Close","关闭"));
  close.onclick = () => d.close();
  d.append(close);
  document.body.append(d);
  const leave = () => d.close();
  window.addEventListener("hashchange",leave);
  d.onclose = () => {
    window.removeEventListener("hashchange",leave);
    d.remove();
  };
  return d;
}

export function showAuthor(data,t) {
  const d = dialog(t);
  d.setAttribute("aria-label","@"+data.handle);
  const image = element("span",null,"account-initial");
  portrait(image,data.avatar,data.handle);
  d.append(image,element("h2","@"+data.handle));
  if(Number.isInteger(data.posts)){
    const details=[
      data.handle==="itnitro"?t("Автор проекта","Maintainer","项目作者"):data.moderator?t("Модератор","Moderator","版主"):t("Участник","Member","成员"),
      t("Сообщения","Posts","帖子")+" "+data.posts,
      t("Карма","Karma","声望")+" "+data.karma
    ];
    d.append(element("p",details.join(" · ")));
    if(data.joined)d.append(element("p",t("Регистрация","Joined","注册")+" "+new Date(data.joined*1000).toLocaleDateString(document.documentElement.lang,{timeZone:"UTC"})));
  }
  const account=document.querySelector("#account");
  if(account?.title?.startsWith("@") && account.title!=="@"+data.handle){
    const write=element("button",t("Написать сообщение","Send message","发私信"),"ib-entry");
    write.type="button";write.onclick=()=>{d.close();openInbox(t,data.handle)};d.append(write);
  }
  const values = {};
  for (const [key,label] of fields(t)) {
    if (!data[key]) continue;
    const paragraph = element("p",data[key]);
    if (key!=="city") {
      values[key] = data[key];
      paragraph.dataset.translationField = key;
    }
    d.append(element("strong",label),paragraph);
  }
  d.showModal();
  if (!Object.keys(values).length) return;
  d.dataset.translation = "";
  d.insertAdjacentHTML("beforeend",'<div class="translation-controls"><small data-translation-note hidden></small><button type="button" data-original-toggle hidden></button></div>');
  const controller = new AbortController();
  d.addEventListener("close",()=>controller.abort(),{once:true});
  const translation = translator({lang:document.documentElement.lang,t,signal:controller.signal,list:d});
  translation.apply(d,data.handle,"","",null,null,values);
  translation.observe([{node:d,id:data.handle,fields:values}]);
}

export function editAuthor(data,t,save) {
  const d = dialog(t);
  const title = t("Публичный профиль","Public profile","公开资料");
  d.setAttribute("aria-label",title);
  d.append(element("h2",title),element("p",t(
    "Все поля необязательны, фото и текст увидят все посетители, включая гостей. Данные из «Моих роутеров» сюда не попадают.",
    "All fields are optional. Photos and text are public, including to guests. Linked routers stay private.",
    "所有字段均为选填，照片和文字对访客公开。关联的路由器不会显示。")));
  const form = element("form");
  const row = element("div",null,"photo-actions");
  const image = element("span",null,"account-initial");
  const file = element("input");
  file.type="file";
  file.accept="image/jpeg,image/png,image/webp";
  const choose = element("button",t("Выбрать фото","Choose photo","选择照片"),"btn");
  const clear = element("button",t("Убрать","Remove","移除"),"btn");
  choose.type=clear.type="button";
  const status = element("p");
  status.setAttribute("role","status");
  let avatar=data.avatar || "";
  const draw = () => {
    portrait(image,avatar,data.handle);
    clear.hidden=!avatar;
  };
  draw();
  choose.onclick=()=>file.click();
  clear.onclick=()=>{avatar="";draw();status.textContent=""};
  row.append(image,choose,clear);
  form.append(row,element("small",t("JPG, PNG или WebP до 5 МБ, фото обрежется по центру","JPG, PNG or WebP up to 5 MB, cropped to the center","JPG、PNG 或 WebP，最多 5 MB，居中裁剪")),status);
  for (const [key,label,max] of fields(t)) {
    const wrap = element("label",label);
    const input = element(key==="bio"?"textarea":"input");
    input.maxLength=max;
    input.name=key;
    input.autocomplete="off";
    input.value=data[key] || "";
    if (key==="gear") input.placeholder=t("Например, Xiaomi BE7000…","For example, Xiaomi BE7000…","例如 Xiaomi BE7000…");
    wrap.append(input);
    form.append(wrap);
  }
  const submit = element("button",t("Сохранить","Save","保存"),"btn primary");
  form.append(submit);
  file.onchange=async()=>{
    if (!file.files.length) return;
    submit.disabled=choose.disabled=clear.disabled=true;
    status.textContent="";
    try {avatar=await thumbnail(file.files[0]);draw()}
    catch {status.textContent=t("Не удалось открыть фото, проверьте размер и формат","Check the image size and format","请检查图片格式和大小")}
    finally {file.value="";submit.disabled=choose.disabled=clear.disabled=false}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    submit.disabled=true;
    try {
      await save({...Object.fromEntries(new FormData(form)),avatar});
      d.close();
    } catch {
      status.textContent=t("Не удалось сохранить, попробуйте ещё раз","Could not save, try again","保存失败，请重试");
      status.scrollIntoView({block:"nearest"});
    } finally {submit.disabled=false}
  };
  d.append(form);
  d.showModal();
}
