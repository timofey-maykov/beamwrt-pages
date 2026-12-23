// No LuCI cookies, credentials, device IDs or fingerprints on the outer channel.
import {lanURL} from './beam-home/home.js';
// Accept only Beam Home installation links or a literal private address.
// An explicit HTTPS target must never fall through to the plaintext carrier.
export function homeAddress(value){
 const raw=value.trim().toLowerCase();
 const name=raw.match(/^(?:https:\/\/)?(bh-(?:[0-9a-f]{12}|[0-9a-f]{32}\.home)\.beamwrt\.cc)(?::8445)?(?:\/beam-home)?\/?(?:\?lang=(?:ru|en|zh))?$/);
 if(name)return 'https://'+name[1];
 const secure=raw.startsWith('https://');
 const ip=secure?raw.slice(8):raw;
 lanURL(ip);
 return secure?'https://'+ip:ip;
}
export async function openCarrier(value){
 const address=homeAddress(value);
 const base=address.startsWith("https://")?address+":18787/":new URL(lanURL(address,false)).origin+':18785/';
 let stream='',closed=false;
 async function post(action,body){
  const headers={'Content-Type':'application/octet-stream'};
  if(stream)headers['X-Beam-Stream']=stream;
  const res=await fetch(base+action,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
   cache:'no-store',redirect:'error',headers,body,signal:AbortSignal.timeout(action==='open'?5500:9000)});
  if(!res.ok||Number(res.headers.get('Content-Length'))>65536)throw Error('LAN unavailable');
  const data=new Uint8Array(await res.arrayBuffer());
  if(data.length>65536)throw Error('LAN frame limit');
  return data;
 }
 stream=new TextDecoder().decode(await post('open'));
 if(!/^[a-f0-9]{48}$/.test(stream))throw Error('LAN unavailable');
 return {
  send:bytes=>post('send',bytes),
  poll:()=>post('poll'),
  close(){if(!closed){closed=true;post('close').catch(()=>{});}}
 };
}
