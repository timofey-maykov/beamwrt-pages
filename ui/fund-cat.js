import {siteRoot} from "./site-path.js";
const food=`<span class="cat-food" aria-hidden="true" style="--bowl:url('${siteRoot}assets/murka-bowl.webp')"></span>`;
// Each joint inherits the current exposure. The root stays fixed at the hip.
const tail='<span class="tail-base"><span class="tail-mid"><span class="tail-tip"></span></span></span>';
export function catTrack(percent,label){
  const fed=percent===100;
  const walk=siteRoot+"assets/murka.webp";
  const rest=fed?walk:siteRoot+"assets/murka-reach.webp";
  return `<span class="cat-run${fed?" fed":""}" style="--position:${percent}%">
    <span class="cat-path">
      <span class="murka" aria-hidden="true">
        <span class="walking-frames" style="--sheet:url('${walk}')">${tail}</span>
        <span class="resting-frames" style="--sheet:url('${rest}')">${tail}</span>
      </span>
      <progress aria-label="${label}" value="${percent}" max="100"></progress>
    </span>${food}</span>`;
}

// Four columns per sheet. Step between exposures without sliding across cells.
function exposures(sequence){
  return sequence.map((frame,index)=>({
    offset:index/sequence.length, easing:"steps(1,end)",
    backgroundPosition:(frame%4)*100/3+"% "+Math.floor(frame/4)*100/3+"%"
  })).concat({offset:1,backgroundPosition:"0% 0%"});
}
function swish(layer,delay,duration,cycles,amplitude){
  const joints=layer.querySelectorAll(".tail-base,.tail-mid,.tail-tip");
  joints.forEach((joint,index)=>{
    const frames=Array.from({length:49},(_,i)=>{
      const phase=2*Math.PI*i/48;
      const wave=Math.sin(phase-index*.65)+.26*Math.sin(phase*2-index*.9);
      return {transform:"rotate("+(wave*amplitude*(1+index*.26))+"deg)"};
    });
    joint.animate(frames,{delay,duration,iterations:cycles});
  });
}
function play(track) {
  const cat=track.querySelector(".murka");
  const fed=track.classList.contains("fed");
  const rest=cat.querySelector(".resting-frames");
  const distance=track.querySelector(".cat-path").clientWidth*track.querySelector("progress").position+(fed?42:0);
  const strides=distance<4?0:Math.max(1,Math.round(distance/67));
  const duration=strides*790;
  if(strides){
    const walk=cat.querySelector(".walking-frames");
    swish(walk,0,1580,strides/2,5);
    cat.animate([{left:"0%",marginLeft:"0px"},{left:track.style.getPropertyValue("--position"),marginLeft:fed?"42px":"0px"}],duration);
    walk.animate([{opacity:1},{opacity:1}],duration);
    rest.animate([{opacity:0},{opacity:0}],duration);
    walk.animate(exposures([0,1,2,3,4,5,6,7,8,9,10,11]),{duration:790,iterations:strides});
  }
  swish(rest,duration,fed?3700:2600,Infinity,fed?7:11);
  if(fed){
    rest.animate(exposures([12,13,14]),{delay:duration,duration:560});
    rest.animate([{transform:"translateY(0)"},{transform:"translateY(1.2px)"},{transform:"translateY(0)"}],
      {delay:duration+560,duration:920,iterations:Infinity,easing:"ease-in-out"});
  }else{
    // A pause, a tentative reach, then a slow withdrawal. Never move the marker.
    rest.animate(exposures([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,14,13,12,10,8,7,6,5,4,3,2,1,0,0,0,0,0,0,0,0,0,0,0,0]),
      {delay:duration+550,duration:3600,iterations:Infinity});
  }
}
// iOS WebKit can repaint the clipped body and the three moving tail layers
// in different frames. Composite the entire pose before painting it.
function canvasCat(track) {
  const cat=track.querySelector(".murka"), fed=track.classList.contains("fed");
  const frame=document.createElement("canvas");
  frame.width=240;frame.height=160;
  // Reset the landing page wave canvas offsets, animation, mask and theme filter.
  frame.style.cssText="all:initial;display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  const ctx=frame.getContext("2d");
  if(!ctx)return;
  const layers=[...cat.children];
  const sheets=layers.map(layer=>{
    const image=new Image();
    image.src=siteRoot+"assets/"+(layer.classList.contains("resting-frames")&&!fed?"murka-reach.webp":"murka.webp");
    return image;
  });
  const reach=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,14,13,12,10,8,7,6,5,4,3,2,1,0];
  const distance=track.querySelector(".cat-path").clientWidth*track.querySelector("progress").position+(fed?42:0);
  const duration=distance<4?0:790*Math.max(1,Math.round(distance/67));
  let ready=false,visible=true,stopped=false,start=0,last=-Infinity,paused=0,raf;
  function paint(now){
    if(!visible||stopped||!track.isConnected)return;
    raf=requestAnimationFrame(paint);
    if(now-last<32)return;
    last=now;
    const elapsed=now-start,walk=elapsed<duration,t=walk?elapsed:elapsed-duration;
    const index=walk?Math.floor(t%790*12/790):fed?Math.min(14,12+Math.floor(t*3/560)):
      reach[Math.floor(Math.max(0,t-550)%3600/90)]||0;
    const image=sheets[walk?0:1];
    const x=(index%4)*240,y=Math.floor(index/4)*160;
    const draw=()=>ctx.drawImage(image,x,y,240,160,0,0,120,80);
    const phase=t*2*Math.PI/(walk?1580:fed?3700:2600);
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,120,80);
    ctx.save();
    ctx.beginPath();ctx.rect(29,0,91,44);ctx.rect(0,44,120,36);ctx.clip();draw();ctx.restore();
    ctx.save();
    for(const [i,px,py,left,width] of [[0,29,38,20,11],[1,21,38,13,9],[2,14,35,0,15]]){
      const wave=Math.sin(phase-i*.65)+.26*Math.sin(phase*2-i*.9);
      ctx.translate(px,py);ctx.rotate(wave*(walk?5:fed?7:11)*(1+i*.26)*Math.PI/180);ctx.translate(-px,-py);
      ctx.save();ctx.beginPath();ctx.rect(left,0,width,44);ctx.clip();draw();ctx.restore();
    }
    ctx.restore();
    frame.style.transform="translateY("+(walk?3:fed&&t>560 ? 0.6*(1-Math.cos((t-560)*Math.PI/460)):0)+"px)";
    cat.style.left=walk?(distance*elapsed/duration)+"px":"";
    cat.style.marginLeft=walk?"0px":"";
  }
  Promise.all(sheets.map(image=>image.decode())).then(()=>{
    if(stopped||!track.isConnected)return;
    ready=true;
    start=performance.now();paused=start;
    if(visible)paint(start);
    cat.style.filter="none";
    cat.append(frame);
    layers.forEach(s=>s.hidden=true);
  }).catch(()=>{}); // Keep the static pose if the resource is unavailable.
  return {
    show(value){
      if(visible===value)return;
      visible=value;
      if(!ready)return;
      if(!value){paused=performance.now();cancelAnimationFrame(raf);}
      else{start+=performance.now()-paused;raf=requestAnimationFrame(paint);}
    },
    stop(){
      stopped=true;cancelAnimationFrame(raf);frame.remove();
      layers.forEach(s=>s.hidden=false);
      cat.style.filter=cat.style.left=cat.style.marginLeft="";
    }
  };
}

export function walkOnView(section,signal){
  if(!window.IntersectionObserver||signal?.aborted)return;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const canvas=CSS.supports("-webkit-touch-callout","none");
  const players=new Map();
  const clear=()=>{for(const player of players.values())player.stop();players.clear();};
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!target.isConnected){observer.unobserve(target);players.get(target)?.stop();players.delete(target);continue;}
      if(canvas){
        if(isIntersecting&&!reduced.matches&&!players.has(target))players.set(target,canvasCat(target));
        players.get(target)?.show(isIntersecting);
        continue;
      }
      const cat=target.querySelector(".murka");
      const animations=cat.getAnimations({subtree:true});
      if(!isIntersecting){animations.forEach(a=>a.pause());continue;}
      if(reduced.matches)continue;
      if(!animations.length)play(target);
      else animations.forEach(a=>a.play());
    }
  });
  for(const track of section.querySelectorAll(".cat-run"))observer.observe(track);
  reduced.addEventListener("change",()=>{
    clear();
    for(const track of section.querySelectorAll(".cat-run")){
      track.getAnimations({subtree:true}).forEach(a=>a.cancel());
      observer.unobserve(track);
      if(track.isConnected&&!reduced.matches)observer.observe(track);
    }
  },{signal});
  signal?.addEventListener("abort",()=>{
    observer.disconnect();clear();
    section.getAnimations({subtree:true}).forEach(a=>a.cancel());
  },{once:true});
}
