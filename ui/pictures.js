// Public pictures use existing forum URLs. Private pictures are opened one blob at a time.
export function pictures(items, index, t, signal, release) {
  const box = document.createElement("dialog");
  box.className = "beam-gallery";
  box.setAttribute("aria-label", t("Просмотр вложений","Attachment viewer","附件查看器"));
  box.innerHTML = `<header><div><strong></strong><small aria-live="polite"></small></div></header>
    <div class="pg-stage"><img draggable="false" alt=""><span role="status"></span></div>
    <div class="pg-strip"></div><footer></footer>`;
  const find = s => box.querySelector(s);
  const stage = find(".pg-stage"), strip = find(".pg-strip"), bar = find("footer");
  const image = find("img"), status = find("[role=status]");
  const many = items.length > 1;
  const pointers = new Map();
  let zoom = 1, x = 0, y = 0, start, moved, lastTap = 0;
  function control(parent, text, title, click, tag = "button") {
    const node = document.createElement(tag);
    node.title = title;
    node.setAttribute("aria-label", title);
    node.textContent = text;
    if (click) node.onclick = click;
    parent.append(node);
    return node;
  }
  const link = control(find("header"), release ? "↓" : "↗", release ?
    t("Скачать","Download","下载") : t("Открыть оригинал","Open original","打开原图"), null, "a");
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const close = control(find("header"),"×",t("Закрыть","Close","关闭"),()=>box.close());
  const prev = control(bar,"‹",t("Предыдущее","Previous","上一张"),()=>show(index-1));
  const minus = control(bar,"−",t("Уменьшить","Zoom out","缩小"),()=>scale(zoom/1.5));
  const reset = control(bar,"",t("Вписать в окно","Fit to window","适应窗口"),()=>scale(1));
  const plus = control(bar,"+",t("Увеличить","Zoom in","放大"),()=>scale(zoom*1.5));
  const next = control(bar,"›",t("Следующее","Next","下一张"),()=>show(index+1));
  prev.hidden = next.hidden = strip.hidden = !many;
  if (many) items.forEach(({url,name},i)=>{
    const button = control(strip,"",name,()=>show(i));
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.src = url;
    button.append(thumb);
  });
  const limit = (v,bound)=>Math.max(-bound, Math.min(v,bound));
  function paint() {
    x = limit(x,Math.max(0,(image.offsetWidth*zoom-stage.clientWidth)/2));
    y = limit(y,Math.max(0,(image.offsetHeight*zoom-stage.clientHeight)/2));
    image.style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
    image.style.cursor = zoom > 1 ? "grab" : "zoom-in";
    reset.textContent = Math.round(zoom*100)+"%";
    minus.disabled = zoom<=1;
    plus.disabled = zoom>=10;
  }
  function scale(value,clientX,clientY) {
    const rect = stage.getBoundingClientRect();
    const z = Math.min(10, Math.max(1,value));
    const px = clientX==null ? 0 : clientX-rect.left-rect.width/2;
    const py = clientY==null ? 0 : clientY-rect.top-rect.height/2;
    x = px-(px-x)*z/zoom;
    y = py-(py-y)*z/zoom;
    zoom = z;
    paint();
  }
  function show(i) {
    index = (i+items.length)%items.length;
    const {name,url,size} = items[index];
    pointers.clear();
    lastTap = 0;
    scale(1);
    find("strong").textContent = name;
    find("strong").title = name;
    find("small").textContent = [many && (index+1)+" / "+items.length,size].filter(Boolean).join(" · ");
    link.href = url;
    if (release) link.download = name;
    status.textContent = t("Загрузка…","Loading…","加载中…");
    image.style.visibility = "hidden";
    image.alt = name;
    image.src = url;
    if (many) {
      Array.from(strip.children).forEach((b,j)=>b.setAttribute("aria-current",String(j===index)));
      strip.children[index].scrollIntoView({inline:"center",block:"nearest"});
    }
  }
  image.onload = ()=>{status.textContent="";image.style.visibility="";paint();};
  image.onerror = ()=>{status.textContent=t("Не удалось загрузить изображение","Image unavailable","无法加载图片");};
  box.onkeydown = e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    switch(e.key){
      case "ArrowLeft": if(many)show(index-1);break;
      case "ArrowRight": if(many)show(index+1);break;
      case "+":case "=":scale(zoom*1.5);break;
      case "-":scale(zoom/1.5);break;
      case "0":scale(1);break;
      default:return;
    }
    e.preventDefault();
  };
  stage.onwheel = e=>{
    e.preventDefault();
    scale(zoom*Math.exp(-e.deltaY*0.0025),e.clientX,e.clientY);
  };
  const distance = (a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  stage.onpointerdown = e=>{
    if(e.button!==0 || pointers.size>=2)return;
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
    if(pointers.size===1){start=e;moved=false;}
    else moved=true;
  };
  stage.onpointermove = e=>{
    const old=pointers.get(e.pointerId);
    if(!old)return;
    pointers.set(e.pointerId,e);
    if(pointers.size===2){
      const other=Array.from(pointers.values()).find(p=>p!==e);
      scale(zoom*distance(e,other)/Math.max(1,distance(old,other)),
        (e.clientX+other.clientX)/2,(e.clientY+other.clientY)/2);
    }else{
      if(distance(e,start)>6)moved=true;
      if(zoom>1){x+=e.clientX-old.clientX;y+=e.clientY-old.clientY;paint();}
    }
  };
  stage.onpointercancel = ()=>pointers.clear();
  stage.onpointerup = e=>{
    if(!pointers.delete(e.pointerId))return;
    if(pointers.size){start=pointers.values().next().value;return;}
    const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;
    if(many && zoom===1 && Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.4){
      show(index+(dx<0?1:-1));
    }else if(!moved && distance(start,e)<7){
      if(start.target===stage){box.close();return;}
      if(e.pointerType==="mouse" || e.timeStamp-lastTap<320 && lastTap){
        scale(zoom>1?1:2.5,e.clientX,e.clientY);
        lastTap=0;
      }else lastTap=e.timeStamp;
    }
  };
  const dismiss=()=>box.close();
  const observer=new ResizeObserver(paint);
  signal.addEventListener("abort",dismiss,{once:true});
  box.onclose=()=>{
    signal.removeEventListener("abort",dismiss);
    observer.disconnect();
    box.remove();
    release?.();
  };
  document.body.append(box);
  box.showModal();
  close.focus();
  observer.observe(stage);
  show(index);
}
