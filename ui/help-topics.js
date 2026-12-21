import {forumRead,voterId} from './forum-read.js';
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const titles=signal=>forumRead({action:'list',id:voterId(),kind:'talk',helpIndex:true},signal).then(r=>r.rows.filter(x=>!x.hidden&&Number.isSafeInteger(x.id)));
const normalize=s=>s.toLowerCase().replace(/wi[‑-]?fi|вай[ -]?фай/g,'wifi').replace(/ё/g,'е');
export function score(text,query){
 const value=normalize(text),words=normalize(query).match(/[\p{L}\d]{2,}/gu)||[];
 if(!query)return 1;
 return words.filter(x=>!['не','на','после','как','the','and','for'].includes(x)).reduce((n,x)=>n+(value.includes(x)?4:x.length>5&&value.includes(x.slice(0,-2))?1:0),0)
}
export function related(rows,q,t,limit=3){
 return rows.map(x=>[x,score(x.title,q)]).filter(([,n])=>n).sort((a,b)=>b[1]-a[1]||!!b[0].solution-!!a[0].solution).slice(0,limit).map(([x])=>
  '<a class="hc-row" href="#community/talk/'+x.id+(x.solution?'/0/'+Number(x.solution):'')+'"><span>'+esc(x.title)+'<small>'+(x.solution?'✓ '+t('Решено','Solved','已解决')+' · ':'')+t('Ответов','Replies','回复')+' '+Number(x.comments)+'</small></span>›</a>').join('')
}
export async function duplicates(form,t,signal){
 const label=form.elements.title,box=document.createElement('div');
 box.setAttribute('aria-live','polite');label.parentNode.after(box);
 try{
  const rows=await titles(signal);
  const draw=()=>{
   const links=label.value.trim().length>=4?related(rows,label.value,t):'';
   box.innerHTML=links?'<strong>'+t('Похожие обсуждения','Similar discussions','类似讨论')+'</strong>'+links:'';
   for(const a of box.querySelectorAll('a')){a.target='_blank';a.rel='noopener'}
  };
  label.addEventListener('input',draw);draw();
 }catch{/* Do not block new topics during a search outage. */}
}
