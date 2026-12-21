const api='https://api.beamwrt.cc/site/guides';
export async function editGuides(root,{device,t,lang,signal,args}){
 const say=(...strings)=>t(...strings);
 root.innerHTML=`<section class="ins-editor guide-editor"><div class="fr-line">
 <strong></strong><select name="lang" aria-label="Language"><option value="ru">Русский</option><option value="en">English</option><option value="zh">中文</option></select>
 <select name="version" aria-label="Version"></select>
 </div><div class="ins-columns"><div class="ins-fields"><form class="fr-form">
 <label>${say('Инструкция','Guide','文档')}<select name="guide"></select></label>
 <label>${say('Адрес страницы','Page slug','页面路径')}<input type="text" name="slug" placeholder="wifi-setup" maxlength="71" required pattern="[a-z0-9][a-z0-9_\\-]*"></label>
 <label>${say('Заголовок','Title','标题')}<input type="text" name="title" maxlength="140" required></label>
 <label>${say('Текст · Markdown или HTML','Body · Markdown or HTML','正文 · Markdown 或 HTML')}<textarea name="body" rows="16" maxlength="150000" required></textarea></label>
 <div class="fr-line"><button type="button" class="btn" data-preview>${say('Предпросмотр','Preview','预览')}</button>
 <button type="submit" class="btn primary">${say('Опубликовать','Publish','发布')}</button>
 <button type="button" class="btn" data-remove>${say('Удалить','Delete','删除')}</button>
 <button type="button" class="btn" data-restore>${say('Вернуть исходную','Reset to original','恢复原文')}</button></div>
 </form><p role="status"></p></div><div class="ins-fields"><h2></h2><div class="rd-body" style="overflow-wrap:anywhere;overflow:auto;max-height:75vh"></div></div></div></section>`;
 const el=s=>root.querySelector(s),field=n=>el('[name="'+n+'"]');
 const locale=field('lang'),version=field('version'),guide=field('guide'),slug=field('slug'),title=field('title'),body=field('body');
 const note=el('[role=status]'),preview=el('.rd-body');
 const model=device.id;
 el('strong').textContent=device.name;
 locale.value=lang;
 let data,current,dirty=false;
 const opt=(text,v)=>new Option(text,v);
 function busy(on){for(const e of root.querySelectorAll('button,select,input,textarea'))e.disabled=on;slug.readOnly=!!current;}
 async function request(obj){
  const query={model,lang:locale.value,version:version.value};
  const r=await fetch(api+(obj?'':'?'+new URLSearchParams(query)),{credentials:'include',cache:'no-store',signal,...(obj?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...query,...obj})}:{})});
  if(!r.ok)throw Error(r.status);
  return r.json();
 }
 function pick(){
  current=data.articles.find(a=>a.slug===guide.value);
  slug.value=guide.value;slug.readOnly=!!current;
  title.value=current?.title||'';body.value=current?.body||'';
  el('[data-remove]').hidden=!current||current.status==='removed';
  el('[data-restore]').hidden=!current?.base||current.status==='original';
  el('h2').textContent='';preview.replaceChildren();dirty=false;
  note.textContent=current?.language&&current.language!==locale.value?say('Показан исходный язык, публикация создаст перевод','Saving creates a translation','发布将创建翻译'):'';
 }
 async function load(key=''){
  data=await request();
  version.replaceChildren(...data.versions.map(v=>opt(v,v)));version.value=data.version;
  guide.replaceChildren(opt(say('＋ Новая инструкция','＋ New guide','＋ 新建文档'),''),...data.articles.map(a=>opt((a.status==='removed'?'× ':'')+a.title,a.slug)));
  guide.value=data.articles.some(a=>a.slug===key)?key:'';pick();
  for(const e of [guide,locale,version])e.dataset.previous=e.value;
 }
 async function execute(fn){
  busy(true);
  try{await fn()}catch(e){
   note.textContent=e.message==='409'?say('Версия изменилась. Скопируйте текст и обновите страницу.','Revision changed. Copy your text and reload.','版本已更改，请复制正文后刷新。'):say('Ошибка. Проверьте адрес, текст и права доступа.','Check the slug, content and permissions.','请检查路径、正文和权限。');
   if(!data)throw e;
   for(const e of [guide,locale,version])e.value=e.dataset.previous;
  }finally{busy(false)}
 }
 function submit(action){
  if(['save','preview'].includes(action)&&!el('form').reportValidity())return;
  if(['restore','remove'].includes(action)&&!confirm(say('Подтвердите изменение на сайте','Confirm change on the live site','确认更改网站')+' · '+guide.selectedOptions[0].text+' · '+version.value+' · '+locale.value))return;
  return execute(async()=>{
   const key=slug.value;
   const r=await request({slug:key,title:title.value,body:body.value,action,revision:current?.revision||0,create:!current});
   if(action==='preview'){el('h2').textContent=title.value;preview.innerHTML=r.html;return}
   await load(key);
   note.textContent=say('Изменения опубликованы','Changes published','更改已发布');
  });
 }
 for(const e of [guide,locale,version])e.onchange=()=>{
  if(dirty&&!confirm(say('Отменить несохранённые изменения?','Discard changes?','放弃更改？'))){e.value=e.dataset.previous;return}
  if(e===guide){pick();e.dataset.previous=e.value;}else execute(()=>load(guide.value));
 };
 for(const e of [slug,title,body])e.oninput=()=>{dirty=true};
 el('form').onsubmit=e=>{e.preventDefault();submit('save')};
 for(const a of ['preview','remove','restore'])el('[data-'+a+']').onclick=()=>submit(a);
 await execute(()=>load(args?.[2]||""));
}
