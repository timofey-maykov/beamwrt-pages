import { format, webURL } from "./bb.js";
const defaults = {
  "ru": {
    "title": "Что такое beam-install",
    "body": "Для тех, кто ещё на стоке Xiaomi, сделал отдельный установщик под Windows, macOS и Linux\n\nОкно открывается в браузере на твоём компьютере, слева можно выбрать прошивку из релизов на GitHub или файл .ubi с компьютера, справа видны ход установки и журнал\n\nПока только для Xiaomi BE7000 (RC06) с заводской разметкой и стоком 1.1.41. Если Beam WRT уже стоит, обновиться можно через LuCI, установщик для этого не нужен"
  },
  "en": {
    "title": "What is beam-install?",
    "body": "I made a separate installer for Windows, macOS and Linux for anyone still running Xiaomi’s stock firmware.\n\nThe interface opens locally in your browser. On the left you can choose a GitHub release or a local .ubi file. Progress and logs appear on the right.\n\nFor now, the installer is only for the Xiaomi BE7000 (RC06) with the original partition layout and Xiaomi firmware 1.1.41. If you already run Beam WRT, you can update it through LuCI without the installer."
  },
  "zh": {
    "title": "beam-install 是什么？",
    "body": "如果你的路由器还在用小米原厂固件，我做了一个独立的安装程序，支持 Windows、macOS 和 Linux。\n\n界面在电脑的浏览器中本地打开。左侧可以选择 GitHub 上发布的固件或本地 .ubi 文件，右侧显示安装进度和日志。\n\n目前仅适用于保留原厂分区且运行小米原厂固件 1.1.41 的小米 BE7000（RC06）。如果已经装了 Beam WRT，直接通过 LuCI 更新即可，无需这个安装程序。"
  }
};
const warnings = ["Установщик меняет настройки доступа к роутеру, эти изменения могут остаться, даже если установка прервётся. Если будешь присылать скриншот или лог, сначала проверь, не попал ли туда пароль root", "The installer changes router access settings. Those changes can persist if installation stops early. Check screenshots and logs for the root password before sharing them.", "安装程序会更改路由器的访问设置，即使安装中断，这些更改也可能保留。分享截图或日志前，请确认其中没有 root 密码。"];
export const endpoint = "https://api.beamwrt.cc/site/installer-content";

export async function readDescription(signal, edit=false) {
  const r=await fetch(endpoint+(edit?"?edit":""), {
    cache:"no-store", credentials:edit?"include":"omit",
    signal:AbortSignal.any([signal,AbortSignal.timeout(10000)].filter(Boolean))
  });
  if(!r.ok) throw Error(r.status);
  const data=await r.json();
  return data.revision===0 ? {revision:0,visible:true,texts:structuredClone(defaults),images:[]} : data;
}

export function display(root,data,lang,t) {
  root.replaceChildren();
  root.classList.add("installer-description");
  const {title,body}=data.texts[lang] || data.texts.ru;
  const add=(tag,text)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    root.append(el);
    return el;
  };
  add("h3",title);
  const copy=add("div","");
  copy.className="bb-text ins-copy";
  copy.innerHTML=format(body,t("Спойлер","Spoiler","剧透"));
  // Keep plain URLs from earlier revisions clickable, including in formatted paragraphs.
  const walker=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode())if(!walker.currentNode.parentElement.closest("a,pre,code"))nodes.push(walker.currentNode);
  for(const node of nodes){
    const part=node.data,frag=document.createDocumentFragment();
    let last=0;
    for(const m of part.matchAll(/https?:\/\/[^\s<>"']+/gi)){
      const url=m[0].replace(/[.,;:!?)，。]+$/u,"");
      if(!webURL(url))continue;
      const a=document.createElement("a");
      a.href=url; a.textContent=url; a.target="_blank"; a.rel="noopener noreferrer";
      frag.append(part.slice(last,m.index),a);
      last=m.index+url.length;
    }
    if(last)node.replaceWith(frag,part.slice(last));
  }
  for(const [index,src] of data.images.entries()){
    const img=add("img","");
    img.alt=t("Скриншот","Screenshot","截图")+" "+(index+1);
    img.src=src;
    img.loading="lazy";
  }
  add("aside",t(...warnings));
}

export async function loadDescription(root,{lang,t,signal}) {
  try {
    const data=await readDescription(signal);
    if(!data.visible || !root.isConnected) return;
    display(root,data,lang,t);
    root.hidden=false;
  } catch {
    // Optional editorial content must not block the installation checklist.
  }
}
