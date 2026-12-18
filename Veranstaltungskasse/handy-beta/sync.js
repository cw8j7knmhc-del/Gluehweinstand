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
function mount(host){
 var d=w.document,root=host.root,c=null,engine,pairing=false;
 function el(tag,text){var n=d.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
 function add(parent,n){parent.appendChild(n);return n;}
 function button(text){var b=el('button',text);b.type='button';b.className='wide';return b;}
 var panel=el('div');panel.style.borderTop='1px solid currentColor';panel.style.marginTop='16px';panel.style.paddingTop='12px';
 add(panel,el('h3','Cloud-Verbindung – BETA'));add(panel,el('p','Einmaliger sechsstelliger Code aus der Beta-Live-Auswertung. Keine langen Schlüssel nötig. Diese Kasse überträgt ausschließlich Testdaten.'));
 var field=el('input');field.type='text';field.inputMode='numeric';field.pattern='[0-9]{6}';field.maxLength=6;field.autocomplete='off';field.placeholder='6-stelliger Code';field.style.width='100%';field.style.fontSize='18px';field.style.minHeight='44px';add(panel,field);
 var enable=add(panel,button('Gerät verbinden')),pause=add(panel,button('Synchronisierung pausieren')),send=add(panel,button('Erneut synchronisieren'));
 var status=add(panel,el('p','Cloud nicht eingerichtet')),note=add(panel,el('p','')),idline=add(panel,el('p',''));
 var link=add(panel,el('a','Beta-Live-Auswertung öffnen'));link.href='../cloud-live-beta.html';link.target='_blank';link.rel='noopener noreferrer';
 add(panel,el('p','Die Kasse speichert Verkäufe unabhängig vom Internet. Bei unterbrochener Verbindung bleiben sie lokal erhalten. In den normalen Testmodus der Kasse nicht wechseln: Dort werden absichtlich keine Verkäufe gespeichert.'));
 add(root,panel);
 function controls(){enable.textContent=c?(c.enabled?'Gerät verbunden':'Synchronisierung fortsetzen'):'Gerät verbinden';enable.disabled=pairing||!!(c&&c.enabled);field.hidden=!!c;field.disabled=pairing||!!c;pause.disabled=pairing||!c||!c.enabled;send.disabled=pairing||!c||!c.enabled;idline.textContent=c?'Geräte-ID '+c.id:'';}
 var indicator=add(d.getElementById('offline').parentNode,el('small','Cloud aus'));indicator.style.fontSize='12px';indicator.setAttribute('role','status');
 function show(v){indicator.textContent=v.state==='ready'?'Cloud ✓':v.state==='syncing'?'Cloud …':v.state==='offline'?'Cloud offline':v.state==='disabled'?'Cloud aus':'Cloud prüfen';status.textContent=v.message+' · '+v.pending+' Vorgang/Vorgänge offen'+(v.missing?' · '+v.missing+' fehlen lokal':'')+(v.missingDays?' · '+v.missingDays+' Tage fehlen':'')+(v.blocked?' · '+v.blocked+' blockiert':'')+(v.lastUpload?' · letzte Übertragung: '+new Date(v.lastUpload).toLocaleString():'');controls();}
 engine=w.VKDelta.create({now:function(){return Date.now();},online:function(){return w.navigator.onLine!==false;},snapshot:host.snapshot,checkHistory:host.checkHistory,checkAudit:host.checkAudit,request:xhr,status:show});
 if(host.onCommit)host.onCommit(function(){engine.wake();});
 function save(next){var raw=JSON.stringify(next);w.localStorage.setItem(KEY,raw);if(w.localStorage.getItem(KEY)!==raw)throw Error('Cloud-Anmeldung nicht lokal gespeichert');c=next;engine.configure(c);controls();engine.wake();}
 function read(){var raw=w.localStorage.getItem(KEY),v=raw?JSON.parse(raw):null;if(v&&!cfgOK(v))throw Error('Ungültige Testkonfiguration');c=v;engine.configure(c);controls();}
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
 send.onclick=function(){engine.retry();note.textContent='Erneuter Versuch vorgemerkt.';};
 function tick(){try{engine.tick();}catch(e){status.textContent='Cloud-Fehler; Kasse bleibt lokal.';indicator.textContent='Cloud prüfen';}}
 w.setInterval(tick,3000);w.addEventListener('online',function(){engine.retry();},false);
 w.addEventListener('storage',function(e){if(e.key===KEY||e.key===null){try{read();}catch(ignore){c=null;engine.configure(null);controls();}}},false);
 controls();w.setTimeout(tick,100);
}
w.VKCloud={group:group,createEngine:createEngine,mount:mount};
}(window));
