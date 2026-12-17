const menu=(()=>{
'use strict';
'require baseclass';
'require rpc';
'require network';
'require ui';
'require poll';

const q=s=>document.querySelector(s);
const lang=document.documentElement.lang.split(/[-_]/)[0], tr=(ru,en,zh)=>lang==='ru'?ru:lang==='zh'?zh:en;
const art={
 search:'M17 17l5 5M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
 theme:'M20.7 14.2A9 9 0 0 1 9.8 3.3 9 9 0 1 0 20.7 14.2Z',
 profile:'M19 20v-1a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5v1M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 wifi:'M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8.5 15.5a6 6 0 0 1 7 0M12 19h.1',
 down:'M12 4v16m-7-7 7 7 7-7',up:'M12 20V4m-7 7 7-7 7 7',open:'m9 6 6 6-6 6',go:'m6 9 6 6 6-6',
 laptop:'M4 16V5h16v11M2 17h20l-2 2H4Z',phone:'M7 2h10v20H7ZM11 19h2',
 home:'M3 11 12 3l9 8v10h-6v-7H9v7H3Z',screen:'M2 4h20v13H2Zm10 13v3m-4 0h8',
 more:'M3 6h18M3 12h18M3 18h18',chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
 refresh:'M3 10a9 9 0 0 1 16-3l2 2m0-6v6h-6M21 14a9 9 0 0 1-16 3l-2-2m0 6v-6h6',close:'M6 6l12 12M6 18 18 6',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2'
};
function make(tag,cls,content){
 const e=document.createElement(tag);if(cls)e.className=cls;
 if(content!=null)e.append(...(Array.isArray(content)?content:[content]));
 return e;
}
function ico(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','v-i');svg.setAttribute('aria-hidden','true');
 svg.innerHTML='<path d="'+art[key]+'"/>';return svg;
}
function btn(content,fn,label,cls=''){
 const el=make('button',cls,content);el.type='button';el.onclick=fn;
 if(label){el.setAttribute('aria-label',label);el.title=label}
 return el;
}
function link(text,href,cls){const a=make('a',cls,text);a.href=href;return a}
const overview=tr('Обзор','Overview','概览'),find=tr('Поиск по меню','Search menu','搜索菜单'),modes=tr('Оформление','Appearance','外观');
const wireless=tr('Сети Wi-Fi','Wi-Fi networks','无线网络'),close=tr('Закрыть','Close','关闭');
function nav(tree){
 const path=L.env.dispatchpath||[],root=tree.children?.[path[0]||'admin'],base=path[0]||'admin';
 const kids=n=>n?ui.menu.getChildren(n):[];
 const top=q('#topmenu'),tools=q('.v-tools'),pages=[],groups=[],cats=kids(root);
 const home=base==='admin'&&path[1]==='status'&&path[2]==='overview';
 const homeUrl=L.url('admin','status','overview');
 let wifiUrl,logoutUrl,opened;
 const shut=()=>{if(opened){opened.menu.hidden=true;opened.b.setAttribute('aria-expanded','false');opened=null}};
 function popup(target,title,icon,active=false){
  const wrap=make('div','v-pop'),menu=make('div','v-fly'),b=btn(icon?[ico(icon)]:[title,ico('go')],()=>{
   const was=opened?.b===b;shut();if(was)return;
   menu.hidden=false;b.setAttribute('aria-expanded','true');opened={menu,b};
  },title,active?'v-active':'');
  b.setAttribute('aria-expanded','false');menu.hidden=true;wrap.append(b,menu);target.append(wrap);return menu;
 }
 document.addEventListener('click',e=>{if(!e.target.closest('.v-pop')||e.target.closest('.v-fly a'))shut()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened){opened.b.focus();shut()}});
 function collect(n,parts,group,d=0){
  const title=_(n.title||n.name),href=L.url(...parts),entry={title,href,group,parts};
  pages.push(entry);
  if(parts.join('/')==='admin/network/wireless')wifiUrl=href;
  if(d<5)for(const child of kids(n))collect(child,parts.concat(child.name),group+' / '+title,d+1);
  return entry;
 }
 for(const cat of cats){
  if(cat.name==='logout'){logoutUrl=L.url(base,cat.name);continue}
  const children=kids(cat),title=_(cat.title||cat.name);
  const entries=children.length?children.map(p=>collect(p,[base,cat.name,p.name],title)):[collect(cat,[base,cat.name],title)];
  groups.push({key:cat.name,title,entries});
 }
 function paintGroup(g,menu){
  for(const p of g.entries)menu.append(link(p.title,p.href,p.parts.join('/')===path.join('/')?'v-current':''));
 }
 top.append(link(overview,homeUrl,home?'v-active':''));
 if(wifiUrl)top.append(link('Wi-Fi',wifiUrl,path[2]==='wireless'?'v-active':''));
 const primary=['network','services','system'];
 for(const key of primary){
  const g=groups.find(x=>x.key===key);
  if(g)paintGroup(g,popup(top,g.title,null,path[1]===key&&path[2]!=='wireless'));
 }
 const more=popup(top,tr('Ещё','More','更多'),null,!home&&!primary.includes(path[1]));
 for(const g of groups.filter(g=>!primary.includes(g.key))){more.append(make('strong','',g.title));paintGroup(g,more)}
 for(const mode of kids(tree))if(mode.name!==base)more.append(link(_(mode.title),L.url(mode.name)));
 const dlg=make('dialog','v-palette'),input=make('input'),results=make('div','v-results');
 input.type='search';input.placeholder=find+'…';input.setAttribute('aria-label',find);
 dlg.setAttribute('aria-label',find);
 dlg.append(make('div','v-query',[ico('search'),input,btn(ico('close'),()=>dlg.close(),close)]),results);
 document.body.append(dlg);
 function filter(){
  const term=input.value.trim().toLowerCase();results.replaceChildren();
  for(const page of pages.filter(p=>(p.group+' '+p.title).toLowerCase().includes(term)))results.append(link([page.title,make('small','',page.group)],page.href));
  if(!results.childElementCount)results.append(make('p','',tr('Ничего не найдено','No results','无结果')));
 }
 function search(){shut();input.value='';filter();dlg.showModal();input.focus()}
 input.oninput=filter;input.onkeydown=e=>{if(e.key==='Enter')results.querySelector('a')?.click()};
 dlg.onclick=e=>{if(e.target===dlg||e.target.closest('a'))dlg.close()};
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){e.preventDefault();search()}});
 tools.append(btn(ico('search'),search,find+' (Ctrl K)'));
 const palette=popup(tools,modes,'theme');
 for(const [k,name] of [['auto',tr('Как в системе','System','系统')],['light',tr('Светлая','Light','浅色')],['dark',tr('Тёмная','Dark','深色')],['oled','OLED']]){
  const b=btn(name,()=>{window.volnaMode(k);for(const o of palette.children)o.setAttribute('aria-pressed',String(b===o));shut()});
  b.setAttribute('aria-pressed',String(document.documentElement.dataset.mode===k));palette.append(b);
 }
 const user=popup(tools,tr('Профиль','Profile','账户'),'profile');
 user.append(make('strong','',L.env.username||'LuCI'));
 if(logoutUrl)user.append(link(tr('Выйти','Log out','退出'),logoutUrl));
 const mobile=popup(tools,tr('Все разделы','All pages','全部页面'),'more');
 for(const g of groups){mobile.append(make('strong','',g.title));paintGroup(g,mobile)}
 for(const mode of kids(tree))if(mode.name!==base)mobile.append(link(_(mode.title),L.url(mode.name)));
 const foot=make('nav','v-dock',[link([ico('home'),overview],homeUrl,home?'v-current':'')]);
 if(wifiUrl)foot.append(link([ico('wifi'),'Wi-Fi'],wifiUrl,path[2]==='wireless'?'v-current':''));
 foot.append(btn([ico('search'),tr('Поиск','Search','搜索')],search),btn([ico('more'),tr('Меню','Menu','菜单')],e=>{e.stopPropagation();mobile.parentNode.querySelector('button').click()}));
 document.body.append(foot);
 let node=tree;
 for(let i=0;i<path.length;i++){
  node=node?.children?.[path[i]];
  if(i<2||!kids(node).length)continue;
  const tabs=make('ul','tabs');
  for(const sub of kids(node))tabs.append(make('li',sub.name===path[i+1]?'active':'',link(_(sub.title),L.url(...path.slice(0,i+1),sub.name))));
  q('#tabmenu').append(tabs);
 }
 if(home)dashboard(wifiUrl);
 else{
  if(path[1]==='network'&&path[2]==='wireless') radioSummary();
  const g=groups.find(x=>x.key===path[1]);
  if(g){const rail=make('div','v-rail');paintGroup(g,rail);q('#tabmenu').prepend(rail);
   const active=rail.querySelector('.v-current');if(active)rail.scrollLeft=Math.max(0,active.offsetLeft-rail.offsetLeft-14)}
 }
}
function radioSummary(){
 const strip=make('div','v-bands');
 q('#tabmenu').after(strip);
 let pending=false;
 async function update(){
  if(pending||!strip.isConnected)return;
  pending=true;
  try{
   const aps=(await network.getWifiNetworks()).filter(ap=>ap.getMode()==='ap'&&ap.isUp());
   const groups=new Map();
   for(const ap of aps){
    const key=ap.getWifiDeviceName?.()||ap.getFrequency()||ap.getName();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(ap);
   }
   const bands=await Promise.all(Array.from(groups.values(),async group=>{
    const a=group[0],f=Number(a.getFrequency()),ch=a.getChannel();
    const title=f?(f>=5.925?'6':f>=4?'5':'2.4')+' '+tr('ГГц','GHz','GHz'):a.getSSID()||'Wi-Fi';
    const clients=await Promise.all(group.map(ap=>L.resolveDefault(ap.getAssocList(),null)));
    const n=clients.every(Array.isArray)?new Set(clients.flat().map(p=>p.mac)).size:'—';
    const band=make('div','v-band',[ico('wifi'),make('b','',title),make('small','',tr('Канал ','Channel ','信道 ')+(ch||'—')),make('span','',[ico('laptop'),String(n)])]);
    band.title=group.map(a=>a.getSSID()).join(', ');return band;
   }));
   strip.replaceChildren(...bands);
  }catch(e){strip.replaceChildren()}finally{pending=false}
 }
 update();poll.add(update,15);
}
const systemInfo=rpc.declare({object:'system',method:'info'});
const bandwidth=rpc.declare({object:'luci',method:'getRealtimeStats',params:['mode','device'],expect:{result:[]}});
const seconds=n=>Number.isFinite(n)?Math.floor(n/86400)+' '+tr('д','d','天')+' '+Math.floor(n/3600%24)+' '+tr('ч','h','小时')+' '+Math.floor(n/60%60)+' '+tr('мин','m','分'):'—';
const num=n=>Number.isFinite(n)?n.toLocaleString(lang,{maximumFractionDigits:1}):'—';
const rate=tr('Мбит/с','Mbps','Mbps'),unknown=tr('Нет данных','Unavailable','无数据');
function dashboard(wifiUrl){
 const host=q('#v-home'),data=host.dataset;
 const hero=make('div','v-hero'),intro=make('div','v-intro'),status=make('span','v-state','…');
 const title=make('h1','',tr('Домашняя сеть','Home network','家庭网络'));

 intro.append(status,title,make('div','v-sub',[data.device,make('i'),data.firmware.split(' r20')[0]]));
 const speeds=make('div','v-rates'),values=[];
 for(const [id,name] of [['down',tr('Загрузка','Download','下载')],['up',tr('Отдача','Upload','上传')]]){
  const n=make('strong','','—');values.push(n);
  speeds.append(make('div','v-'+id,[make('label','',[ico(id),name]),n,make('small','',rate)]));
 }
 const graph=make('div','v-plot'),tip=make('output','v-tip'),chart=make('div','v-curves'),axis=make('div','v-axis');
 const ranges=make('div','v-range');tip.hidden=true;
 let period=180,samples=[],visible=[];
 function draw(){
  const last=samples.at(-1);
  visible=samples.filter(p=>last[0]-p[0]<=period);
  tip.hidden=true;
  for(const i of [0,1])values[i].textContent=num(last?.[i+1]);
  axis.replaceChildren(...[period,period*2/3,period/3,0].map(n=>make('span','',n?'−'+(n>=60?n/60+' '+tr('мин','min','分'):n+' '+tr('с','s','秒')):tr('Сейчас','Now','现在'))));
  if(!visible.length){chart.textContent=unknown;return}
  const max=1.12*Math.max(1,...visible.flatMap(s=>s.slice(1)));
  const paths=[1,2].map(k=>{
   const color=k===1?'#5af3ea':'#bc9cff';
   const pts=visible.map(p=>[1000+(p[0]-last[0])*1000/period,99-96*p[k]/max]);
   const line='M'+pts.map(([x,y])=>x.toFixed(2)+' '+y.toFixed(2)).join('L');
   return '<defs><linearGradient id="tide'+k+'" x2="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".36"/><stop offset="1" stop-color="'+color+'" stop-opacity=".01"/></linearGradient></defs><path d="'+line+'V100H'+pts[0][0]+'Z" fill="url(#tide'+k+')"/><path d="'+line+'" stroke="'+color+'" stroke-width="2.2" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  });
  chart.innerHTML='<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">'+paths.join('')+'</svg>';
 }
 for(const n of [60,180]){
  const b=btn(n/60+' '+tr('мин','min','分'),()=>{period=n;for(const el of ranges.children)el.setAttribute('aria-pressed',String(el===b));draw()});
  b.setAttribute('aria-pressed',String(n===period));ranges.append(b);
 }
 graph.onpointermove=e=>{
  if(!visible.length)return;
  const bounds=graph.getBoundingClientRect(),f=(e.clientX-bounds.left)/bounds.width,time=visible.at(-1)[0]-period*(1-f);
  if(time<visible[0][0]-1){tip.hidden=true;return}
  const p=visible.reduce((a,b)=>Math.abs(a[0]-time)<Math.abs(b[0]-time)?a:b);
  tip.textContent='↓ '+num(p[1])+'   ↑ '+num(p[2])+' '+rate;tip.style.left=Math.max(0,Math.min(bounds.width-180,f*bounds.width-80))+'px';tip.hidden=false;
 };
 graph.onpointerleave=()=>tip.hidden=true;
 graph.append(chart,tip);hero.append(intro,make('div','v-summary',[speeds,ranges]),graph,axis);
 const controls=make('div','v-controls'),tabs=make('div','v-tabs'),panel=make('div','v-panel'),filter=make('input');
 filter.type='search';filter.placeholder=tr('Имя, IP или MAC…','Name, IP or MAC…','名称、IP 或 MAC…');filter.setAttribute('aria-label',filter.placeholder);
 const lookup=make('label','v-filter',[ico('search'),filter]),count=make('span','v-count','…');
 const reload=btn(ico('refresh'),refresh,tr('Обновить','Refresh','刷新'),'v-reload');
 controls.append(tabs,lookup,reload);
 const detail=tr('Полный обзор','Full overview','完整概览');
 let openId=null,index=0,stations=[],aps=[],stats=null,busy=false,available=false;
 for(const [i,n] of [[0,[tr('Клиенты Wi-Fi','Wi-Fi clients','无线客户端'),count]],[1,wireless],[2,tr('Система','System','系统')],[3,detail]]){
  const b=btn(n,()=>select(i));tabs.append(b);
  if(i!==2){
   b.setAttribute('aria-label',[tr('Клиенты Wi-Fi','Wi-Fi clients','无线客户端'),wireless,'',detail][i]);
   const t=b.firstChild;b.replaceChild(make('span','v-long',t.textContent),t);
   b.prepend(make('span','v-small',[tr('Клиенты','Clients','客户端'),'Wi-Fi','',tr('Все','All','全部')][i]));
  }
 }
 function select(i){
  index=i;for(const [j,b] of [...tabs.children].entries())b.setAttribute('aria-pressed',String(j===i));
  panel.hidden=i===3;lookup.hidden=i!==0;
  document.body.classList.toggle('v-short',i!==3);
  if(i===3)window.dispatchEvent(new Event('resize'));
  show();
 }
 host.append(hero,controls,panel);host.hidden=false;
 document.body.classList.add('v-dashboard');
 filter.oninput=show;
 function show(){
  const active=document.activeElement;
  const keep=panel.contains(active)?active?.dataset?.station:null;
  panel.replaceChildren();
  if(index===3)return;
  if(index===2){
   const m=stats?.memory;
   for(const [key,value] of [[tr('Модель','Model','型号'),data.device],[tr('Прошивка','Firmware','固件'),data.firmware],['Linux',data.kernel],[tr('Время работы','Uptime','运行时间'),seconds(stats?.uptime)],[tr('Доступно памяти','Available RAM','可用内存'),m?.available!=null?num(m.available/1048576)+' / '+num(m.total/1048576)+' MiB':'—'],[tr('Нагрузка','Load average','平均负载'),stats?.load?.map(x=>(x/65536).toFixed(2)).join('  /  ')||'—']])panel.append(make('div','v-fact',[make('span','',key),make('b','',value)]));
   return;
  }
  if(index===1){
   for(const a of aps)panel.append(make('div','v-network',[ico('wifi'),make('b','',a.name),make('span','',a.band),make('span','',tr('Канал ','Channel ','信道 ')+a.channel),make('span','',a.size+' '+tr('подкл.','online','已连接'))]));
   if(!aps.length)panel.append(make('p','',unknown));
   if(wifiUrl)panel.append(link(tr('Настроить Wi-Fi','Configure Wi-Fi','配置 Wi-Fi')+' →',wifiUrl,'v-config'));
   return;
  }
  const term=filter.value.trim().toLowerCase();
  const rows=stations.filter(s=>[s.name,s.ip,s.mac,s.ssid].join(' ').toLowerCase().includes(term));
  if(!rows.length){panel.append(make('p','v-empty',busy?'…':!available?unknown:tr('Нет подключённых устройств по этому запросу','No matching devices','未找到设备')));return}
  const head=make('div','v-line v-label');
  for(const n of [tr('Устройство','Device','设备'),tr('IP-адрес','IP address','IP 地址'),tr('Сеть','Network','网络'),tr('Сигнал','Signal','信号'),tr('Время в сети','Online for','在线时间')])head.append(make('span','',n));
  panel.append(head);
  for(const s of rows){
   const key=/book|laptop|desktop|pc/i.test(s.name)?'laptop':/iphone|phone|redmi|galaxy|ipad|pixel/i.test(s.name)?'phone':/tv|xbox|playstation/i.test(s.name)?'screen':'chip';
   const bars=make('i','v-bars'),db=s.signal;
   for(let i=0;i<4;i++)bars.append(make('i',Number.isFinite(db)&&db>=[-100,-78,-66,-55][i]?'v-lit':''));
   const sig=make('span','v-sig',[bars,Number.isFinite(db)?db+' dBm':'—']);
   const device=make('span','v-dev',[ico(key),make('span','',[make('b','',s.name||s.mac),make('small','',s.ip)])]);
   const row=make('div','v-line',[device,make('span','v-ip',s.ip),make('span','v-ssid',[s.ssid,make('small','',s.band)]),sig,make('span','v-time',seconds(s.age))]);
   const keyId=s.mac+'/'+s.ssid+'/'+s.band;
   const extras=make('div','v-detail'),toggle=btn(device,()=>{});
   toggle.className='v-device-button';toggle.dataset.station=keyId;
   toggle.setAttribute('aria-label',tr('Сведения об устройстве','Device information','设备信息')+' '+(s.name||s.mac));
   toggle.append(ico('go'));row.prepend(toggle);
   for(const [k,v] of [['MAC',s.mac],['IP',s.ip],[tr('Время в сети','Online for','在线时间'),seconds(s.age)],['RX',num(s.rx/1000)+' '+rate],['TX',num(s.tx/1000)+' '+rate]]){
    extras.append(make('div','',[make('small','',k),make('b','',v)]));
   }
   const expand=open=>{toggle.setAttribute('aria-expanded',String(open));extras.hidden=!open};
   expand(openId===keyId);
   toggle.onclick=()=>{
    if(!extras.hidden){openId=null;expand(false);return}
    for(const other of panel.querySelectorAll('.v-device-button[aria-expanded=true]')){
     other.setAttribute('aria-expanded','false');other.closest('.v-line').nextElementSibling.hidden=true;
    }
    openId=keyId;expand(true);
   };
   panel.append(row,extras);
   if(keep===keyId)toggle.focus({preventScroll:true});
  }
 }
 async function refresh(){
  if(busy||!host.isConnected)return;
  busy=true;reload.disabled=true;
  const safe=f=>Promise.resolve().then(f).catch(()=>null);
  try{
   await safe(()=>network.flushCache());
   const [v4,v6,wifi,hosts,sys]=await Promise.all([safe(()=>network.getWANNetworks()),safe(()=>network.getWAN6Networks()),safe(()=>network.getWifiNetworks()),safe(()=>network.getHostHints()),safe(()=>systemInfo())]);
   const wan=[...(v4||[]),...(v6||[])].find(x=>x.isUp());
   const dev=wan?.getL3Device()?.getName();
   const proto=wan?.getProtocol?.()||'WAN';
   status.textContent=wan?tr('WAN подключён','WAN connected','WAN 已连接')+'  ·  '+(proto==='pppoe'?'PPPoE':proto.toUpperCase()):(v4&&v6?tr('WAN отключён','WAN disconnected','WAN 已断开'):unknown);
   status.classList.toggle('v-off',!wan);stats=sys;
   const nets=(wifi||[]).filter(x=>x.isUp()&&x.getMode()==='ap');
   const [assoc,raw]=await Promise.all([Promise.all(nets.map(n=>safe(()=>n.getAssocList()))),dev?safe(()=>bandwidth('interface',dev)):null]);
   const next=[];aps=[];available=!!wifi&&assoc.every(Array.isArray);
   nets.forEach((a,i)=>{
    const f=Number(a.getFrequency()),name=a.getSSID()||'Wi-Fi',band=f>0?(f>=5.925?'6':f>=4?'5':'2.4')+' '+tr('ГГц','GHz','GHz'):'—';
    aps.push({name,band,channel:a.getChannel()||'—',size:assoc[i]?.length??'—'});
    for(const p of assoc[i]||[]){
     const mac=String(p.mac||'').toUpperCase();
     next.push({name:hosts?.getHostnameByMACAddr(mac)||'',mac,ip:hosts?.getIPAddrByMACAddr(mac)||'—',ssid:name,band,signal:p.signal,age:p.connected_time,rx:p.rx?.rate,tx:p.tx?.rate});
    }
   });
   stations=next;count.textContent=available?String(new Set(next.map(p=>p.mac)).size):'—';
   samples=[];
   for(let i=1;i<(raw?.length||0);i++){
    const a=raw[i-1],b=raw[i],dt=b[0]-a[0];
    if(dt<=0)continue;
    const pair=[1,3].map(k=>8*(b[k]-a[k])/dt/1e6);
    if(pair.every(v=>Number.isFinite(v)&&v>=0)&&Number.isFinite(+b[0]))samples.push([+b[0],...pair]);else samples=[];
   }
   draw();
  }finally{busy=false;reload.disabled=false;show()}
 }
 select(0);refresh();poll.add(refresh,8);
}
return baseclass.extend({__init__(){ui.menu.load().then(nav)}});

})();

start(menu,null, "volna");