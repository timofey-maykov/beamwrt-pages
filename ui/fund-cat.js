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
export function walkOnView(section,signal){
  if(!window.IntersectionObserver||signal?.aborted)return;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!target.isConnected){observer.unobserve(target);continue;}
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
    for(const track of section.querySelectorAll(".cat-run")){
      track.getAnimations({subtree:true}).forEach(a=>a.cancel());
      observer.unobserve(track);
      if(track.isConnected&&!reduced.matches)observer.observe(track);
    }
  },{signal});
  signal?.addEventListener("abort",()=>{
    observer.disconnect();
    section.getAnimations({subtree:true}).forEach(a=>a.cancel());
  },{once:true});
}
