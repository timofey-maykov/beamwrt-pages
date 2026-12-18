import {Terminal} from "@xterm/xterm";
import {FitAddon} from "@xterm/addon-fit";

export function createTerminal(t,overlay,head,close,hint,send){
  const term=new Terminal({
    linkHandler:{activate(){}},disableStdin:true,scrollback:3000,cursorBlink:true,allowProposedApi:false,
    fontFamily:'"SFMono-Regular", Menlo, Consolas, monospace',
    fontSize:matchMedia("(max-width:600px)").matches?13:15,lineHeight:1.15,
    theme:{background:"#0d1117",foreground:"#e6edf3",cursor:"#78d5ff",selectionBackground:"#325273"}
  });
  const fit=new FitAddon();
  term.loadAddon(fit);
  const surface=document.createElement("div");
  surface.className="brm-terminal";
  const keys=document.createElement("div");
  keys.className="brm-terminal-keys";
  const button=(parent,label,fn)=>{
    const b=document.createElement("button");
    b.type="button";b.className="btn";b.textContent=label;
    b.onmousedown=e=>e.preventDefault();
    b.onclick=fn;
    parent.append(b);
    return b;
  };
  let active=false,disposed=false,resize;
  const copy=button(head,t("Копировать","Copy","复制"),async()=>{
    const text=term.getSelection();
    if(!text){hint.textContent=t("Выделите текст в терминале","Select terminal text first","请先选择终端文字");return;}
    try{
      await navigator.clipboard.writeText(text);
      if(active)hint.textContent=t("Скопировано","Copied","已复制");
    }catch{if(active)hint.textContent=t("Используйте ⌘C или Ctrl+Shift+C","Use ⌘C or Ctrl+Shift+C","请使用 ⌘C 或 Ctrl+Shift+C");}
  });
  function insert(raw){
    if(!active||!raw)return;
    const text=raw.replace(/\r\n?/g,"\n");
    if(text.length>16384 || /[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(text)){
      hint.textContent=t("Слишком длинный текст или управляющие символы","Text too long or contains control characters","内容过长或包含控制字符");
      return;
    }
    if(/[\n\t]/.test(text)&&!confirm(t("Вставка может выполнить команды. Продолжить?","Paste may run commands. Continue?","粘贴可能执行命令。继续吗？")+"\n\n"+text))return;
    if(active){term.focus();term.paste(text);}
  }
  const paste=button(head,t("Вставить","Paste","粘贴"),async()=>{
    try{insert(await navigator.clipboard.readText());}
    catch{if(active){term.focus();hint.textContent=t("Нажмите ⌘V или Ctrl+V","Press ⌘V or Ctrl+V","请使用 ⌘V 或 Ctrl+V");}}
  });
  const full=button(head,"",()=>{
    const expanded=overlay.classList.toggle("brm-expanded");
    full.textContent=expanded?t("Свернуть","Restore","还原"):t("На весь экран","Full screen","全屏");
    full.setAttribute("aria-pressed",String(expanded));
    if(active)term.focus();
  });
  full.textContent=t("На весь экран","Full screen","全屏");
  head.append(close);
  overlay.append(surface,keys,hint);
  // Capture before xterm's native paste handler, including context menu paste.
  surface.addEventListener("paste",e=>{
    e.preventDefault();e.stopImmediatePropagation();insert(e.clipboardData?.getData("text/plain"));
  },true);
  surface.addEventListener("drop",e=>e.preventDefault(),true);
  term.open(surface);
  term.attachCustomKeyEventHandler(e=>{
    if(e.ctrlKey&&e.shiftKey&&["KeyC","KeyV"].includes(e.code)){
      e.preventDefault();
      if(e.type==="keydown"&&!e.repeat)(e.code==="KeyC"?copy:paste).click();
      return false;
    }
    if(e.metaKey&&["KeyC","KeyV"].includes(e.code))return false;
    if(e.key==="Tab"&&e.ctrlKey)return false;
    return true;
  });
  term.onData(data=>{if(active)send(data);});
  for(const [name,data] of [["Esc","\x1b"],["Tab","\t"],["Ctrl+C","\x03"],["Ctrl+D","\x04"],["Ctrl+R","\x12"],["←","D"],["↑","A"],["↓","B"],["→","C"]]){
    button(keys,name,()=>{
      if(!active)return;
      send(name.length===1?"\x1b"+(term.modes.applicationCursorKeysMode?"O":"[")+data:data);
      term.focus();
    });
  }
  const controls=[copy,paste,...keys.children];
  controls.forEach(b=>b.disabled=true);
  const fitNow=()=>{if(!disposed&&surface.clientWidth&&surface.clientHeight)fit.fit();};
  fitNow();
  const viewport=window.visualViewport;
  function adjustKeyboard(){
    if(!viewport||!matchMedia("(pointer: coarse)").matches)return;
    overlay.style.top=viewport.offsetTop+"px";
    overlay.style.height=viewport.height+"px";
    overlay.style.bottom="auto";
  }
  adjustKeyboard();
  viewport?.addEventListener("resize",adjustKeyboard);
  viewport?.addEventListener("scroll",adjustKeyboard);
  const observer=new ResizeObserver(fitNow);
  observer.observe(surface);
  term.onResize(({rows,cols})=>{if(active)resize?.(rows,cols);});
  const {rows,cols}=term;
  return {
    rows,cols,
    ready(change){
      resize=change;active=true;
      controls.forEach(b=>b.disabled=false);
      term.options.disableStdin=false;
      if(term.rows!==rows||term.cols!==cols)resize?.(term.rows,term.cols);
      term.focus();
    },
    output(bytes){if(!disposed)term.write(bytes);},
    stop(){
      active=false;resize=null;observer.disconnect();
      controls.forEach(b=>b.disabled=true);
      term.options.disableStdin=true;
    },
    dispose(){
      disposed=true;
      viewport?.removeEventListener("resize",adjustKeyboard);
      viewport?.removeEventListener("scroll",adjustKeyboard);
      observer.disconnect();term.dispose();
    }
  };
}
