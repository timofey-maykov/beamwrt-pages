// Each leg swings from its own hip. Opposite paws land half a stride apart.
const paw=(x,y,delay,fur,sock)=>`
  <g transform="translate(${x} ${y})">
    <g class="stride" style="--phase:${delay}s">
      <path d="M0 0 Q-1 6 0 10 L1 15" stroke="${fur}" stroke-width="6" stroke-linecap="round"/>
      <path d="M-2 13 Q4 12 6 16 Q7 18 4 18 H-1 Q-3 18-2 13" fill="${sock}"/>
    </g>
  </g>`;
const murka=`<svg class="murka" aria-hidden="true" viewBox="0 0 88 60" fill="none" stroke="none">
  <ellipse cx="47" cy="58" rx="25" ry="1.6" fill="#203242" opacity=".19"/>
  ${paw(34,40,-.26,'#56424b','#cb8057')}${paw(57,40,-.39,'#493841','#655462')}
  <g class="cat-body">
    <g class="cat-tail" stroke-linecap="round">
      <path d="M29 35C10 39 20 11 10 12 Q4 12 6 19" stroke="#322739" stroke-width="9"/>
      <path d="M29 35C10 39 20 11 10 12 Q4 12 6 19" stroke="#ed894b" stroke-width="7" stroke-dasharray="7 10"/>
      <path d="M8 13Q4 14 6 19" stroke="#ffdfa1" stroke-width="7"/>
    </g>
    <path d="M25 42C19 32 27 23 41 24Q54 26 61 21L69 36C66 49 52 48 42 45Q28 48 25 42" fill="#382d3e" stroke="#eda361" stroke-width="1.2"/>
    <path d="M25 38Q22 28 36 25Q45 25 41 31T33 35Q31 42 25 38M48 26L55 24Q56 33 50 34Z" fill="#ee8945"/>
    <path d="M40 41Q56 44 58 31L67 34Q64 50 46 45Z" fill="#ffd296"/>
    <path d="M56 31Q61 36 69 34" stroke="#31d4ce" stroke-width="3.6" stroke-linecap="round"/>
    <circle cx="66" cy="38" r="2.3" fill="#ffd568"/>
    <g class="cat-head">
      <path d="M54 20L53 6Q54 4 65 12Q70 10 74 12L82 5Q84 4 82 20C87 34 66 39 57 31Q52 27 54 20" fill="#3a3041" stroke="#f29c59" stroke-width="1.4"/>
      <path d="M56 10L62 14L57 18Z M80 10L76 14L80 17Z" fill="#ff9e98"/>
      <path d="M54 21Q56 17 66 12L64 18L68 23L63 29L56 27ZM75 13L82 19L82 25L77 24L73 18Z" fill="#f59a54"/>
      <path d="M64 29Q67 24 72 26Q78 24 80 28Q79 34 71 34Q64 34 64 29" fill="#ffe5bc"/>
      <g class="cat-eyes" fill="#9ae680" stroke="#251e2d" stroke-width="1.2">
        <ellipse cx="65" cy="22" rx="3.7" ry="4.2"/><ellipse cx="77" cy="21.5" rx="3" ry="4"/>
        <path d="M66 20V24M78 19.5V23.5" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M65 20h.3M77 19.6h.3" stroke="white" stroke-linecap="round"/>
      </g>
      <path d="M70 26h4l-2 2.5Z" fill="#713951"/>
      <path d="M66 28l-10-1m10 3-9 2m21-5 9-2m-9 4 8 1" stroke="#fff1d9" stroke-linecap="round"/>
    </g>
  </g>
  ${paw(28,40,0,'#483644','#ffc37c')}${paw(52,40,-.13,'#d9773e','#ffdfa1')}
</svg>`;
const food=`<svg class="cat-food" aria-hidden="true" viewBox="0 0 40 32" fill="none" stroke="none">
 <g fill="#ff993f" stroke="#9f4a2f" stroke-width="1.3">
 <circle cx="10" cy="15" r="4"/><circle cx="17" cy="12" r="5"/><circle cx="25" cy="12" r="4"/><circle cx="30" cy="15" r="4"/><circle cx="21" cy="16" r="4"/>
 </g>
 <path d="M7 16H33L38 28Q39 31 35 31H5Q1 31 2 28Z" fill="#138da1"/>
 <rect x="4" y="15" width="32" height="5" rx="2.5" fill="#46ded6"/>
 <path d="M15 25L12 22V28L15 26C18 30 25 29 27 25C24 21 18 21 15 25Z" fill="#ecffff"/>
</svg>`;
export function catTrack(percent,label){
  return `<span class="cat-run${percent===100?" fed":""}" style="--position:${percent}%">
    <span class="cat-path">${murka}<progress aria-label="${label}" value="${percent}" max="100"></progress></span>
    ${food}</span>`;
}
export function walkOnView(section){
  if(!window.IntersectionObserver || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue;
      observer.unobserve(target);
      const fraction=target.querySelector("progress").position;
      const distance=target.querySelector(".cat-path").clientWidth*fraction;
      if(distance<1){target.classList.remove("waiting");continue;}
      const steps=Math.min(9,Math.max(1,Math.round(distance/65)));
      target.style.setProperty("--strides",steps);
      target.classList.replace("waiting","walking");
    }
  });
  for(const track of section.querySelectorAll(".cat-run")){
    track.classList.add("waiting");
    observer.observe(track);
  }
}
