
(function(){
 const root=document.documentElement,sys=matchMedia('(prefers-color-scheme:dark)');
 let mode='auto';
 try{mode=localStorage.getItem('volna-mode')||'auto'}catch(e){}
 function paint(){
  root.dataset.mode=mode;
  root.dataset.darkmode=String(mode==='oled'||mode==='dark'||(mode==='auto'&&sys.matches));
 }
 window.volnaMode=function(value){mode=value;paint();try{localStorage.setItem('volna-mode',value)}catch(e){}};
 paint();sys.addEventListener('change',paint);
})();
