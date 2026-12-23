import {restoreHome,persistHome} from './home-storage.js';
import './compat.js';
import {savedPin} from './fingerprints.js';
import {openHomeAuto} from './luci-e2e.js';
import {openCarrier,homeAddress} from './home-carrier.js';
import {mount,lanURL} from './beam-home/home.js';
import {qrcode} from 'qrcode-generator';

const host=document.querySelector('#beam-home');
const get=(k,f)=>{try{return localStorage.getItem('beam-'+k)||f;}catch{return f;}};
const save=(k,v)=>{try{localStorage.setItem('beam-'+k,v);}catch{}};
const params=new URLSearchParams(location.search);
const lang=[params.get('lang'),get('home-lang',''),get('site-lang',''),navigator.language.split('-')[0],'ru'].find(v=>['ru','en','zh'].includes(v));
document.documentElement.lang=lang;
const site='../?lang='+lang;
const demoURL=k=>'?lang='+lang+'&demo='+k;
const icon='https://home.beamwrt.cc';
const embedded=parent!==window;
if('serviceWorker' in navigator&&['beamwrt.cc','127.0.0.1','localhost'].includes(location.hostname))
 (embedded?navigator.serviceWorker.register('./sw.js',{scope:'./'}):
  navigator.serviceWorker.register('../sw.js').then(()=>navigator.serviceWorker.ready).then(r=>r.active?.postMessage('warm-offline'))).catch(()=>{});
function remembered(){
 try{
  const list=JSON.parse(get('home-paired','[]'));
  return list.filter(d=>typeof d.id==='string'&&d.id&&savedPin(d.id)&&typeof d.relay==='boolean'&&homeAddress(d.address)===d.address);
 }catch{return [];}
}
let retry;
function connect(t,id,address,relay,auto=false){
 if(document.querySelector('.brm-console,dialog[open]'))return;
 if(retry)window.removeEventListener('online',retry);
 host.shadowRoot.querySelector('[data-home-wait]')?.remove();
 const waiting=()=>{
  const info=document.createElement('p');
  info.dataset.homeWait='';
  info.setAttribute('role','status');
  info.textContent=t('Роутер пока недоступен. Подключитесь к домашнему Wi-Fi или к интернету.','Router unavailable. Connect to home Wi-Fi or the internet.','路由器暂时不可用，请连接家庭 Wi-Fi 或互联网。');
  host.shadowRoot.querySelector('[data-linked]')?.before(info);
  retry=()=>{if(remembered().some(d=>d.id===id&&d.address===address&&d.relay===relay))void connect(t,id,address,relay,true);};
  window.addEventListener('online',retry,{once:true});
 };
 return openHomeAuto(t,id,address,openCarrier,relay,local=>{
  // Don't attach a new LAN address to a device on the strength of a relay connection.
  if(!savedPin(id)||(!local&&!remembered().some(d=>d.id===id&&d.address===address&&d.relay===relay)))return;
  const others=remembered().filter(d=>d.id!==id&&d.address!==address);
  save('home-paired',JSON.stringify([{id,address,relay},...others]));
  if(embedded)void persistHome(remembered());
 },auto?waiting:undefined);
}
const scene=params.get('demo');
if(embedded&&!scene)await restoreHome();
let known=[],chosen=get('home-device',''),linked=[],refreshLink,requestSeq=0;
async function readLinked(root){
 const id=++requestSeq, area=root.querySelector('[data-linked]');
 if(!area)return;
 area.setAttribute('aria-busy','true');
 linked=[];
 const t=(ru,en,zh)=>lang==='ru'?ru:lang==='zh'?zh:en;
 area.textContent=t('Проверяем привязки…','Loading routers…','正在加载路由器…');
 try{
  const result=await fetch('https://api.beamwrt.cc/site/devices',{credentials:'include',method:'POST',cache:'no-store',
   signal:AbortSignal.timeout(7000),headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list'})});
  if(id!==requestSeq)return;
  if(result.status===401){area.textContent=t('Для списка устройств войдите в профиль.','Sign in to see linked devices.','登录后查看设备。');return;}
  if(!result.ok)throw Error();
  const model=await result.json();
  if(!Array.isArray(model.devices))throw Error();
  if(id!==requestSeq)return;
  linked=model.devices.filter(d=>typeof d.id==='string'&&d.id&&typeof d.model==='string');
  area.innerHTML=refreshLink(linked);
 }catch{
  if(id===requestSeq)area.textContent=t('Нет связи с профилем. Дома откройте роутер по его адресу.','Profile unavailable. Open your router locally.','无法连接账户，请在本地打开路由器。');
 }finally{if(id===requestSeq)area.removeAttribute('aria-busy');}
}

if(['new','import','app'].includes(scene)){
 const sample=demoTransport(scene);
 mount(host,sample,{lang,demo:true,scene,routes:{fixes:site+'#fixes',store:site+'#store',help:site+'#help',profile:site+'#routers'}});
}else{
 mount(host,null,{lang,launch({button,action,row,panel,link,group,title,text,checkbox,input,icon,t,locale}){
  const offline=!navigator.onLine;
  known=remembered();
  const shortcuts=known.length?panel(known.map((d,i)=>row('router',t('Роутер ','Router ','路由器 ')+(d.relay?d.id.slice(0,6):String(i+1)),d.relay?t('Дома и удалённо','Local and remote','本地及远程'):t('Только дома','Local only','仅限本地'),'saved-'+i)).join('')):'';
  refreshLink=list=>list.length?panel(list.map((d,i)=>{
   const stamp=d.updated?new Date(d.updated*1000).toLocaleString(lang):'—';
   return row('router',(d.model==='xiaomi,be7000'?'Xiaomi BE7000':d.model)+' · '+d.id.slice(0,6),
      'Beam WRT '+(d.version||'—')+' · '+t('Отчёт от','Reported','上报时间')+' '+stamp,'linked-'+i);
  }).join('')):text(t('Пока нет привязанных роутеров.','No linked routers yet.','暂未绑定路由器。'));
  return title(t('Мой дом','My home','我的家'),offline?t('Без интернета панель доступна по адресу роутера.','Offline. Open the router directly.','离线时可直接打开路由器。'):t('Подключитесь к домашнему Wi-Fi или выберите привязанный роутер.','Join your home Wi-Fi or select a linked router.','连接家庭 Wi-Fi 或选择已绑定的路由器。'))+
   shortcuts+button('my-list',icon('router')+t('Показать мои устройства','Show my devices','查看我的设备'),'primary')+
   '<div data-linked aria-live="polite"></div>'+
   panel(row('cloud',t('Мои роутеры','My routers','我的路由器'),t('Профиль и удалённый доступ','Profile & secure access','账户与远程管理'),{url:site+'#routers'})+
   row('life-buoy',t('Помощь','Help','帮助'),t('Инструкции и поддержка','Guides and support','指南和支持'),{url:site+'#help'}))+
   input('address',t('Адрес роутера в домашней сети','Local router address','本地路由器地址'),get('home-address',''),'inputmode="url" autocapitalize="none" placeholder="https://bh-…home.beamwrt.cc"')+
   text(t('Для Safari вставьте ссылку из Beam Home → Ещё → Установить приложение. Дома используйте DNS роутера.','For Safari, paste the link from Beam Home → More → Install app. Use the router DNS at home.','Safari 请粘贴 Beam Home → 更多 → 安装应用中的链接。在家中请使用路由器 DNS。'))+
   text(t('Для автоматического переключения поставьте галочку ниже, затем выберите роутер в списке выше. Без выбора доступна только локальная сеть.','Check the box below, then select a linked router above for automatic fallback. Otherwise only LAN is used.','勾选下方选项，然后在上方选择已绑定的路由器以启用自动切换，否则仅使用本地网络。'))+
   '<div data-selected>'+text(chosen?t('Роутер ','Router ','路由器 ')+chosen.slice(0,6):'')+'</div>'+
   checkbox('relay',t('Если роутер недоступен дома, подключаться через профиль','Use my profile if LAN is unavailable','本地网络不可用时使用账户连接'),!!chosen&&get('home-relay','0')==='1')+
   action('protected',t('Подключиться защищённо','Connect securely','安全连接'))+
   (embedded?text(t('После проверки сохраните отпечаток на этом устройстве. При следующем запуске откроется последний роутер.','Remember the fingerprint on this device to reopen the last router automatically.','保存指纹后，下次打开时会自动连接上次的路由器。')):
   checkbox('https',t('Использовать HTTPS','Use HTTPS','使用 HTTPS'),get('home-https','1')==='1')+
   action('local',t('Открыть локально','Open locally','打开本地面板'))+
   text(t('Откроется LuCI по указанному адресу. Нужен установленный Beam Home.','Opens LuCI at this address. Requires Beam Home on your router.','请确保路由器已安装 Beam Home。'))+
   checkbox('start',t('Открывать Beam Home при запуске с иконки','Launch Beam Home from the app icon','从桌面图标启动 Beam Home'),get('home-start','0')==='1'))+
   panel(row('panels-top-left',t('Попробовать демо','Explore the demo','试用演示'),t('Без подключения к устройству','No device required','无需设备'),{url:demoURL('app')})+
    row('router',t('Мастер настройки','Setup wizard','设置向导'),t('Демо первого запуска','First boot demo','首次运行演示'),{url:demoURL('import')}))+
   locale()+group(link(site+'#home',t('На сайт Beam WRT','Beam WRT website','返回 Beam WRT')));
 },onChange(el){if(el.name==='start')save('home-start',el.checked?'1':'0');},
 onAction(k,root){
  if(k.startsWith('saved-')){
   const selected=known[Number(k.slice(6))];
   const d=remembered().find(v=>v.id===selected?.id&&v.address===selected.address&&v.relay===selected.relay);
   if(d)return connect((ru,en,zh)=>lang==='ru'?ru:lang==='zh'?zh:en,d.id,d.address,d.relay);
   return;
  }
  if(k==='my-list')return readLinked(root);
  if(k.startsWith('linked-')){
   const device=linked[Number(k.slice(7))];if(!device)return;
   if(embedded||root.querySelector('[name=relay]').checked){
    root.querySelector('[name=relay]').checked=true;
    chosen=device.id;
    root.querySelector('[data-selected]').textContent=chosen.slice(0,6);
    return;
   }
   try{sessionStorage.setItem('beam-home-target',device.id);}catch{}
   return location.assign(site+'#routers');
  }
  if(k==='protected'){
   const t=(ru,en,zh)=>lang==='ru'?ru:lang==='zh'?zh:en;
   let address;
   try{address=homeAddress(root.querySelector('[name=address]').value);}
   catch{return alert(t('Вставьте ссылку Beam Home или локальный IP роутера','Enter a Beam Home link or local router IP','请输入 Beam Home 链接或路由器的本地 IP'));}
   if(embedded&&!address.startsWith('https://'))return alert(t('Для приложения нужна ссылка HTTPS из Beam Home.','Use the HTTPS link from Beam Home.','请使用 Beam Home 的 HTTPS 链接。'));
   const relay=root.querySelector('[name=relay]').checked;
   if(relay&&!chosen)return alert(t('Выберите роутер в списке выше','Select a linked router above','请先选择路由器'));

   save('home-address',address);
   save('home-relay',relay?'1':'0');
   save('home-device',relay?chosen:'');
   if(!relay)save('home-paired',JSON.stringify(remembered().filter(d=>d.address!==address)));
   return connect(t,relay?chosen:'lan:'+address,address,relay);
  }
  if(k!=='local')return;
  const addr=homeAddress(root.querySelector('[name=address]').value);
  if(addr.startsWith('https://'))return location.assign(addr+':8445/beam-home/');
  const secure=root.querySelector('[name=https]').checked;
  const url=lanURL(addr,secure);
  if(!secure&&!window.confirm(({ru:'HTTP не шифрует данные. Продолжить в доверенной домашней сети?',en:'HTTP is unencrypted. Continue on a trusted network?',zh:'HTTP 未加密。在可信网络中继续吗？'})[lang]))return;
  save('home-https',secure?'1':'0');
  save('home-address',addr);
  location.assign(url);
 }});
}
if(embedded&&!scene){
 const start=e=>{
  if(e.origin!==icon||e.source!==parent||e.data?.type!=='home-start')return;
  removeEventListener('message',start);
  if(e.data.pair){
   if(/^bh-(?:[0-9a-f]{12}|[0-9a-f]{32}\.home)\.beamwrt\.cc$/.test(e.data.pair)){
    const root=host.shadowRoot;
    root.querySelector('[name=address]').value='https://'+e.data.pair;
    root.querySelector('[name=relay]').checked=false;
    root.querySelector('[data-selected]').textContent='';
    chosen='';
   }
   return;
  }
  const d=remembered()[0];
  if(d)void connect((ru,en,zh)=>lang==='ru'?ru:lang==='zh'?zh:en,d.id,d.address,d.relay,true);
 };
 addEventListener('message',start);
 parent.postMessage('home-ready',icon);
 // Keep navigation to the full website out of the installed app.
 host.shadowRoot.addEventListener('click',e=>{
  const link=e.target.closest('a');
  if(link){link.target='_blank';link.rel='noopener noreferrer';}
 },true);
}
window.addEventListener('pagehide',()=>{requestSeq++;linked=[];});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});

// This adapter never sends requests, saves secrets or touches the actual router.
function demoTransport(initial){
 let state,before,after,until=0,guestKey='',nextKey='';
 function reset(mode){
  const clean=mode==='new',app=mode==='app';
  before=after=null;until=0;guestKey=nextKey='';
  state={api:1,first:!app,admin:true,needsPassword:!app,imported:mode==='import',revision:1,
   model:'Xiaomi BE7000',up:!clean,dns:!clean,ip:'192.168.31.1',wan:clean?'':'192.0.2.23',mode:'dhcp',radios:2,editable:true,sameKey:true,guestAvailable:true,
   networks:['2g','5g'].map(band=>({ssid:clean?'OpenWrt':'Beam Home',band,channel:band==='2g'?6:149})),
   clients:[['iPhone','wifi',-49],['MacBook Pro','wifi',-55],['TV','lan'],['Lamp','lease']].map(([name,state,signal],i)=>({name,state,signal,ip:'192.168.31.'+(21+i),mac:'02:00:00:00:00:0'+i,...(i===1?{mlo:true,links:2,maxLinks:1}:{})})),
   fixes:1,rx:1e8,tx:1e7,clock:'21:34',reserve:true,accessControl:true,dnsAuto:true,resolvers:[],effectiveDNS:['192.0.2.53'],uptime:332200,
   resources:{memory:1048576,available:566272,load:'0.17',total:16384000,free:12750000},
   history:[12,16,21,17,19,47,65,32,27,40,43,54,49,41,62,102,94,76,49,46,65,83,67,49,51,56,72,80].map((x,i)=>[x,(i%7===0?24:5)+i%9])};
  state.clients.forEach((c,i)=>{
   c.local=true;c.access=i===2?{mode:'schedule',start:'22:00',end:'07:00'}:{mode:'allow'};
   c.down=(i+1)*329230144;c.up=(i+1)*43451622;
  });
  const now=Math.floor(Date.now()/1000);
  const hourly=Array.from({length:24},(_,i)=>({key:Math.floor(now/3600)-23+i,rx:Math.round((.35+Math.abs(Math.sin(i*8))*2+(i>16?2:0))*1e9),tx:((i*73)%170+50)*2e6}));
  const daily=Array.from({length:30},(_,i)=>({key:new Date((now-86400*(29-i))*1000).toISOString().slice(0,10),rx:Math.round((2+Math.abs(Math.sin(i*.65))*8+(i%5)*2)*1e9),tx:(i%4+1)*7e8}));
  state.usage={hours:hourly,days:daily,ts:now};
  state.vpn={installed:true,enabled:true,sections:['Home_WG','Office_AWG']};
  state.clients[0].bound=true;state.clients[0].route={mode:'full_route',section:'Home_WG'};
  state.mesh={installed:true,active:true,name:'Beam Home',nodes:app?[{id:'study',name:lang==='ru'?'Кабинет':lang==='zh'?'书房':'Study',online:true,parent:'controller'},{id:'bed',name:lang==='ru'?'Спальня':lang==='zh'?'卧室':'Bedroom',online:true,parent:'controller'}]:[],
    links:app?{'02:00:00:00:00:01':'study','02:00:00:00:00:02':'bed'}:{}};
  state.events=app?state.clients.slice(0,2).map((c,i)=>({name:c.name,mac:c.mac,ts:now-1700+i*1300})):[];
  state.networks.forEach(n=>{n.width=n.band==='2g'?'HE20':'EHT160';n.security='sae-mixed';});
 }
 reset(initial);
 return {reset,connectDemo(){
    const i=state.clients.length;
    if(i>=32)return;
    const client={name:'Pixel '+(i+4),ip:'192.168.31.'+(21+i),mac:'02:00:00:00:00:'+i.toString(16).padStart(2,'0'),state:'wifi',local:true,access:{mode:'allow'},signal:-44};
    state.clients.push(client);state.events.push({name:client.name,mac:client.mac,ts:Math.floor(Date.now()/1000)});
   },async updates(refresh=false){
   return {fixes:[{pkg:'luci-app-beam-quick',version:'1.0-r4',current:'1.0-r3',reboot:false}],state:'linked',
    fixTime:Math.floor(Date.now()/1000)-(refresh?0:900),lastSync:Math.floor(Date.now()/1000)-300};
  },async admin(){state.needsPassword=false;},
  qr(value){const qr=qrcode(0,'M');qr.addData(value);qr.make();return qr.createDataURL(6,24);},
  async call(op,d={}){
   if(before&&Date.now()>=until){state=before;before=after=null;nextKey='';}
   if(op==='status'){
    state.rx+=Math.floor(2.3e7+4.5e7*(1+Math.sin(Date.now()/3000)));state.tx+=Math.floor(3e6+1.5e6*Math.sin(Date.now()/2400));return structuredClone(state);
   }
   if(op==='diagnose')return {up:state.up,ip:state.wan,dns:state.dns};
   if(op==='finish'){state.first=false;return {ok:true};}
   if(op==='guestKey')return {ssid:state.guest,key:guestKey};
   if(op==='cancel'||op==='confirm'){
    if(!before||state.pending?.id!==d.id)throw Error('expired');
    if(op==='confirm')guestKey=nextKey;nextKey='';state=op==='cancel'?before:after;before=after=null;return {ok:true};
   }
   if(!['preview','apply'].includes(op))throw Error('denied');
   const changed=Object.keys(d).filter(k=>k!=='revision'&&d[k]);
   if(d.wan?.vlan&&(!/^[1-9]\d{0,3}$/.test(d.wan.vlan)||Number(d.wan.vlan)>4094))throw Error('invalid');
   if(d.guest&&!d.guest.remove&&!d.guest.name.trim())throw Error('invalid');
   if(op==='preview')return {changed};
   before=structuredClone(state);after=structuredClone(state);nextKey=d.guest?d.guest.key||'':guestKey;
   if(d.client){
    for(const mac of d.client.macs||[d.client.mac]){
     const c=after.clients.find(x=>x.mac===mac);if(!c)throw Error('stale');
     if(['bind','release'].includes(d.client.mode))c.bound=d.client.mode==='bind';
     else c.access={mode:d.client.mode,start:d.client.start,end:d.client.end,days:d.client.days};
    }
   }
   if(d.route){
    const c=after.clients.find(dv=>dv.mac===d.route.mac&&dv.bound);
    if(!c)throw Error('stale');
    c.route={mode:d.route.mode,section:d.route.section};
   }
   if(d.resolver){
    after.resolvers=d.resolver.servers;after.dnsAuto=!after.resolvers.length;
    after.effectiveDNS=after.dnsAuto?['192.0.2.53']:after.resolvers;
   }
   if(d.wifi)for(const n of after.networks)n.ssid=d.wifi.split&&n.band==='5g'?d.wifi.second:d.wifi.name;
   if(d.guest)after.guest=d.guest.remove?null:d.guest.name;
   if(d.wan){
    after.mode=d.wan.mode;
    if(d.wan.mode==='ap'){after.ip=d.wan.ip;after.guestAvailable=after.accessControl=after.reserve=false;}
    if(d.wan.mode==='static'){after.resolvers=[d.wan.dns];after.dnsAuto=false;}
    after.up=after.dns=true;after.wan='192.0.2.23';
   }
   until=Date.now()+120000;state.pending={id:'demo',remaining:120};
   return {pending:state.pending,changed};
  }};
}
