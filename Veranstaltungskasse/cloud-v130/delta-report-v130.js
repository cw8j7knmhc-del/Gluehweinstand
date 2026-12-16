/* Read-only delta report adapter: consistent day versions and owner validation.
   ES5, no browser APIs required. The dashboard supplies authenticated requests. */
(function(w){
'use strict';
function map(){return Object.create(null);}
function own(m,k){return Object.prototype.hasOwnProperty.call(m,k);}
function integer(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0;}
function merge(day,mode,base,delta){
 var rows=map(),owners=map(),devices=map(),history=[],auditIds=map();
 function take(r,isDelta){
  if(!r||typeof r.id!=='string'||typeof r.device!=='string'||!r.record||r.record.id!==r.id||r.record.day!==day||!integer(r.revision)||!Array.isArray(r.record.audit))throw Error('Ungültiger Cloud-Vorgang');
  var actual=r.device.indexOf('beta-')===0?'beta':r.device.indexOf('test-')===0?'test':'production';if(mode!==actual)throw Error('Beta-/Test-/Produktivdaten vermischt');
  if(own(owners,r.id)&&owners[r.id]!==r.device)throw Error('Vorgang mehreren Kassen zugeordnet');
  if(isDelta&&r.revision<1||!isDelta&&r.revision!==0)throw Error('Ungültige Vorgangsrevision');
  if(own(rows,r.id)&&(!isDelta||rows[r.id].revision!==0))throw Error('Doppelte Cloud-Vorgangs-ID');
  owners[r.id]=r.device;rows[r.id]=r;
 }
 base.forEach(function(r){take(r,false);});delta.forEach(function(r){take(r,true);});
 Object.keys(rows).sort().forEach(function(id){
  var x=rows[id],r=x.record;if(!own(devices,x.device))devices[x.device]={device:x.device,audit:[],count:0};
  if(r.archive){if(r.archive.id!==id||r.archive.date!==day)throw Error('Archivzuordnung ungültig');history.push(r.archive);devices[x.device].count++;}
  r.audit.forEach(function(a){if(!a||!a.before||a.before.id!==id||own(auditIds,a.id))throw Error('Korrekturprotokoll widersprüchlich');auditIds[a.id]=true;devices[x.device].audit.push(a);});
 });
 return {day:day,history:history,ownership:Object.keys(owners).map(function(id){return [id,owners[id]];}),devices:Object.keys(devices).map(function(k){return devices[k];}),conflictIds:[],duplicateIds:[]};
}
function loadDay(req,day,mode,cb){
 var base=[],delta=[],version=null,cursor='',pages=0,ended=false;
 function finish(err,result){if(ended)return;ended=true;cb(err,result);}
 function read(){
  if(++pages>2000)return finish('Seitenlimit erreicht – Bericht nicht vollständig');
  req('/v4/records?day='+encodeURIComponent(day)+'&mode='+mode+'&after='+encodeURIComponent(cursor),function(code,b){
   if(code!==200||!b||b.day!==day||!integer(b.version)||!Array.isArray(b.records))return finish('Cloud-Tag nicht vollständig abrufbar');
   if(b.version!==version)return finish('Daten während Auswertung geändert. Bitte neu laden.');
   for(var i=0;i<b.records.length;i++){if(!b.records[i]||typeof b.records[i].id!=='string'||b.records[i].id<=cursor)return finish('Ungültige Cloud-Seitenfolge');cursor=b.records[i].id;delta.push(b.records[i]);}
   if(b.next===null){try{var merged=merge(day,mode,base,delta);merged.version=version;finish(null,merged);}catch(e){finish(e.message);}return;}
   if(!b.records.length||b.next!==cursor)return finish('Ungültiger Cloud-Cursor');
   read();
  });
 }
 req('/v4/base?day='+encodeURIComponent(day)+'&mode='+mode,function(code,b){
  if(code!==200||!b||b.day!==day||!integer(b.version)||!Array.isArray(b.records))return finish('Alter Cloud-Stand nicht abrufbar');
  base=b.records;version=b.version;read();
 });
}
w.VKDeltaReport={merge:merge,loadDay:loadDay};
}(window));
