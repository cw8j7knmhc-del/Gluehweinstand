/* Separate production food output. Deploy as a NEW Worker with its own D1 (DB) and ADMIN_KEY secret. */
const ORIGIN = 'https://cw8j7knmhc-del.github.io';
const SCHEMA = [
 "CREATE TABLE IF NOT EXISTS food_sessions (id TEXT PRIMARY KEY, label TEXT NOT NULL, created TEXT NOT NULL, active INTEGER NOT NULL)",
 "CREATE UNIQUE INDEX IF NOT EXISTS food_one_active ON food_sessions(active) WHERE active=1",
 "CREATE TABLE IF NOT EXISTS food_codes (session TEXT NOT NULL, role TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(session,role))",
 "CREATE TABLE IF NOT EXISTS food_devices (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, session TEXT NOT NULL, role TEXT NOT NULL, hash TEXT NOT NULL, label TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS food_orders (session TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL, number TEXT NOT NULL, revision INTEGER NOT NULL, items TEXT NOT NULL, time TEXT NOT NULL, cancelled INTEGER NOT NULL, changed INTEGER NOT NULL, done INTEGER NOT NULL, status_rev INTEGER NOT NULL, PRIMARY KEY(session,device,id), UNIQUE(session,number))",
 "CREATE TABLE IF NOT EXISTS food_feed (seq INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL)",
 "CREATE INDEX IF NOT EXISTS food_feed_session ON food_feed(session,seq)",
 "CREATE INDEX IF NOT EXISTS food_feed_device ON food_feed(session,device,seq)",
 "CREATE TRIGGER IF NOT EXISTS food_insert AFTER INSERT ON food_orders BEGIN INSERT INTO food_feed(session,device,id) VALUES(NEW.session,NEW.device,NEW.id); END",
 "CREATE TRIGGER IF NOT EXISTS food_update AFTER UPDATE ON food_orders BEGIN INSERT INTO food_feed(session,device,id) VALUES(NEW.session,NEW.device,NEW.id); END"
];
const fail=(status,message)=>{throw {status,message};};
const ok=(b,msg='Ungültige Eingabe')=>{if(!b)fail(400,msg);};
const str=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const idOK=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const tokenOK=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const roleOK=v=>v==='cashier'||v==='monitor';
const now=()=>new Date().toISOString();
function eq(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
async function hash(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))).map(x=>x.toString(16).padStart(2,'0')).join('');}
function hex(bytes){return Array.from(crypto.getRandomValues(new Uint8Array(bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');}
function code(){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294000000);return String(n%1000000).padStart(6,'0');}
function auth(req){return (req.headers.get('Authorization')||'').replace(/^Bearer /,'');}
async function json(req){if(Number(req.headers.get('Content-Length')||0)>32768)fail(413,'Anfrage zu groß');const t=await req.text();if(t.length>32768)fail(413,'Anfrage zu groß');try{return JSON.parse(t);}catch{fail(400,'JSON ungültig');}}
function active(db){return db.prepare('SELECT id,label,created FROM food_sessions WHERE active=1').first();}
async function device(req,env){const id=req.headers.get('X-Device'),token=auth(req);if(!idOK(id)||!tokenOK(token))fail(401,'Gerät nicht angemeldet');const row=await env.DB.prepare('SELECT d.*,s.active FROM food_devices d JOIN food_sessions s ON s.id=d.session WHERE d.id=?').bind(id).first();if(!row||!eq(row.hash,await hash(token)))fail(401,'Gerät nicht angemeldet');if(!row.active)fail(409,'Speisenausgabe wurde beendet');return row;}
const info=d=>({id:d.id,session:d.session,role:d.role,prefix:'S'+d.seq,label:d.label});
function shape(row){return {id:row.id,device:row.device,number:row.number,test:row.id.indexOf('test-')===0,revision:row.revision,items:JSON.parse(row.items),time:row.time,cancelled:!!row.cancelled,changed:!!row.changed,done:!!row.done,statusRevision:row.status_rev};}
function response(data,status,req){const origin=req.headers.get('Origin');return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':origin===ORIGIN?ORIGIN:'null','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization,X-Device','Vary':'Origin'}});}
async function route(req,env){
 const u=new URL(req.url),p=u.pathname,m=req.method,db=env.DB;
 if(p==='/health'&&m==='GET')return {ok:true,service:'food-output-v1',configured:!!db&&!!env.ADMIN_KEY};
 if(!db||!env.ADMIN_KEY||env.ADMIN_KEY.length<16)fail(503,'DB oder ADMIN_KEY fehlt');
 if(p.startsWith('/admin/')){
  if(!eq(auth(req),env.ADMIN_KEY))fail(401,'Admin-Schlüssel ungültig');
  // Schema is created only on authenticated administration; no access to the existing Kassa database.
  await db.batch(SCHEMA.map(sql=>db.prepare(sql)));
  if(p==='/admin/session'&&m==='POST'){
   const v=await json(req);ok(v&&str(v.label,80),'Veranstaltungsname fehlt');
   let session=await active(db);
   if(!session){await db.prepare('INSERT OR IGNORE INTO food_sessions(id,label,created,active) VALUES(?,?,?,1)').bind(hex(16),v.label.trim(),now()).run();session=await active(db);}
   if(!session)fail(503,'Veranstaltung konnte nicht gestartet werden');
   const cashier=code(),monitor=code(),expires=Date.now()+10*60*1000;
   // Hash includes the secret and role; each code can be used once.
   await db.batch(await Promise.all([['cashier',cashier],['monitor',monitor]].map(async x=>db.prepare('INSERT INTO food_codes(session,role,hash,expires,attempts) VALUES(?,?,?,?,8) ON CONFLICT(session,role) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,attempts=8').bind(session.id,x[0],await hash(env.ADMIN_KEY+':'+session.id+':'+x[0]+':'+x[1]),expires))));
   return {ok:true,session,cashier,monitor,expires};
  }
  if(p==='/admin/close'&&m==='POST'){
   const v=await json(req);ok(v&&idOK(v.session));
   const r=await db.prepare('UPDATE food_sessions SET active=0 WHERE id=? AND active=1 AND NOT EXISTS(SELECT 1 FROM food_orders WHERE session=? AND cancelled=0 AND done=0)').bind(v.session,v.session).run();if(r.meta.changes!==1)fail(409,'Veranstaltung nicht aktiv oder offene Essensbestellungen vorhanden');return {ok:true};
  }
  fail(404,'Unbekannte Admin-Funktion');
 }
 if(p==='/pair'&&m==='POST'){
  const v=await json(req);ok(v&&idOK(v.id)&&tokenOK(v.token)&&roleOK(v.role)&&str(v.label,40)&&typeof v.code==='string'&&/^\d{6}$/.test(v.code));
  const h=await hash(v.token),existing=await db.prepare('SELECT d.*,s.active FROM food_devices d JOIN food_sessions s ON s.id=d.session WHERE d.id=?').bind(v.id).first();
  if(existing){if(existing.active&&existing.role===v.role&&eq(existing.hash,h))return {ok:true,device:info(existing)};fail(409,'Gerät bereits verbunden oder Sitzung beendet');}
  const session=await active(db);if(!session)fail(409,'Keine aktive Speisenausgabe');
  const ch=await hash(env.ADMIN_KEY+':'+session.id+':'+v.role+':'+v.code),t=Date.now();
  // Atomic insert + single-use code consumption, including retry after lost HTTP response.
  await db.batch([
   db.prepare('INSERT OR IGNORE INTO food_devices(id,session,role,hash,label) SELECT ?,?,?,?,? FROM food_codes WHERE session=? AND role=? AND hash=? AND expires>? AND attempts>0').bind(v.id,session.id,v.role,h,v.label.trim(),session.id,v.role,ch,t),
   db.prepare('UPDATE food_codes SET attempts=CASE WHEN EXISTS(SELECT 1 FROM food_devices WHERE id=? AND hash=? AND session=?) THEN 0 ELSE attempts-1 END WHERE session=? AND role=? AND expires>? AND attempts>0').bind(v.id,h,session.id,session.id,v.role,t)
  ]);
  const d=await db.prepare('SELECT * FROM food_devices WHERE id=?').bind(v.id).first();if(!d||!eq(d.hash,h))fail(403,'Code falsch, abgelaufen oder bereits verwendet');return {ok:true,device:info(d)};
 }
 const d=await device(req,env);
 if(p==='/test'&&m==='POST'){
  if(d.role!=='cashier')fail(403,'Nur Speisenkasse');
  const id='test-'+hex(12),number='TEST-S'+d.seq+'-'+id.slice(-6).toUpperCase();
  await db.prepare('INSERT INTO food_orders(session,device,id,number,revision,items,time,cancelled,changed,done,status_rev) VALUES(?,?,?,?,1,?,?,0,0,0,0)').bind(d.session,d.id,id,number,JSON.stringify([{name:'TEST – NICHT ZUBEREITEN',qty:1}]),now()).run();
  return {ok:true,number};
 }
 if(p==='/orders'&&m==='POST'){
  if(d.role!=='cashier')fail(403,'Nur Speisenkasse');
  const v=await json(req);ok(v&&str(v.id,200)&&integer(v.localNumber,1,1000000000)&&integer(v.revision,1,1000000000)&&typeof v.cancelled==='boolean'&&Array.isArray(v.items)&&v.items.length<=100&&str(v.time,50),'Bestellung ungültig');
  ok(v.items.every(x=>x&&str(x.name,40)&&integer(x.qty,1,1000000))&&v.items.length>0,'Artikel ungültig');
  const items=JSON.stringify(v.items.map(x=>({name:x.name,qty:x.qty}))),number='S'+d.seq+'-'+v.localNumber;
  const old=await db.prepare('SELECT * FROM food_orders WHERE session=? AND device=? AND id=?').bind(d.session,d.id,v.id).first();
  if(old){if(old.number!==number||old.revision>v.revision)fail(409,'Bestellnummer oder Revision stimmt nicht überein');
   if(old.revision===v.revision){if(old.items!==items||old.cancelled!==Number(v.cancelled))fail(409,'Bestellkonflikt');return {ok:true,order:shape(old)};}
   const r=await db.prepare('UPDATE food_orders SET revision=?,items=?,cancelled=?,changed=1,done=0,status_rev=status_rev+1 WHERE session=? AND device=? AND id=? AND revision=?').bind(v.revision,items,Number(v.cancelled),d.session,d.id,v.id,old.revision).run();if(r.meta.changes!==1)fail(409,'Bestellung wurde gleichzeitig verändert; erneut versuchen');
  }else{
   const r=await db.prepare('INSERT OR IGNORE INTO food_orders(session,device,id,number,revision,items,time,cancelled,changed,done,status_rev) SELECT ?,?,?,?,?,?,?,?,?,0,0 WHERE EXISTS(SELECT 1 FROM food_sessions WHERE id=? AND active=1)').bind(d.session,d.id,v.id,number,v.revision,items,v.time,Number(v.cancelled),Number(v.revision>1||v.cancelled),d.session).run();if(r.meta.changes!==1)fail(409,'Bestellnummer bereits vergeben oder Ausgabe beendet');
  }
  return {ok:true,order:shape(await db.prepare('SELECT * FROM food_orders WHERE session=? AND device=? AND id=?').bind(d.session,d.id,v.id).first())};
 }
 if(p==='/orders'&&m==='GET'){
  const after=Number(u.searchParams.get('after')||'0');ok(integer(after,0,Number.MAX_SAFE_INTEGER));
  const own=d.role==='cashier',sql='SELECT f.seq,o.* FROM food_feed f JOIN food_orders o ON o.session=f.session AND o.device=f.device AND o.id=f.id WHERE f.session=? AND f.seq>?'+(own?' AND f.device=?':'')+' ORDER BY f.seq LIMIT 101';
  const query=db.prepare(sql);const {results}=await (own?query.bind(d.session,after,d.id):query.bind(d.session,after)).all();const rows=results.slice(0,100);
  return {ok:true,session:d.session,orders:rows.map(shape),cursor:rows.length?rows[rows.length-1].seq:after,more:results.length>100};
 }
 if(p==='/status'&&m==='POST'){
  const v=await json(req);ok(v&&idOK(v.device)&&str(v.id,200)&&integer(v.revision,1,1000000000)&&integer(v.statusRevision,0,1000000000)&&typeof v.done==='boolean');
  if(d.role==='cashier'&&v.device!==d.id)fail(403,'Andere Kasse');
  const r=await db.prepare('UPDATE food_orders SET done=?,status_rev=status_rev+1 WHERE session=? AND device=? AND id=? AND revision=? AND status_rev=? AND cancelled=0 AND EXISTS(SELECT 1 FROM food_sessions WHERE id=? AND active=1)').bind(Number(v.done),d.session,v.device,v.id,v.revision,v.statusRevision,d.session).run();if(r.meta.changes!==1)fail(409,'Bestellung wurde geändert; bitte erneut prüfen');
  return {ok:true,order:shape(await db.prepare('SELECT * FROM food_orders WHERE session=? AND device=? AND id=?').bind(d.session,v.device,v.id).first())};
 }
 fail(404,'Unbekannte Funktion');
}
export default {async fetch(req,env){try{if(req.method==='OPTIONS')return response({},200,req);return response(await route(req,env),200,req);}catch(e){return response({ok:false,error:e.status?e.message:'Speisenausgabe vorübergehend nicht verfügbar'},e.status||500,req);}}};
