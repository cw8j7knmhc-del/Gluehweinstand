/* V1.3.0 – isolated optional cloud synchronization. ES5 / asynchronous XHR.
   No access to cash state setters, no changes to local sales, no synchronous network. */
(function(w){
'use strict';
var BASE='https://veranstaltungskasse-api.5fv4zn6svc.workers.dev',TEST='2000-01-01',KEY='veranstaltungskasse.beta130.cloud.config.v1',PENDING='veranstaltungskasse.beta130.cloud.pending.v1';
function map(){return Object.create(null);}
function own(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
function validSlot(s){return typeof s==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(s);}
function validKey(s){return typeof s==='string'&&s.length>=32&&/^[\x21-\x7e]+$/.test(s);}
function validId(s){return typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);}
function dateOK(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s!==TEST;}
function cfgOK(c){return c&&c.schema===1&&validId(c.id)&&c.slot==='beta-'+c.id&&/^[a-f0-9]{64}$/.test(c.key)&&typeof c.enabled==='boolean';}
function randomId(n){var b=new Uint8Array(n||16),s='',i;if(!w.crypto||!w.crypto.getRandomValues)throw Error('Sichere Gerätekennung nicht verfügbar');w.crypto.getRandomValues(b);for(i=0;i<b.length;i++)s+=('0'+b[i].toString(16)).slice(-2);return s;}
function group(h,a,label){
 var days=map(),out=map(),i,t,k;
 if(typeof label!=='string'||!label.trim()||label.length>40)throw Error('Gerätename ungültig');
 function entry(day){if(!dateOK(day))throw Error('Buchungsdatum ungültig oder reserviert');if(!own(days,day))days[day]={schema:1,day:day,label:label,history:[],audit:[]};return days[day];}
 for(i=0;i<h.length;i++){t=h[i];entry(t.date).history.push(t);}
 for(i=0;i<a.length;i++){t=a[i];entry(t.before.date).audit.push(t);}
 for(k in days)if(own(days,k))out[k]=JSON.stringify(days[k]);
 return out;
}
function xhr(c,method,path,body,cb){
 var x=new w.XMLHttpRequest(),done=false;function finish(code,b){if(done)return;done=true;cb(code,b);}
 try{x.open(method,BASE+path,true);x.timeout=12000;x.setRequestHeader('Authorization','Bearer '+c.key);x.setRequestHeader('X-Device',c.slot);x.setRequestHeader('X-Installation',c.id);
 if(body!==null)x.setRequestHeader('Content-Type','application/json');
 x.onload=function(){var b=null;try{b=JSON.parse(x.responseText);}catch(e){}finish(x.status,b);};
 x.onerror=x.ontimeout=x.onabort=function(){finish(0,null);};x.send(body===null?null:JSON.stringify(body));}catch(e){finish(0,null);}
}
function createEngine(o){
 var c=null,epoch=0,busy=false,registered=false,remote=map(),confirmed=map(),blocked=map(),bodies=map(),lastH=null,lastA=null,lastLabel='',scanError='',retryAt=0,delay=3000,heartbeatAt=0,lastHeartbeatState='',lastUpload=null,lastError='',errorCode=0;
 function now(){return o.now();}
 function cfg(v){epoch++;c=v;busy=false;registered=false;remote=map();confirmed=map();blocked=map();bodies=map();lastH=null;lastA=null;lastLabel='';scanError='';retryAt=0;delay=3000;heartbeatAt=0;lastHeartbeatState='';lastUpload=null;lastError='';errorCode=0;}
 function pending(){var a=Object.keys(bodies).filter(function(k){return confirmed[k]!==bodies[k];});Object.keys(remote).forEach(function(k){if(!own(bodies,k))a.push(k);});return a;}
 function problem(){return scanError||Object.keys(remote).some(function(k){return !own(bodies,k);})||Object.keys(blocked).some(function(k){return blocked[k]===bodies[k];});}
 function view(state,msg){try{o.status({state:state,message:msg||'',pending:pending().length,lastUpload:lastUpload,slot:c&&c.slot,id:c&&c.id});}catch(ignore){}}
 function request(method,path,body,cb){var e=epoch,finished=false;busy=true;function done(code,b){if(finished)return;finished=true;if(e!==epoch)return;busy=false;try{cb(code,b);}catch(err){failure(0,'Antwortverarbeitung fehlgeschlagen');}}try{o.request(c,method,path,body,done);}catch(err){done(0,null);}}
 function failure(code,msg){errorCode=code;lastError=msg||(code?'HTTP '+code:'Keine Verbindung');retryAt=now()+delay;delay=Math.min(60000,delay*2);view('error',lastError);}
 function success(){retryAt=0;delay=3000;lastError='';errorCode=0;}
 function scan(s){if(s.history===lastH&&s.audit===lastA&&s.label===lastLabel)return;try{
  var next=group(o.checkHistory(s.history),o.checkAudit(s.audit),s.label);
  Object.keys(blocked).forEach(function(k){if(blocked[k]!==next[k])delete blocked[k];});
  bodies=next;lastH=s.history;lastA=s.audit;lastLabel=s.label;scanError='';
 }catch(e){scanError='Lokale Datenprüfung fehlgeschlagen; kein Upload.';}}
 function errorMsg(code,b){return b&&typeof b.error==='string'?b.error.slice(0,200):(code?'HTTP '+code:'Keine Verbindung');}
 function retry(){retryAt=0;delay=3000;blocked=map();heartbeatAt=0;lastError='';}
 function tick(){
  if(!c||!c.enabled){view('disabled','Cloud deaktiviert. Lokale Kasse unverändert.');return;}
  if(busy)return;
  var s;try{s=o.snapshot();}catch(e){s=null;}
  if(s)scan(s);
  if(!o.online()){view('offline','Offline – lokale Verkäufe werden später nachgesendet.');return;}
  if(now()<retryAt){view('error',lastError||'Warte auf erneuten Versuch');return;}
  if(!registered){
   if(!s){view('paused','Synchronisierung vorübergehend pausiert.');return;}
   view('syncing','Gerät wird geprüft …');
   request('POST','/v2/register',{label:s.label},function(code,b){
    if(code!==200||!b||b.ok!==true||b.slot!==c.slot||b.installation!==c.id||!Array.isArray(b.days)||b.days.some(function(k){return !dateOK(k);}))return failure(code,errorMsg(code,b));
    remote=map();b.days.forEach(function(k){remote[k]=true;});registered=true;success();heartbeatAt=0;
   });return;
  }
  var list=pending(),state=!s?'paused':problem()?'error':list.length?'syncing':'ready';
  if(!s)view(state,'Testmodus, offene Korrektur oder lokaler Speicher nicht bereit.');
  else if(state==='error')view(state,scanError||'Nicht bestätigte Tage oder Datenkonflikt. Kein Überschreiben erzwungen.');
  else view(state,state==='ready'?'Alle lokalen Tage bestätigt.':'Verkaufsdaten werden übertragen …');
  var label=s?s.label:lastLabel||c.slot;
  if(now()>=heartbeatAt||(lastHeartbeatState!==state&&now()+27000>=heartbeatAt)){
   request('POST','/v2/heartbeat',{label:label,state:state,pending:list.length},function(code,b){
    if(code!==200||!b||b.ok!==true)return failure(code,errorMsg(code,b));
    heartbeatAt=now()+30000;lastHeartbeatState=state;success();
   });return;
  }
  if(!s||scanError)return;
  var day=list.sort().reverse().filter(function(k){return own(bodies,k)&&blocked[k]!==bodies[k];})[0];
  if(!day)return;
  var body=bodies[day];
  function reject(code,b){if(code===400||code===409||code===413){blocked[day]=body;heartbeatAt=0;view('error',day+': '+errorMsg(code,b));}else failure(code,errorMsg(code,b));}
  request('GET','/v1/device?day='+day,null,function(code,b){
   if(code!==200||!b||typeof b.revision!=='number'||b.revision<0||Math.floor(b.revision)!==b.revision)return reject(code,b);
   // Do not start a write if a correction/test/storage conflict began while reading.
   var current;try{current=o.snapshot();}catch(e){current=null;}
   if(!current||!c.enabled)return;
   var p=JSON.parse(body);p.baseRevision=b.revision;
   request('POST','/v1/snapshot',p,function(code,r){
    if(code!==200||!r||r.ok!==true||r.count!==p.history.length||typeof r.revision!=='number'||r.revision<1)return reject(code,r);
    confirmed[day]=body;remote[day]=true;delete blocked[day];lastUpload=new Date(now()).toISOString();success();heartbeatAt=0;
   });
  });
 }
 return {configure:cfg,tick:tick,retry:retry};
}
// cashierOutput: own orders only; durable station changes are separate from sales.
function cashierOutput(host,credentials,changed){
 var rootKey='vk.beta.cashier.output.v1.',slot='',event=null,maps={food:map(),drink:map()},cursors={food:0,drink:0},queue=map(),busy=false,turn=0,epoch=0,loaded=false,error='',supported=false,cacheRaw='';
 function key(id,kind){return kind+':'+id;}
 function restore(c){
  var next=c?c.slot:'';if(next===slot)return;
  slot=next;epoch++;busy=false;event=null;maps={food:map(),drink:map()};cursors={food:0,drink:0};queue=map();loaded=false;error='';supported=false;cacheRaw='';
  if(!slot)return;
  try{var raw=w.localStorage.getItem(rootKey+slot);cacheRaw=raw||'';if(raw){var x=JSON.parse(raw);event=x.event;queue=x.queue||map();maps=x.maps||maps;}loaded=true;}catch(e){error='Ausgabespeicher nicht lesbar';}
 }
 function save(){try{var raw=JSON.stringify({event:event,queue:queue,maps:maps});if(raw!==cacheRaw){if((w.localStorage.getItem(rootKey+slot)||'')!==cacheRaw)throw Error('Ausgabe in anderem Tab geändert');w.localStorage.setItem(rootKey+slot,raw);if(w.localStorage.getItem(rootKey+slot)!==raw)throw Error('Speicher');cacheRaw=raw;}error='';return true;}catch(e){error='Ausgabestatus nicht lokal speicherbar';return false;}}
 function signal(){try{changed();}catch(e){}}
 function get(id,kind,sig){var o=maps[kind][id],p=queue[key(id,kind)];return {number:o&&o.number,done:p&&!p.conflict&&p.signature===sig?p.done:o&&o.signature===sig&&!o.cancelled?o.done:false,pending:!!p,conflict:!!(p&&p.conflict)};}
 function visible(tx){return !!(event&&tx.date===event.day&&tx.timestamp>=event.starts_at)||!!(queue[key(tx.id,'food')]||queue[key(tx.id,'drink')]);}
 function number(id){var o=maps.food[id]||maps.drink[id];return o&&o.number;}
 function active(){return !!credentials();}
 function conflicts(){return Object.keys(queue).filter(function(k){return queue[k].conflict;});}
 function resolve(){var keys=conflicts();if(!keys.length||!w.confirm('Konfliktbehaftete Ausgabemeldungen verwerfen? Verkaufsdaten bleiben erhalten. Bitte tatsächliche Ausgabe am Monitor prüfen.'))return;var old=queue;queue=map();Object.keys(old).forEach(function(k){if(keys.indexOf(k)<0)queue[k]=old[k];});if(!save())queue=old;signal();}
 function pending(){return !!error||Object.keys(queue).length>0;}
 function message(){var n=Object.keys(queue).length;return error||(!event&&!n?'Keine aktive Cloud-Veranstaltung bekannt.': (n?n+' Ausgabestatus offen (lokal vorgemerkt).':!supported?'Ausgabe: Cloud-Verbindung wird geprüft.':'Ausgabe: zentraler Status dieses Geräts.'));}
 function set(id,kind,sig,done){
  var c=credentials();restore(c);if(!c||!c.enabled||!loaded)return false;
  var k=key(id,kind),old=queue[k],o=maps[kind][id];
  if(old&&old.conflict){if(!w.confirm('Alter Ausgabestatus ist nicht mehr sicher zuordenbar. Verwerfen und aktuellen Stand prüfen?'))return false;delete queue[k];if(!save()){queue[k]=old;return false;}signal();return true;}
  if(!event){w.alert('Noch keine aktive Cloud-Veranstaltung bekannt. Bitte verbinden.');return false;}
  if(old){w.alert('Ausgabestatus wartet bereits auf Cloud-Bestätigung.');return false;}
  var next={event:event.event_id,id:id,kind:kind,signature:sig,statusRevision:o?o.statusRevision:0,done:done,conflict:false};
  queue[k]=next;if(!save()){delete queue[k];signal();return false;}signal();return true;
 }
 function tick(){
  var c=credentials();restore(c);if(!c||!c.enabled||!loaded||busy||w.navigator.onLine===false)return;
  var s=host.snapshot();if(!s)return;
  var kind=turn++%2?'drink':'food',e=epoch;
  busy=true;xhr(c,'GET','/v5/output?station='+kind+'&event='+encodeURIComponent(event?event.event_id:'')+'&after='+cursors[kind],null,function(code,b){
   if(e!==epoch)return;busy=false;
   if(code!==200||!b||!Array.isArray(b.orders)){supported=false;return;}
   supported=true;
   var before=JSON.stringify({event:event,maps:maps,queue:queue});
   if(!b.event||!event||event.event_id!==b.event.event_id){maps={food:map(),drink:map()};cursors={food:0,drink:0};}
   event=b.event;
   if(b.reset)maps[kind]=map();
   b.orders.forEach(function(o){if(o.removed)delete maps[kind][o.id];else maps[kind][o.id]=o;});
   cursors[kind]=b.cursor;
   var send=null;
   Object.keys(queue).forEach(function(k){
    var p=queue[k],o=maps[p.kind][p.id];
    if(p.conflict)return;
    if(!event||p.event!==event.event_id||host.outputSignature(p.id,p.kind)!==p.signature){p.conflict=true;return;}
    if(p.kind!==kind||b.more||!o)return;
    if(o.signature!==p.signature)return; // wait for local sale correction to arrive
    if(o.cancelled){p.conflict=true;return;}
    if(o.done===p.done){delete queue[k];return;}
    if(o.statusRevision!==p.statusRevision){p.conflict=true;return;}
    if(!send)send={k:k,p:p,o:o};
   });
   if(before!==JSON.stringify({event:event,maps:maps,queue:queue})){save();signal();}
   if(!send||error)return;
   var p=send.p,o=send.o;
   busy=true;xhr(c,'POST','/v5/output?station='+p.kind,{event:p.event,id:p.id,recordRevision:o.recordRevision,statusRevision:p.statusRevision,signature:p.signature,done:p.done},function(http,r){
    if(e!==epoch)return;busy=false;
    // Keep intent until the next authoritative feed confirms it, including lost ACK.
    if(http===200&&r&&r.ok){turn=p.kind==='food'?0:1;}
   });
  });
 }
 return {conflicts:conflicts,resolve:resolve,get:get,visible:visible,number:number,active:active,pending:pending,message:message,set:set,tick:tick,restore:restore};
}

function mount(host){
 var d=w.document,root=host.root,c=null,engine,pairing=false;
 function el(tag,text){var n=d.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
 function add(parent,n){parent.appendChild(n);return n;}
 function button(text){var b=el('button',text);b.type='button';b.className='wide';return b;}
 var panel=el('div');panel.style.borderTop='1px solid currentColor';panel.style.marginTop='16px';panel.style.paddingTop='12px';
 add(panel,el('h3','Cloud-Verbindung – BETA'));add(panel,el('p','Einmaliger sechsstelliger Code aus der Beta-Live-Auswertung. Keine langen Schlüssel nötig. Diese Kasse überträgt ausschließlich Testdaten.'));
 var field=el('input');field.type='text';field.inputMode='numeric';field.pattern='[0-9]{6}';field.maxLength=6;field.autocomplete='off';field.placeholder='6-stelliger Code';field.style.width='100%';field.style.fontSize='18px';field.style.minHeight='44px';add(panel,field);
 var enable=add(panel,button('Gerät verbinden')),pause=add(panel,button('Synchronisierung pausieren')),send=add(panel,button('Erneut synchronisieren')),resolve=add(panel,button('Ausgabekonflikte prüfen'));resolve.hidden=true;
 var status=add(panel,el('p','Cloud nicht eingerichtet')),note=add(panel,el('p','')),idline=add(panel,el('p',''));
 var link=add(panel,el('a','Beta-Live-Auswertung öffnen'));link.href='../cloud-live-beta.html';link.target='_blank';link.rel='noopener noreferrer';
 add(panel,el('p','Die Kasse speichert Verkäufe unabhängig vom Internet. Bei unterbrochener Verbindung bleiben sie lokal erhalten. In den normalen Testmodus der Kasse nicht wechseln: Dort werden absichtlich keine Verkäufe gespeichert.'));
 add(root,panel);
 function controls(){enable.textContent=c?(c.enabled?'Gerät verbunden':'Synchronisierung fortsetzen'):'Gerät verbinden';enable.disabled=pairing||!!(c&&c.enabled);field.hidden=!!c;field.disabled=pairing||!!c;pause.disabled=pairing||!c||!c.enabled;send.disabled=pairing||!c||!c.enabled;idline.textContent=c?'Geräte-ID '+c.id:'';}
 var indicator=add(d.getElementById('offline').parentNode,el('small','Cloud aus'));indicator.style.fontSize='12px';indicator.setAttribute('role','status');
 function show(v){indicator.textContent=v.state==='ready'?'Cloud ✓':v.state==='syncing'?'Cloud …':v.state==='offline'?'Cloud offline':v.state==='disabled'?'Cloud aus':'Cloud prüfen';status.textContent=v.message+' · '+v.pending+' Vorgang/Vorgänge offen'+(v.missing?' · '+v.missing+' fehlen lokal':'')+(v.missingDays?' · '+v.missingDays+' Tage fehlen':'')+(v.blocked?' · '+v.blocked+' blockiert':'')+(v.lastUpload?' · letzte Übertragung: '+new Date(v.lastUpload).toLocaleString():'');controls();}
 var output=cashierOutput(host,function(){return c;},function(){resolve.hidden=!output.conflicts().length;if(host.outputChanged)host.outputChanged();engine.wake();});
 resolve.onclick=function(){output.resolve();};if(host.setOutput)host.setOutput(output);
 engine=w.VKDelta.create({now:function(){return Date.now();},online:function(){return w.navigator.onLine!==false;},snapshot:function(){var s=host.snapshot();if(s&&output.pending())s.checkoutOpen=true;return s;},checkHistory:host.checkHistory,checkAudit:host.checkAudit,request:xhr,status:show});
 if(host.onCommit)host.onCommit(function(){engine.wake();});
 function save(next){var raw=JSON.stringify(next);w.localStorage.setItem(KEY,raw);if(w.localStorage.getItem(KEY)!==raw)throw Error('Cloud-Anmeldung nicht lokal gespeichert');c=next;output.restore(c);engine.configure(c);controls();engine.wake();}
 function read(){var raw=w.localStorage.getItem(KEY),v=raw?JSON.parse(raw):null;if(v&&!cfgOK(v))throw Error('Ungültige Testkonfiguration');c=v;output.restore(c);resolve.hidden=!output.conflicts().length;engine.configure(c);controls();}
 try{read();}catch(e){note.textContent='Cloud-Konfiguration nicht lesbar; Kasse bleibt lokal.';controls();}
 field.oninput=function(){field.value=field.value.replace(/\D/g,'').slice(0,6);};
 enable.onclick=function(){if(pairing)return;try{
  if(c){save({schema:1,slot:c.slot,id:c.id,key:c.key,enabled:true});return;}
  var code=field.value.trim(),s=host.snapshot();if(!/^\d{6}$/.test(code))throw Error('Bitte sechs Ziffern eingeben.');if(!s)throw Error('Lokale Kasse noch nicht bereit. Korrektur/Testmodus beenden.');
  var raw=w.localStorage.getItem(PENDING),p=raw?JSON.parse(raw):null;
  if(!p||!validId(p.id)||!/^[a-f0-9]{64}$/.test(p.token)){p={id:randomId(16),token:randomId(32)};w.localStorage.setItem(PENDING,JSON.stringify(p));}
  if(w.localStorage.getItem(PENDING)!==JSON.stringify(p))throw Error('Gerätekennung nicht lokal gespeichert.');
  pairing=true;controls();field.value='';note.textContent='Gerät wird verbunden …';
  var x=new w.XMLHttpRequest(),done=false;function finish(code,b){if(done)return;done=true;pairing=false;try{
   if(code!==200||!b||b.ok!==true||b.slot!=='beta-'+p.id||b.installation!==p.id)throw Error(b&&b.error?b.error:'Verbindung fehlgeschlagen. Mit aktuellem Code erneut versuchen.');
   save({schema:1,slot:b.slot,id:p.id,key:p.token,enabled:true});w.localStorage.removeItem(PENDING);note.textContent='Verbunden. Alle Testverkäufe werden automatisch übertragen.';
  }catch(e){note.textContent=e.message;}controls();}
  x.open('POST',BASE+'/v3/pair',true);x.timeout=12000;x.setRequestHeader('Content-Type','application/json');x.onload=function(){var b=null;try{b=JSON.parse(x.responseText);}catch(e){}finish(x.status,b);};x.onerror=x.ontimeout=x.onabort=function(){finish(0,null);};x.send(JSON.stringify({code:code,id:p.id,token:p.token,label:s.label,mode:'beta'}));
 }catch(e){pairing=false;note.textContent=e.message;controls();}};
 pause.onclick=function(){try{if(c)save({schema:1,slot:c.slot,id:c.id,key:c.key,enabled:false});}catch(e){note.textContent=e.message;}};
 send.onclick=function(){engine.retry();output.tick();note.textContent='Erneuter Versuch vorgemerkt.';};
 function tick(){try{engine.tick();output.tick();}catch(e){status.textContent='Cloud-Fehler; Kasse bleibt lokal.';indicator.textContent='Cloud prüfen';}}
 w.setInterval(tick,3000);function resume(){engine.retry();engine.wake();output.tick();}w.addEventListener('online',resume,false);w.addEventListener('pageshow',resume,false);d.addEventListener('visibilitychange',function(){if(!d.hidden)resume();},false);
 w.addEventListener('storage',function(e){if(e.key===KEY||e.key===null){try{read();}catch(ignore){c=null;output.restore(null);engine.configure(null);controls();}}},false);
 controls();w.setTimeout(tick,100);
}
w.VKCloud={group:group,createEngine:createEngine,mount:mount,cashierOutput:cashierOutput};
}(window));

