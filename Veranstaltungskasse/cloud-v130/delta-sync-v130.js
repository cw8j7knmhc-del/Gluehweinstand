/* V1.3.0 delta engine, ES5. Staged independently of productive checkout.
 * The local saved transaction and complete audit chain are the durable outbox.
 * No cloud code is allowed to write sales, drafts, or the local correction log.
 */
(function(w){
'use strict';
var TEST='2000-01-01';
function map(){return Object.create(null);}
function own(m,k){return Object.prototype.hasOwnProperty.call(m,k);}
function validDay(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s!==TEST;}
function int(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0;}
function records(history,audit){
 var r=map();
 function get(id,day){if(typeof id!=='string'||!id||id.length>200||!validDay(day))throw Error('Ungültiger Vorgang');if(!own(r,id))r[id]={schema:1,day:day,id:id,active:null,audit:[]};if(r[id].day!==day)throw Error('Vorgangs-ID in zwei Tagen');return r[id];}
 history.forEach(function(t){var x=get(t.id,t.date);if(x.active)throw Error('Doppelte Vorgangs-ID');x.active=t;});
 audit.forEach(function(a){var x=get(a.before.id,a.before.date);x.audit.push(a);});
 return r;
}
function canonical(r){var a=r.audit[r.audit.length-1],archived=!!a&&a.kind==='day-delete';return {schema:1,day:r.day,id:r.id,active:r.active,archive:archived?a.before:r.active,audit:r.audit,archived:archived};}
function create(o){
 var cfg=null,busy=false,epoch=0,registered=false,current=map(),acks=map(),blocked=map(),lastH=null,lastA=null,scanError='',nextAt=0,backoff=3000,heartbeatAt=0,lastHeartbeat='',lastUpload=null,lastError='',remoteDays=map(),remoteIds=map(),inventoryDone=false,inventoryCursor='';
 function now(){return o.now();}
 function configure(c){epoch++;cfg=c;busy=false;registered=false;current=map();acks=map();blocked=map();lastH=null;lastA=null;scanError='';nextAt=0;backoff=3000;heartbeatAt=0;lastHeartbeat='';lastUpload=null;lastError='';remoteDays=map();remoteIds=map();inventoryDone=false;inventoryCursor='';}
 function scan(s){if(s.history===lastH&&s.audit===lastA)return true;try{
  var next=records(o.checkHistory(s.history),o.checkAudit(s.audit)),n=map();
  Object.keys(next).forEach(function(k){n[k]={record:next[k],wire:JSON.stringify(canonical(next[k]))};});
  Object.keys(blocked).forEach(function(k){if(!n[k]||n[k].wire!==blocked[k].wire)delete blocked[k];});
  current=n;lastH=s.history;lastA=s.audit;scanError='';return true;
 }catch(e){scanError='Lokale Datenprüfung fehlgeschlagen: '+String(e.message||e);return false;}}
 function pending(){return Object.keys(current).filter(function(k){return !acks[k]||acks[k].wire!==current[k].wire;});}
 function missing(){return Object.keys(remoteIds).filter(function(k){return !own(current,k);});}
 function missingDays(){var days=map();Object.keys(current).forEach(function(k){days[current[k].record.day]=true;});return Object.keys(remoteDays).filter(function(k){return !days[k];});}
 function errorText(code,b){return b&&typeof b.error==='string'?b.error.slice(0,200):code?'HTTP '+code:'Verbindung unterbrochen';}
 function view(state,msg){try{o.status({state:state,message:msg||'',pending:pending().length,missing:missing().length,missingDays:missingDays().length,blocked:Object.keys(blocked).length,lastUpload:lastUpload,slot:cfg&&cfg.slot});}catch(ignore){}}
 function fail(code,b){lastError=errorText(code,b);nextAt=now()+backoff;backoff=Math.min(120000,backoff*2);view('error',lastError);}
 function success(){nextAt=0;backoff=3000;lastError='';}
 function req(method,path,body,cb){var e=epoch,done=false;busy=true;function finish(code,b){if(done)return;done=true;if(e!==epoch)return;busy=false;try{cb(code,b);}catch(err){fail(0,{error:'Antwortverarbeitung fehlgeschlagen'});}}try{o.request(cfg,method,path,body,finish);}catch(err){finish(0,null);}}
 function retry(){nextAt=0;backoff=3000;blocked=map();lastError='';heartbeatAt=0;}
 function snapshot(){try{return o.snapshot();}catch(e){return null;}}
 function tick(){
  if(!cfg||!cfg.enabled){view('disabled','Cloud pausiert. Lokal unverändert.');return;}
  if(busy)return;
  var s=snapshot();if(s)scan(s);
  if(!o.online()){view('offline','Offline – lokale Vorgänge bleiben erhalten.');return;}
  if(now()<nextAt){view('error',lastError||'Warte auf Wiederverbindung');return;}
  if(!registered){
   if(!s||scanError){view('paused',scanError||'Lokaler Speicher vorübergehend nicht bereit.');return;}
   req('POST','/v2/register',{label:s.label},function(code,b){
    if(code!==200||!b||b.ok!==true||b.slot!==cfg.slot||b.installation!==cfg.id||!Array.isArray(b.days))return fail(code,b);
    b.days.forEach(function(d){if(validDay(d))remoteDays[d]=true;});registered=true;success();heartbeatAt=0;
   });return;
  }
  if(!inventoryDone){
   if(!s||scanError){view('paused','Lokale Datenprüfung noch nicht bereit.');return;}
   view('syncing','Prüfe bestätigte Vorgänge …');
   req('GET','/v4/inventory?after='+encodeURIComponent(inventoryCursor),null,function(code,b){
    if(code!==200||!b||!Array.isArray(b.records))return fail(code,b);
    for(var i=0;i<b.records.length;i++){var r=b.records[i];if(!r||typeof r.id!=='string'||!r.id||!validDay(r.day)||!int(r.revision)||r.revision<1)return fail(0,{error:'Ungültige Cloud-Inventarliste'});remoteIds[r.id]=r.day;remoteDays[r.day]=true;}
    if(b.next===null)inventoryDone=true;else if(typeof b.next==='string'&&b.next>inventoryCursor)inventoryCursor=b.next;else return fail(0,{error:'Ungültiger Cloud-Cursor'});
    success();
   });return;
  }
  var list=pending(),state=!s?'paused':scanError||Object.keys(blocked).length||missing().length||missingDays().length?'error':list.length?'syncing':'ready';
  view(state,scanError||(!s?'Korrektur, Testmodus oder Speicherprüfung pausiert Übertragung.':state==='error'?'Nicht bestätigte oder fehlende Vorgänge – Cloud-Daten bleiben unverändert.':list.length?'Vorgänge werden nachgesendet.':'Alle lokalen Vorgänge bestätigt.'));
  // Only heartbeat transitions or every 45 seconds. Never poll for unchanged sales.
  if(now()>=heartbeatAt||state!==lastHeartbeat&&now()+42000>=heartbeatAt){
   var days=map();list.forEach(function(id){days[current[id].record.day]=true;});
   req('POST','/v2/heartbeat',{label:s?s.label:cfg.slot,state:state,pending:Object.keys(days).length},function(code,b){if(code!==200||!b||b.ok!==true)return fail(code,b);heartbeatAt=now()+45000;lastHeartbeat=state;success();});return;
  }
  if(!s||scanError)return;
  var id=list.filter(function(k){return !blocked[k]||blocked[k].wire!==current[k].wire;}).sort(function(a,b){return current[b].record.day.localeCompare(current[a].record.day)||a.localeCompare(b);})[0];
  if(!id)return;
  var item=current[id],r=item.record,wire=item.wire;
  function reject(code,b){delete acks[id];if(code===400||code===409||code===413){blocked[id]={wire:wire,message:errorText(code,b)};heartbeatAt=0;view('error',blocked[id].message);}else fail(code,b);}
  function submit(revision,legacyRevision){
   // A correction may start while a previous network request is outstanding.
   // Never send a stale version if the same local transaction changed meanwhile.
   var fresh=snapshot();if(!fresh||!scan(fresh)||!current[id]||current[id].wire!==wire)return;
   var p={schema:1,day:r.day,id:r.id,active:r.active,audit:r.audit,baseRevision:revision,legacyRevision:legacyRevision};
   req('POST','/v4/record',p,function(code,b){
    if(code!==200||!b||b.ok!==true||b.id!==id||!int(b.revision)||b.revision<1)return reject(code,b);
    acks[id]={wire:wire,revision:b.revision,legacyRevision:legacyRevision};remoteIds[id]=r.day;remoteDays[r.day]=true;delete blocked[id];lastUpload=new Date(now()).toISOString();success();
   });
  }
  var a=acks[id];
  if(a){submit(a.revision,a.legacyRevision);return;}
  req('GET','/v4/record?day='+encodeURIComponent(r.day)+'&id='+encodeURIComponent(id),null,function(code,b){
   if(code!==200||!b||!int(b.revision)||!int(b.legacyRevision))return reject(code,b);
   if(b.revision>0&&b.record&&JSON.stringify(b.record)===wire){acks[id]={wire:wire,revision:b.revision,legacyRevision:b.legacyRevision};remoteIds[id]=r.day;remoteDays[r.day]=true;success();return;}
   submit(b.revision,b.legacyRevision);
  });
 }
 // On uncertainty (lost ACK, server revision conflict) reread before retry.
 // This keeps an already accepted mutation idempotent on reconnect.
 function retrySafe(){Object.keys(blocked).forEach(function(id){delete acks[id];});retry();}
 return {configure:configure,tick:tick,retry:retrySafe};
}
w.VKDelta={records:records,canonical:canonical,create:create};
}(window));
