// A carrier is only a candidate. connectLuci still verifies TLS and the pinned
// certificate before sending any request on it.
export function watchHomeLAN(route, accept, delay=4000) {
  let stopped=false, active=false, timer;
  function stop(){
    stopped=true;
    clearTimeout(timer);
    window.removeEventListener("online",probe);
    window.removeEventListener("pagehide",stop);
  }
  async function probe(){
    if(stopped||active)return;
    clearTimeout(timer);
    active=true;
    try {
      const candidate=await route.carrier(route.address);
      let claimed=false;
      try {
        if(!stopped)claimed=accept(candidate);
      } finally {
        if(claimed)stop();
        else candidate.close();
      }
    } catch {
      // LAN may be down for the entire boot.
    } finally {
      active=false;
      if(!stopped)timer=setTimeout(probe,delay);
    }
  }
  window.addEventListener("online",probe);
  window.addEventListener("pagehide",stop,{once:true});
  timer=setTimeout(probe,delay);
  return stop;
}

export function waitHomeLAN(route,timeout=120000){
  return new Promise(resolve=>{
    const stop=watchHomeLAN(route,carrier=>{finish(carrier);return true;});
    const cancel=()=>finish(null);
    const timer=setTimeout(cancel,timeout);
    window.addEventListener("pagehide",cancel,{once:true});
    function finish(value){
      stop();
      clearTimeout(timer);
      window.removeEventListener("pagehide",cancel);
      resolve(value);
    }
  });
}

// Only one automatic owner prompt per router in this browser partition.
// No ticket, credentials or session data crosses window boundaries.
export async function claimHomeRelay(id){
  if(typeof document.hasFocus==="function"&&!document.hasFocus())
    await new Promise(resolve=>setTimeout(resolve,400));
  if(!navigator.locks?.request)return document.hidden?null:()=>{};
  return new Promise((resolve,reject)=>{
    navigator.locks.request("beam-home-relay:"+id,{ifAvailable:true},lock=>{
      if(!lock){resolve(null);return;}
      return new Promise(release=>resolve(release));
    }).catch(reject);
  });
}

// A cached online flag can outlive the LAN socket by 60 s. Wait for an
// actual heartbeat advance, not a client clock comparison. Prefer LAN.
export function afterHomeLoss(route,status,interval=3000){
  return new Promise(resolve=>{
    const controller=new AbortController();
    let baseline,done=false,timer;
    const stop=watchHomeLAN(route,candidate=>finish(candidate));
    const cancel=()=>finish(null);
    const deadline=setTimeout(cancel,120000);
    window.addEventListener("pagehide",cancel,{once:true});
    function finish(result){
      if(done)return false;
      done=true;
      clearTimeout(timer);
      clearTimeout(deadline);
      controller.abort();
      stop();
      window.removeEventListener("pagehide",cancel);
      resolve(result);
      return true;
    }
    async function check(){
      try{
        const device=await status(controller.signal);
        if(done)return;
        if(device?.enabled && device.permissions?.luci && !device.stale &&
            ["online","busy","connecting"].includes(device.state) && Number.isFinite(device.reported)){
          if(baseline!==undefined && device.reported>baseline){
            let candidate;
            try{candidate=await route.carrier(route.address);}catch{}
            if(!finish(candidate||"remote"))candidate?.close();
            return;
          }
          baseline=device.reported;
        }else if(Number.isFinite(device?.reported))baseline=device.reported;
      }catch{}
      if(!done)timer=setTimeout(check,interval);
    }
    void check();
  });
}
