
try{document.documentElement.dataset.still=String(localStorage.getItem('arrakis-still')==='true')}catch(e){}
// The login page has no LuCI menu module.
(function(){
 const root=document.documentElement;
 function paint(button){
  const paused=root.dataset.still==='true',lang=root.lang;
  const labels=lang.startsWith('ru')?['Остановить эффекты','Включить эффекты']:
   lang.startsWith('zh')?['暂停特效','启用特效']:['Pause effects','Enable effects'];
  button.title=labels[Number(paused)];
  button.setAttribute('aria-label',button.title);
 }
 function sync(){document.querySelector('.ar-beat')?.remove();document.querySelectorAll('button.ar-motion').forEach(paint)}
 window.arrakisMotion=function(){
  const button=document.createElement('button');
  button.type='button';button.className='ar-motion';
  paint(button);
  button.onclick=function(){
   root.dataset.still=String(root.dataset.still!=='true');
   try{localStorage.setItem('arrakis-still',root.dataset.still)}catch(e){}
   sync();
  };
  return button;
 };
 window.addEventListener('storage',function(e){
  if(e.key==='arrakis-still'){root.dataset.still=String(e.newValue==='true');sync()}
 });
 // Cross-document travel. Keep just a short-lived cue, never a URL or form value.
 const cue='arrakis-crossing',allowed=()=>root.dataset.still!=='true'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 function mark(kind){
  if(!allowed())return;
  try{sessionStorage.setItem(cue,Date.now()+' '+kind)}catch(e){}
 }
 try{
  const [time,kind]=(sessionStorage.getItem(cue)||'').split(' ');
  sessionStorage.removeItem(cue);
  if(allowed()&&Math.abs(Date.now()-Number(time))<9000&&['sun','wind','path'].includes(kind))root.dataset.crossing=kind;
 }catch(e){}
 document.addEventListener('click',function(e){
  if(!e.isTrusted||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  const a=e.target.closest?.('#ar-rail a,.ar-list a,.ar-nearby a,#tabmenu a,#ar-home a,.ar-foot a');
  if(!a||a.hasAttribute('download')||a.target&&a.target!=='_self'||a.origin!==location.origin)return;
  if(a.pathname===location.pathname&&!a.hash.startsWith('#admin/'))return;
  mark(a.closest('.ar-nearby,#tabmenu')?'path':'wind');
 },true);
 document.addEventListener('submit',e=>{
  if(e.target.matches('.ar-auth'))mark('sun');
 },true);
 // A short double beat travels out from a control. Never intercept LuCI actions.
 document.addEventListener('click',function(e){
  if(!e.isTrusted||root.dataset.still==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const target=e.target.closest?.('.cbi-tabmenu a,.tabs a,.cbi-page-actions button,.cbi-page-actions input,.modal .cbi-button,#view .cbi-button,.ar-auth .ar-primary,.ar-ranges button,.ar-bands button,.ar-row,.ar-fullbtn,.ar-scenes button,.ar-refresh,.ar-clear');
  if(!target||target.matches(':disabled,[aria-disabled=true]'))return;
  const rect=target.getBoundingClientRect();
  const pulse=document.createElement('div');
  pulse.className='ar-beat';
  pulse.setAttribute('aria-hidden','true');
  pulse.style.left=(e.detail?e.clientX:rect.left+rect.width/2)+'px';
  pulse.style.top=(e.detail?e.clientY:rect.top+rect.height/2)+'px';
  document.querySelector('.ar-beat')?.remove();
  const dialog=target.closest('dialog[open]');
  (dialog||document.body).append(pulse);
  setTimeout(()=>pulse.remove(),1100);
 },true);
 document.addEventListener('DOMContentLoaded',function(){
  const auth=document.querySelector('.ar-login');
  if(auth){
   const controls=document.createElement('div');controls.className='ar-options';
   controls.append(window.arrakisMotion());auth.append(controls);
  }
 });
})();
