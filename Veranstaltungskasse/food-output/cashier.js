/* Optional production-only food export; no writes to the cash register's data or draft. ES5. */
(function(w,d){
'use strict';
var C=w.VKFoodCommon,KEY='veranstaltungskasse.food-output.v1',PAIR=KEY+'.pair';
function own(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
function isFood(p){return String(p.category||'').trim().toLowerCase()==='speisen';}
function selectedAt(s,t){var ids=[];(s.rules||[]).forEach(function(r){if(r.at<=t.timestamp)ids=r.ids;});return ids;}
function items(tx,ids){return (tx.items||[]).filter(function(p){return isFood(p)&&Array.isArray(ids)&&ids.indexOf(p.id)!==-1;}).map(function(p){return {name:p.name,qty:p.qty};});}
function project(s,snap){
 if(!s||snap.test)return false;
 var changed=false,present={},seen={},i,t,k,r,food,number,baseline=s.baseIds||[];
 for(i=0;i<snap.history.length;i++){
  t=snap.history[i];k='@'+t.id;present[k]=true;r=s.records[k];
  if(!r&&(t.profileId!==s.profileId||!t.timestamp||t.timestamp<s.started||baseline.indexOf(t.id)!==-1))continue;
  var ids=r?r.selected:selectedAt(s,t);food=items(t,ids);
  if(!r){
   if(!food.length)continue;
   var drec=snap.delivery&&snap.delivery.records&&snap.delivery.records[t.id];number=drec&&drec.number;
   if(typeof number!=='number'||number<1||Math.floor(number)!==number){s.issue='Bestellung '+t.id+' hat keine lokale Ausgabenummer. Bitte manuell melden.';changed=true;continue;}
   r={id:t.id,number:number,revision:1,acked:0,selected:ids.slice(),items:food,time:t.timestamp,cancelled:false,done:false,statusRevision:0,remoteRevision:0};
   s.records[k]=r;changed=true;
  }else if(food.length&&(JSON.stringify(r.items)!==JSON.stringify(food)||r.cancelled)){
   r.items=food;r.cancelled=false;r.revision++;r.done=false;changed=true;
  }else if(!food.length&&!r.cancelled){r.cancelled=true;r.revision++;r.done=false;changed=true;}
 }
 // Voids, not administrative history deletion, cancel an order already registered.
 for(i=0;i<snap.audit.length;i++){var a=snap.audit[i];if(a.kind==='void'&&a.before){k='@'+a.before.id;if(!present[k])seen[k]=true;}}
 Object.keys(s.records).forEach(function(key){var x=s.records[key];if(seen[key]&&!x.cancelled){x.cancelled=true;x.revision++;x.done=false;changed=true;}});
 return changed;
}
function mount(host){
 if(!C)return null;
 var s=null,raw='',err='',storageErr='',busy=false,connected=false,lastOK=0,nextTry=0,delay=3000,lastH=null,lastA=null,force=true,epoch=0;
 function el(t,v){var n=d.createElement(t);if(v!==undefined)n.textContent=v;return n;}
 function add(p,n){p.appendChild(n);return n;}
 function button(p,label){var b=add(p,el('button',label));b.type='button';b.className='wide';return b;}
 var box=el('div');box.id='foodExternalSettings';box.style.cssText='border-top:1px solid #999;padding-top:12px;margin:12px 0';
 add(box,el('h3','Externe Speisenausgabe'));add(box,el('p','Nur ausgewählte Artikel neuer, bezahlter Bestellungen werden übertragen. Keine Preise oder Altdaten.'));
 var endpoint=add(box,el('input'));endpoint.type='url';endpoint.value=C.base;endpoint.setAttribute('aria-label','Adresse der Speisenausgabe');endpoint.style.fontSize='15px';
 var code=add(box,el('input'));code.type='text';code.setAttribute('inputmode','numeric');code.setAttribute('aria-label','6-stelliger Verbindungscode');code.maxLength=6;code.placeholder='6-stelliger Kassencode';
 var pair=button(box,'Speisenkasse verbinden'),retry=button(box,'Übertragung erneut versuchen'),test=button(box,'Testauftrag an Küche senden'),disconnect=button(box,'Verbindung trennen');
 var choose=add(box,el('div'));add(choose,el('h4','Artikel für externe Ausgabe'));add(choose,el('p','Nur angehakte Artikel gehen an das Ausgabegerät. Alle anderen bleiben bei der lokalen Ausgabe.'));
 var choices=add(choose,el('div')),saveChoice=button(choose,'Auswahl speichern'),selectionNote=add(choose,el('p','')),choiceInputs=[],choiceSignature='';
 function selectedNow(){return s&&s.rules&&s.rules.length?s.rules[s.rules.length-1].ids:[];}
 function refreshChoices(snap){
  choose.style.display=s?'':'none';
  if(!s)return;
  var products=(snap.products||[]).filter(isFood),signature=JSON.stringify([products.map(function(p){return [p.id,p.name];}),selectedNow(),snap.profileId===s.profileId]);
  if(signature!==choiceSignature){choiceSignature=signature;choices.textContent='';choiceInputs=[];products.forEach(function(p){var lab=add(choices,el('label'));lab.style.cssText='display:flex;align-items:center;min-height:44px;gap:8px;cursor:pointer';var cb=add(lab,el('input'));cb.type='checkbox';cb.style.cssText='width:24px;height:24px;margin:0 10px 0 0';cb.checked=selectedNow().indexOf(p.id)!==-1;add(lab,el('span',p.name));choiceInputs.push({id:p.id,cb:cb});});}
  var disabled=snap.blocked||snap.profileId!==s.profileId||!!storageErr;
  saveChoice.disabled=disabled;choiceInputs.forEach(function(x){x.cb.disabled=disabled;});
  selectionNote.textContent=selectedNow().length?selectedNow().length+' Artikel ausgewählt. Änderungen gelten nur für neue Verkäufe.':'Keine Artikel ausgewählt – die externe Ausgabe ist für echte Bestellungen noch deaktiviert.';
 }
 var link=add(box,el('a','Speisenausgabe / Einrichtung öffnen'));link.href='../index.html';link.target='_blank';link.rel='noopener';link.style.display='block';link.style.margin='10px 0';
 var status=add(box,el('p','Nicht verbunden'));status.setAttribute('role','status');
 host.settings.appendChild(box);
 var badge=el('button','Küche');badge.type='button';badge.className='stock-mode-button hidden';badge.style.marginRight='6px';host.toolbar.insertBefore(badge,host.toolbar.firstChild);
 var warning=el('p','');warning.className='status error hidden';warning.setAttribute('role','status');host.toolbar.parentNode.insertBefore(warning,host.toolbar);
 function count(){if(!s)return 0;return Object.keys(s.records).filter(function(k){var r=s.records[k];return r.acked<r.revision;}).length;}
 function openCount(){if(!s)return 0;return Object.keys(s.records).filter(function(k){var r=s.records[k];return !r.cancelled&&!r.done;}).length;}
 function refresh(){
  var snap=host.read(),visible=!!s||snap.category==='speisen';
  box.style.display=visible?'':'none';
  endpoint.style.display=code.style.display=s?'none':'';
  pair.style.display=s?'none':'';
  retry.style.display=test.style.display=disconnect.style.display=s?'':'none';test.disabled=busy||!s||!!storageErr;
  refreshChoices(snap);pair.disabled=busy||snap.blocked||snap.category!=='speisen'||!!storageErr;
  var n=count(),live=connected&&Date.now()-lastOK<16000;
  var detail=storageErr||err||(s&&s.issue)||(!s?'Nicht verbunden. Zuerst 6-stelligen Kassencode erstellen.':live?'Küche verbunden':'Küche offline / Verbindung wird geprüft');
  status.textContent=detail+(s?' · '+n+' nicht übertragen · '+openCount()+' offen':'');
  if(s&&snap.category==='speisen'){
   badge.classList.remove('hidden');badge.textContent=n?'Küche: '+n+' ausständig':!selectedNow().length?'Küche: keine Artikel':live?'Küche ✓':'Küche offline';
   if(storageErr||err||s.issue||n&&!live){warning.classList.remove('hidden');warning.textContent=(storageErr||err||s.issue||'Küche offline: Bestellung manuell melden und bei späterer Anzeige nicht doppelt zubereiten.');}
   else warning.classList.add('hidden');
  }else{badge.classList.add('hidden');warning.classList.add('hidden');}
 }
 function save(){try{if((w.localStorage.getItem(KEY)||'')!==raw)throw Error('Speisenausgabe in anderer Kassenansicht geändert. Bitte neu öffnen.');var next=JSON.stringify(s);w.localStorage.setItem(KEY,next);if(w.localStorage.getItem(KEY)!==next)throw Error('Nicht gespeichert');raw=next;storageErr='';return true;}catch(e){storageErr='Speisenausgabe nicht gespeichert: '+e.message;refresh();return false;}}
 function load(){try{raw=w.localStorage.getItem(KEY)||'';s=raw?JSON.parse(raw):null;if(s&&(s.schema!==1||!s.records||!s.cred||!s.profileId||!Array.isArray(s.rules)))throw Error('Ungültige Ausgabekonfiguration');if(s)endpoint.value=s.base;}catch(e){s=null;storageErr='Ausgabekonfiguration nicht lesbar: '+e.message;}}
 function changed(){try{host.changed();}catch(e){}}
 function scan(){if(!s||storageErr)return;var snap=host.read();if(snap.test)return;if(!force&&snap.history===lastH&&snap.audit===lastA)return;var before=JSON.stringify(s);try{var projected=project(s,snap);if(projected&&!save())s=JSON.parse(before);else{lastH=snap.history;lastA=snap.audit;force=false;if(projected)changed();}}catch(e){s=JSON.parse(before);err='Bestellungen konnten nicht geprüft werden: '+e.message;}refresh();}
 function apply(o){if(!s||!o)return false;var r=s.records['@'+o.id];if(!r)return false;var old=JSON.stringify(r);r.acked=Math.max(r.acked,Math.min(o.revision,r.revision));if(o.revision===r.revision&&o.statusRevision>=r.statusRevision){r.done=!!o.done;r.statusRevision=o.statusRevision;r.remoteRevision=o.revision;}return JSON.stringify(r)!==old;}
 function call(method,path,body,cb){if(busy||!s)return;var e=epoch;busy=true;C.req(s.base,method,path,body,s.cred,function(code,v){if(e!==epoch)return;busy=false;if(code!==200||!v||!v.ok){connected=false;err=C.error(code,v);nextTry=Date.now()+delay;delay=Math.min(delay*2,60000);refresh();return;}connected=true;lastOK=Date.now();nextTry=0;delay=3000;err='';try{cb(v);}catch(x){err=x.message;connected=false;}refresh();});}
 function sync(){if(!s||storageErr||host.read().test)return;scan();if(busy||Date.now()<nextTry)return;if(w.navigator.onLine===false){connected=false;refresh();return;}
  var keys=Object.keys(s.records).filter(function(k){var r=s.records[k];return r.acked<r.revision;});
  if(keys.length){var r=s.records[keys[0]];var req={id:r.id,localNumber:r.number,revision:r.revision,items:r.items,time:r.time,cancelled:r.cancelled};call('POST','/orders',req,function(v){if(apply(v.order)){if(save())changed();}if(!storageErr)w.setTimeout(sync,0);});return;}
  call('GET','/orders?after='+s.cursor,null,function(v){var altered=false;v.orders.forEach(function(o){if(apply(o))altered=true;});if(v.cursor!==s.cursor){s.cursor=v.cursor;altered=true;}if(altered&&save())changed();if(v.more&&!storageErr)w.setTimeout(sync,0);});
 }
 function number(id){var r=s&&s.records['@'+id];return r&&!r.cancelled?s.prefix+'-'+r.number:null;}
 function view(id){var r=s&&s.records['@'+id];if(!r||r.cancelled)return null;return {number:number(id),selected:r.selected.slice(),items:r.items,done:r.done,pending:r.acked<r.revision||r.remoteRevision!==r.revision,available:connected&&Date.now()-lastOK<16000&&!busy&&!storageErr};}
 function mark(id,done){var r=s&&s.records['@'+id],v=view(id);if(!r||!v.available||v.pending){err='Küchenstatus momentan nicht änderbar – bitte manuell abstimmen.';refresh();return;}call('POST','/status',{device:s.cred.id,id:r.id,revision:r.revision,statusRevision:r.statusRevision,done:!!done},function(x){if(apply(x.order)&&save())changed();});}
 pair.onclick=function(){host.authorize(function(){
  var snap=host.read();if(s||busy||snap.blocked||snap.category!=='speisen'||!snap.profileId)return;
  var base,c=code.value.trim(),p;
  try{base=C.url(endpoint.value);if(!/^\d{6}$/.test(c))throw Error('6-stelligen Kassencode eingeben');p=JSON.parse(w.localStorage.getItem(PAIR)||'null');if(!p||p.base!==base){p={base:base,id:C.random(16),token:C.random(32)};w.localStorage.setItem(PAIR,JSON.stringify(p));}}catch(e){err=e.message;refresh();return;}
  busy=true;refresh();C.req(base,'POST','/pair',{code:c,id:p.id,token:p.token,role:'cashier',label:String(snap.label||'Speisenkasse').slice(0,40)},null,function(n,v){
   busy=false;if(n!==200||!v||!v.ok){err=C.error(n,v);refresh();return;}
   var now=host.read();if(now.blocked||now.category!=='speisen'||now.profileId!==snap.profileId){err='Erst offene Bestellung beenden und erneut verbinden.';refresh();return;}
   // Take the cutover only after successful pairing. Old sales never become kitchen orders.
   s={schema:1,base:base,cred:{id:p.id,token:p.token},prefix:v.device.prefix,session:v.device.session,profileId:now.profileId,started:new Date().toISOString(),baseIds:now.history.map(function(t){return t.id;}),records:{},rules:[],cursor:0,issue:''};
   if(!save()){s=null;refresh();return;}try{w.localStorage.removeItem(PAIR);}catch(ignore){}err='';force=true;connected=false;refresh();sync();
  });
 });};
 saveChoice.onclick=function(){host.authorize(function(){
  var snap=host.read();if(!s||snap.blocked||snap.profileId!==s.profileId||storageErr)return;
  scan();if(storageErr)return;var before=JSON.stringify(s),ids=choiceInputs.filter(function(x){return x.cb.checked;}).map(function(x){return x.id;});
  if(JSON.stringify(ids)===JSON.stringify(selectedNow()))return;
  s.rules.push({at:new Date().toISOString(),ids:ids});if(!save()){s=JSON.parse(before);return;}force=true;choiceSignature='';refresh();changed();
 });};
 retry.onclick=function(){err='';nextTry=0;force=true;sync();};
 test.onclick=function(){if(!s||busy||host.read().blocked)return;call('POST','/test',{},function(v){w.alert('Testauftrag '+v.number+' an Küche geschickt. Keine Buchung in der Kasse. Bitte am Monitor bestätigen.');});};
 disconnect.onclick=function(){host.authorize(function(){if(!s||host.read().blocked||count()||openCount()){err='Zuerst alle ausstehenden und offenen Küchenbestellungen abschließen.';refresh();return;}if(!w.confirm('Speisenausgabe auf diesem Gerät trennen? Künftige Verkäufe werden nicht mehr gesendet.'))return;try{if((w.localStorage.getItem(KEY)||'')!==raw)throw Error('Ausgabedaten geändert');w.localStorage.removeItem(KEY);raw='';s=null;epoch++;busy=false;connected=false;err='';changed();refresh();}catch(e){err=e.message;refresh();}});};
 badge.onclick=function(){host.openSettings();};
 load();refresh();
 w.setInterval(function(){try{sync();refresh();}catch(e){err='Speisenausgabe separat gestört';refresh();}},4000);
 w.addEventListener('online',function(){nextTry=0;sync();},false);
 w.addEventListener('storage',function(e){if(e.key===KEY&&e.newValue!==raw){storageErr='Andere Kassenansicht hat die Speisenausgabe geändert. Neu öffnen.';refresh();}},false);
 return {receipt:function(tx){try{scan();var n=number(tx.id);if(n)w.setTimeout(sync,0);return n;}catch(e){return null;}},number:number,view:view,mark:mark,refresh:refresh};
}
w.VKFoodOutput={mount:mount,project:project,items:items};
}(window,document));
