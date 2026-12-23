// WebKit can discard localStorage in installed subframes on every cold start.
// Private to this origin. Neither worker serves this key. No credentials or sessions.
import {validPin,savedPin,rememberPin} from './fingerprints.js';
import {homeAddress} from './home-carrier.js';
const store='bh-verified-v1', key='/home/.verified-v1';
const enabled=()=>location.origin==='https://beamwrt.cc'&&'caches' in window;
export async function persistHome(list){
 if(!enabled())return;
 try{
  const cache=await caches.open(store);
  const records=list.map(({id,address,relay})=>({id,address,relay,pin:savedPin(id)})).filter(d=>d.pin);
  if(records.length)await cache.put(key,new Response(JSON.stringify(records)));
  else await cache.delete(key);
 }catch{}
}
export async function restoreHome(){
 if(!enabled())return;
 try{
  if(localStorage.getItem('beam-home-paired')!==null)return;
  const hit=await (await caches.open(store)).match(key);
  if(!hit)return;
  const records=await hit.json();
  if(!Array.isArray(records))return;
  const list=[];
  for(const {id,address,relay,pin} of records){
   if(typeof id!=='string'||!id||typeof relay!=='boolean'||typeof address!=='string'||
      !address.startsWith('https://')||homeAddress(address)!==address||
      (!relay&&id!=='lan:'+address)||!validPin(pin)||!rememberPin(id,pin))continue;
   list.push({id,address,relay});
  }
  if(list.length){
   localStorage.setItem('beam-home-paired',JSON.stringify(list));
   localStorage.setItem('beam-home-address',list[0].address);
   if(list[0].relay)localStorage.setItem('beam-home-device',list[0].id);
   localStorage.setItem('beam-home-relay',list[0].relay?'1':'0');
  }
 }catch{}
}
