// V1.3.0 cloud API prototype. Deploy only with D1 binding and secrets.
const ORIGIN = "https://cw8j7knmhc-del.github.io";
const MAX = 512 * 1024;
const TEST_DAY = "2000-01-01";
const INSTALL = /^[a-f0-9]{32}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SLOT = /^[a-zA-Z0-9_-]{1,40}$/;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const validDay = d => typeof d === "string" && DAY.test(d) && Number.isFinite(Date.parse(d)) && new Date(d+"T00:00:00Z").toISOString().slice(0,10) === d;
const int = (v, min=0) => Number.isSafeInteger(v) && v >= min;
const str = (v, max, empty=false) => typeof v==="string" && v.length<=max && (empty || v.trim().length>0);
const requireThat = (ok, message) => { if (!ok) fail(400,message); };
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function equalSecret(a,b) {
  if(typeof a!=="string" || typeof b!=="string" || b.length<32 || a.length!==b.length) return false;
  let v=0; for(let i=0;i<b.length;i++) v|=a.charCodeAt(i)^b.charCodeAt(i); return v===0;
}
async function credentials(req,env,admin) {
  const value = req.headers.get("Authorization") || "";
  const token = value.startsWith("Bearer ") ? value.slice(7) : "";
  if(admin) { if(!equalSecret(token,env.ADMIN_KEY)) fail(401,"Nicht autorisiert"); return; }
  const slot = req.headers.get("X-Device") || "";
  if(/^(dev|test|beta)-[a-f0-9]{32}$/.test(slot)){
    if(!/^[a-f0-9]{64}$/.test(token)||req.headers.get("X-Installation")!==slot.slice(slot.indexOf("-")+1))fail(401,"Nicht autorisiert");
    const row=await env.DB.prepare("SELECT token_hash,revoked FROM cloud_credentials WHERE slot=?").bind(slot).first();
    if(!row||row.revoked||!equalSecret(await digest(token),row.token_hash))fail(401,"Nicht autorisiert");
    return slot;
  }
  if(/^(bf|bd)-/.test(slot))fail(403,"Ausgabegerät hat keine Kassenberechtigung");
  let keys;
  try { keys=JSON.parse(env.DEVICE_KEYS || "{}"); } catch { fail(503,"Konfiguration fehlt"); }
  if(!SLOT.test(slot) || !keys || !Object.prototype.hasOwnProperty.call(keys,slot) ||
     !equalSecret(token,keys[slot])) fail(401,"Nicht autorisiert");
  return slot;
}
async function digest(s){
  const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
}
async function codeHash(code,env){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.ADMIN_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const b=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("vk-pair:"+code));
  return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
}
function newCode(){const a=new Uint32Array(1);do{crypto.getRandomValues(a);}while(a[0]>=4294000000);return String(a[0]%1000000).padStart(6,"0");}
function modeOf(u){const m=u.searchParams.get("mode")||"production";requireThat(m==="production"||m==="test"||m==="beta","Unbekannter Modus");return m;}
async function readJson(req) {
  if(!(req.headers.get("Content-Type")||"").toLowerCase().startsWith("application/json")) fail(415,"JSON erforderlich");
  if(Number(req.headers.get("Content-Length"))>MAX) fail(413,"Tagesexport zu groß");
  if(!req.body) fail(400,"Leere Anfrage");
  const reader=req.body.getReader(), chunks=[]; let n=0;
  while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX){await reader.cancel();fail(413,"Tagesexport zu groß");}chunks.push(value);}
  const bytes=new Uint8Array(n);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail(400,"Ungültiges JSON");}
}
function sale(t, day) {
  requireThat(t && str(t.id,200) && t.date===day && validDay(t.calendarDate) &&
    str(t.localTime,20,true) && str(t.timestamp,50,true) && str(t.device,40) &&
    str(t.profileId,100,true) && str(t.profileName,40,true) &&
    Array.isArray(t.items) && t.items.length<=500, "Ungültiger Vorgang");
  const ids=new Set();let sum=0;
  for(const p of t.items){
    requireThat(p && str(p.id,101) && !ids.has(p.id) && str(p.name,40) && str(p.category,100,true) &&
      int(p.qty,1) && int(p.price), "Ungültige Verkaufsposition");
    ids.add(p.id);let qty=p.qty, revenue=p.qty*p.price;
    if(p.promos!==undefined){
      requireThat(Array.isArray(p.promos) && p.promos.length>0 && int(p.normalQty),"Ungültige Aktion");
      qty=p.normalQty;revenue=qty*p.price;
      for(const a of p.promos){
        requireThat(a && int(a.count,1) && int(a.units,1) && int(a.price),"Ungültige Aktionsposition");
        qty+=a.count*a.units;revenue+=a.count*a.price;
      }
      requireThat(qty===p.qty && revenue===p.revenue,"Aktionsbeträge stimmen nicht");
    }
    requireThat(int(revenue),"Ungültiger Positionsbetrag");sum+=revenue;
  }
  requireThat(["out","back","deposit","drinkSum","tip","cash","change"].every(k=>int(t[k])) &&
    Number.isSafeInteger(t.total) && int(sum) && t.drinkSum===sum &&
    Number.isSafeInteger((t.out-t.back)*t.deposit) &&
    t.total===sum+(t.out-t.back)*t.deposit+t.tip &&
    t.cash-t.change===t.total && (t.total>0 || t.cash===0),"Vorgangsbeträge stimmen nicht");
}
function payload(p, day) {
  requireThat(p && p.schema===1 && p.day===day && validDay(day) &&
    int(p.baseRevision) && Array.isArray(p.history) && Array.isArray(p.audit) &&
    p.history.length<=10000 && p.audit.length<=10000 && str(p.label,40),"Ungültiger Tagesexport");
  const ids=new Set(),aids=new Set();
  for(const t of p.history){sale(t,day);requireThat(!ids.has(t.id),"Doppelter Vorgang im Export");ids.add(t.id);}
  for(const a of p.audit){
    requireThat(a && str(a.id,200) && !aids.has(a.id) && str(a.at,50) &&
      str(a.reason,200,true) && ["open","correct","void","cancel","day-delete"].includes(a.kind),
      "Ungültiger Protokolleintrag");
    aids.add(a.id);sale(a.before,day);
    if(a.kind==="correct" || a.kind==="cancel"){sale(a.after,day);requireThat(a.before.id===a.after.id,"Korrekturbezug ungültig");}
    else requireThat(a.after===null || a.after===undefined,"Korrekturbezug ungültig");
  }
  // Completed correction chains must agree with the final active snapshot.
  const final=new Map(),active=new Map(p.history.map(t=>[t.id,t]));
  for(const a of p.audit){
    const id=a.before.id,previous=final.get(id);
    if(previous && previous.kind!=="open"){
      requireThat(previous.after&&same(previous.after,a.before),"Korrekturkette widersprüchlich");
    }
    if(previous&&previous.kind==="open")requireThat(same(previous.before,a.before),"Korrekturbezug widersprüchlich");
    final.set(id,a);
  }
  for(const [id,a] of final){
    requireThat(a.kind!=="open","Offene Korrektur – Upload pausiert");
    requireThat(a.after?same(a.after,active.get(id)):!active.has(id),"Aktiver Verkauf widerspricht Korrekturprotokoll");
  }
  return {schema:1,day,label:p.label,history:p.history,audit:p.audit};
}
function protect(old,next) {
  const audits=new Map(next.audit.map(a=>[a.id,a]));
  for(const a of old.audit) if(!audits.has(a.id) || !same(audits.get(a.id),a)) fail(409,"Korrekturprotokoll fehlt oder wurde verändert");
  const beforeAudit=new Set(old.audit.map(a=>a.id));
  const recent=next.audit.filter(a=>!beforeAudit.has(a.id));
  const byId=new Map(next.history.map(t=>[t.id,t]));
  for(const t of old.history){
    let current=byId.get(t.id);
    if(same(t,current))continue;
    const changes=recent.filter(a=>a.before.id===t.id);
    let expected=t;
    for(const a of changes){
      if(a.kind==="open")continue;
      if(!same(expected,a.before)) fail(409,"Korrektur passt nicht zum Cloud-Stand");
      expected=a.after || undefined;
    }
    if(!same(expected,current))fail(409,"Verkauf fehlt oder wurde ohne passende Korrektur geändert");
  }
}
function merge(rows){
  const found=new Map(),owners=new Map(),conflicts=new Set(),duplicates=new Set();
  function own(id,device){if(owners.has(id)&&owners.get(id)!==device){duplicates.add(id);conflicts.add(id);}else owners.set(id,device);}
  for(const row of rows){
    const p=JSON.parse(row.payload);
    for(const a of p.audit)own(a.before.id,row.device);
    for(const t of p.history){
      own(t.id,row.device);
      if(found.has(t.id)){duplicates.add(t.id);conflicts.add(t.id);}
      else found.set(t.id,t);
    }
  }
  return {history: conflicts.size ? null : Array.from(found.values()),duplicateIds:Array.from(duplicates),conflictIds:Array.from(conflicts),ownership:Array.from(owners.entries())};
}

// Incremental record model. A local day-delete archives the last valid sale,
// whereas an explicit void removes its revenue. No physical deletion.
function recordOf(day,id,active,audit){
  requireThat(validDay(day)&&day!==TEST_DAY&&str(id,200)&&Array.isArray(audit)&&audit.length<=10000,"Vorgang ungültig");
  requireThat(active===null||active&&active.id===id,"Vorgangs-ID stimmt nicht");
  requireThat(audit.every(a=>a&&a.before&&a.before.id===id),"Korrektur gehört zu anderem Vorgang");
  const p=payload({schema:1,day,label:"Delta",baseRevision:0,history:active?[active]:[],audit},day);
  requireThat(p.history.length||p.audit.length,"Leerer Vorgang");
  const last=p.audit[p.audit.length-1];
  const archived=!!last&&last.kind==="day-delete";
  return {schema:1,day,id,active,archive:archived?last.before:active,audit,archived};
}
function recordsOf(p){
  const groups=new Map();
  function get(id){if(!groups.has(id))groups.set(id,{active:null,audit:[]});return groups.get(id);}
  for(const t of p.history)get(t.id).active=t;
  for(const a of p.audit)get(a.before.id).audit.push(a);
  return Array.from(groups,([id,r])=>recordOf(p.day,id,r.active,r.audit));
}
function protectRecord(old,next){
  if(!old)return;
  requireThat(old.id===next.id&&old.day===next.day,"Vorgangsbezug geändert");
  if(same(old,next))return;
  if(old.archived)fail(409,"Archivierter Vorgang bleibt unverändert");
  if(old.audit.length>next.audit.length||!old.audit.every((a,i)=>same(a,next.audit[i])))fail(409,"Korrekturprotokoll fehlt oder wurde verändert");
  let expected=old.active;
  for(const a of next.audit.slice(old.audit.length)){
    if(!expected||!same(expected,a.before))fail(409,"Korrektur passt nicht zum bestätigten Stand");
    if(a.kind!=="open")expected=a.after||null;
  }
  if(!same(expected,next.active))fail(409,"Vorgang wurde ohne passende Korrektur geändert");
}

async function installation(req,env,slot) {
  const id=req.headers.get("X-Installation")||"";
  if(!INSTALL.test(id))fail(403,"Gerät nicht registriert");
  const row=await env.DB.prepare("SELECT installation FROM cloud_devices WHERE slot=?").bind(slot).first();
  if(!row||row.installation!==id)fail(409,"Kassenschlüssel ist einem anderen Gerät zugeordnet");
  return id;
}

async function monitorCredentials(req,env){
  const slot=req.headers.get("X-Device")||"",id=req.headers.get("X-Installation")||"",token=(req.headers.get("Authorization")||"").replace(/^Bearer /,"");
  if(!/^(bf|bd)-[a-f0-9]{32}$/.test(slot)||id!==slot.slice(3)||!/^[a-f0-9]{64}$/.test(token))fail(401,"Ausgabegerät nicht angemeldet");
  const row=await env.DB.prepare("SELECT token_hash,revoked FROM cloud_credentials WHERE slot=?").bind(slot).first();
  if(!row||row.revoked||!equalSecret(await digest(token),row.token_hash))fail(401,"Ausgabegerät nicht autorisiert");
  return slot.startsWith("bf-")?"food":"drink";
}
async function outputAccess(req,env,u){
  const requested=u.searchParams.get("station");
  if(requested!==null){
    requireThat(requested==="food"||requested==="drink","Ausgabe ungültig");
    const slot=await credentials(req,env,false);
    if(!slot.startsWith("beta-"))fail(403,"Nur Beta-Kassen");
    await installation(req,env,slot);
    return {station:requested,slot};
  }
  return {station:await monitorCredentials(req,env),slot:""};
}
function stationItems(tx,station){
  if(!tx)return [];
  const cat=station==="food"?"speisen":"getränke";
  return tx.items.filter(p=>p.category.trim().toLowerCase()===cat).map(p=>({id:p.id,name:p.name,qty:p.qty})).sort((a,b)=>a.id.localeCompare(b.id));
}
function outputProjection(record,station){
  const items=stationItems(record.archive,station);
  let previous=[],changed=false,lastChange='';
  for(const a of record.audit){
    const before=stationItems(a.before,station);
    if(before.length)previous=before;
    if((a.kind==="correct"||a.kind==="void")&&!same(before,stationItems(a.after,station))){changed=true;lastChange=a.id;}
  }
  if(!items.length&&!previous.length)return null;
  const cancelled=!items.length;
  return {items:(cancelled?previous:items).map(p=>({name:p.name,qty:p.qty})),signature:JSON.stringify([items,lastChange]),cancelled,changed:changed||cancelled};
}
function outputOrder(row,station){
  const record=JSON.parse(row.payload),p=outputProjection(record,station);
  if(!p)return {id:row.id,removed:true};
  const tx=record.archive||record.audit[0].before;
  return {id:row.id,number:"B-"+row.number,reference:row.id.split("-").slice(-1)[0].slice(-12).toUpperCase(),device:tx.device,time:tx.localTime,timestamp:tx.timestamp,items:p.items,cancelled:p.cancelled,changed:p.changed,done:!p.cancelled&&row.signature===p.signature&&row.done===1,recordRevision:row.record_revision,statusRevision:row.status_revision||0,signature:p.signature};
}


// Close only the event the admin reviewed. Reuse the monitor's exact
// projection, including the signature of the latest station change.
// MAX(seq) is advanced by the existing order and output status triggers.
const EVENT_SEQ="SELECT COALESCE(MAX(seq),0) AS seq FROM cloud_beta_feed WHERE event_id=?";
const UNSETTLED_KASSEN=`SELECT COALESCE(d.label,c.label) AS label
 FROM cloud_credentials c LEFT JOIN cloud_devices d ON d.slot=c.slot
 WHERE c.slot LIKE 'beta-%' AND c.revoked=0
 AND (c.created_at>=? OR d.last_seen>=? OR EXISTS(
  SELECT 1 FROM cloud_beta_order_number n JOIN cloud_records r ON r.id=n.id
  WHERE n.event_id=? AND r.device=c.slot))
 AND (d.slot IS NULL OR d.state<>'ready' OR d.pending<>0 OR d.last_seen<? OR d.last_seen<?)`;
function cashierArgs(event){
  return [event.starts_at,event.starts_at,event.event_id,event.starts_at,new Date(Date.now()-75000).toISOString()];
}
async function checkClose(env,eventId){
  const event=await env.DB.prepare("SELECT event_id,starts_at FROM cloud_beta_event WHERE event_id=? AND state='active'").bind(eventId).first();
  if(!event)fail(409,"Veranstaltung nicht mehr aktiv");
  const {seq}=await env.DB.prepare(EVENT_SEQ).bind(eventId).first();
  let after=0,food=0,drink=0,orders=0;
  const examples=[];
  for(;;){
    const {results}=await env.DB.prepare(`SELECT n.number,r.payload,
      f.done AS food_done,f.signature AS food_signature,
      d.done AS drink_done,d.signature AS drink_signature
      FROM cloud_beta_order_number n
      LEFT JOIN cloud_records r ON r.id=n.id
      LEFT JOIN cloud_beta_output_status f ON f.event_id=n.event_id AND f.id=n.id AND f.station='food'
      LEFT JOIN cloud_beta_output_status d ON d.event_id=n.event_id AND d.id=n.id AND d.station='drink'
      WHERE n.event_id=? AND n.number>? ORDER BY n.number LIMIT 100`).bind(eventId,after).all();
    for(const row of results){
      if(!row.payload||row.number<=after)fail(409,"Bestellungen nicht vollständig prüfbar.");
      after=row.number;
      const rec=JSON.parse(row.payload);
      let open=false;
      for(const station of ["food","drink"]){
        const p=outputProjection(rec,station);
        if(!p||p.cancelled||(row[station+"_done"]===1&&row[station+"_signature"]===p.signature))continue;
        if(station==="food")food++;else drink++;
        open=true;
      }
      if(open){orders++;if(examples.length<6)examples.push("B-"+row.number);}
    }
    if(results.length<100)break;
  }
  if(food||drink)fail(409,"Abschluss gesperrt. Offen an der Speisenausgabe: "+food+", an der Getränkeausgabe: "+drink+". Bitte "+examples.join(", ")+(orders>6?" und weitere Aufträge":"")+" prüfen.");
  const blocked=await env.DB.prepare(UNSETTLED_KASSEN+" LIMIT 1").bind(...cashierArgs(event)).first();
  if(blocked)fail(409,"Abschluss gesperrt. "+blocked.label+" hat noch keinen aktuellen, vollständigen Stand gemeldet. Bitte Kassa öffnen, offene Vorgänge beenden und synchronisieren.");
  return {event,seq};
}

const DELTA_DDL=[
  "CREATE TABLE IF NOT EXISTS cloud_records (id TEXT PRIMARY KEY, device TEXT NOT NULL, day TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1), legacy_revision INTEGER NOT NULL CHECK(legacy_revision>=0), payload TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS cloud_records_device_day ON cloud_records(device,day)",
  "CREATE INDEX IF NOT EXISTS cloud_records_day ON cloud_records(day)",
  "CREATE TRIGGER IF NOT EXISTS cloud_records_guard BEFORE INSERT ON cloud_records BEGIN SELECT CASE WHEN EXISTS (SELECT 1 FROM cloud_tx_owners WHERE id=NEW.id AND (device<>NEW.device OR day<>NEW.day)) THEN RAISE(ABORT,'CLOUD_DUPLICATE_OWNER') END; SELECT CASE WHEN COALESCE((SELECT revision FROM snapshots WHERE device=NEW.device AND day=NEW.day),0)<>NEW.legacy_revision THEN RAISE(ABORT,'CLOUD_LEGACY_CHANGED') END; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_records_owner AFTER INSERT ON cloud_records BEGIN INSERT OR IGNORE INTO cloud_tx_owners(id,device,day) VALUES(NEW.id,NEW.device,NEW.day); END",
  "CREATE TRIGGER IF NOT EXISTS cloud_records_immutable BEFORE UPDATE ON cloud_records WHEN OLD.id<>NEW.id OR OLD.device<>NEW.device OR OLD.day<>NEW.day OR NEW.revision<>OLD.revision+1 OR OLD.legacy_revision<>NEW.legacy_revision BEGIN SELECT RAISE(ABORT,'CLOUD_RECORD_IMMUTABLE'); END",
  "CREATE TRIGGER IF NOT EXISTS cloud_records_no_delete BEFORE DELETE ON cloud_records BEGIN SELECT RAISE(ABORT,'CLOUD_RECORD_IMMUTABLE'); END",
  "CREATE TRIGGER IF NOT EXISTS cloud_snapshot_delta_guard_update BEFORE UPDATE ON snapshots WHEN EXISTS (SELECT 1 FROM cloud_records WHERE device=OLD.device AND day=OLD.day) BEGIN SELECT RAISE(ABORT,'CLOUD_DELTA_ACTIVE'); END",
  "CREATE TRIGGER IF NOT EXISTS cloud_snapshot_delta_guard_insert BEFORE INSERT ON snapshots WHEN EXISTS (SELECT 1 FROM cloud_records WHERE device=NEW.device AND day=NEW.day) BEGIN SELECT RAISE(ABORT,'CLOUD_DELTA_ACTIVE'); END",
  "CREATE TABLE IF NOT EXISTS cloud_day_state (day TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('test','production','beta')), version INTEGER NOT NULL CHECK(version>=0), PRIMARY KEY(day,mode))",
  "CREATE TRIGGER IF NOT EXISTS cloud_day_record_insert AFTER INSERT ON cloud_records BEGIN INSERT INTO cloud_day_state(day,mode,version) VALUES(NEW.day,CASE WHEN NEW.device LIKE 'beta-%' THEN 'beta' WHEN NEW.device LIKE 'test-%' THEN 'test' ELSE 'production' END,1) ON CONFLICT(day,mode) DO UPDATE SET version=version+1; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_day_record_update AFTER UPDATE ON cloud_records BEGIN INSERT INTO cloud_day_state(day,mode,version) VALUES(NEW.day,CASE WHEN NEW.device LIKE 'beta-%' THEN 'beta' WHEN NEW.device LIKE 'test-%' THEN 'test' ELSE 'production' END,1) ON CONFLICT(day,mode) DO UPDATE SET version=version+1; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_day_snapshot_insert AFTER INSERT ON snapshots WHEN NEW.day<>'2000-01-01' BEGIN INSERT INTO cloud_day_state(day,mode,version) VALUES(NEW.day,CASE WHEN NEW.device LIKE 'beta-%' THEN 'beta' WHEN NEW.device LIKE 'test-%' THEN 'test' ELSE 'production' END,1) ON CONFLICT(day,mode) DO UPDATE SET version=version+1; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_day_snapshot_update AFTER UPDATE ON snapshots WHEN NEW.day<>'2000-01-01' BEGIN INSERT INTO cloud_day_state(day,mode,version) VALUES(NEW.day,CASE WHEN NEW.device LIKE 'beta-%' THEN 'beta' WHEN NEW.device LIKE 'test-%' THEN 'test' ELSE 'production' END,1) ON CONFLICT(day,mode) DO UPDATE SET version=version+1; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_snapshot_no_delete BEFORE DELETE ON snapshots WHEN OLD.day<>'2000-01-01' BEGIN SELECT RAISE(ABORT,'CLOUD_ARCHIVE_IMMUTABLE'); END",
  "INSERT OR IGNORE INTO cloud_day_state(day,mode,version) SELECT day,CASE WHEN device LIKE 'beta-%' THEN 'beta' WHEN device LIKE 'test-%' THEN 'test' ELSE 'production' END,1 FROM snapshots WHERE day<>'2000-01-01' UNION SELECT day,CASE WHEN device LIKE 'beta-%' THEN 'beta' WHEN device LIKE 'test-%' THEN 'test' ELSE 'production' END,1 FROM cloud_records",
  "CREATE TABLE IF NOT EXISTS cloud_beta_event (event_id TEXT PRIMARY KEY, day TEXT NOT NULL, starts_at TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('active','closed')))",
  "CREATE UNIQUE INDEX IF NOT EXISTS cloud_beta_one_active ON cloud_beta_event(state) WHERE state='active'",
  "CREATE TABLE IF NOT EXISTS cloud_beta_order_number (number INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, id TEXT NOT NULL, UNIQUE(event_id,id))",
  "CREATE TABLE IF NOT EXISTS cloud_beta_output_status (event_id TEXT NOT NULL, id TEXT NOT NULL, station TEXT NOT NULL CHECK(station IN ('food','drink')), signature TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1), done INTEGER NOT NULL CHECK(done IN (0,1)), updated_at TEXT NOT NULL, PRIMARY KEY(event_id,id,station))",
  "CREATE TABLE IF NOT EXISTS cloud_beta_feed (seq INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, id TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS cloud_beta_feed_event ON cloud_beta_feed(event_id,seq)",
  "CREATE TRIGGER IF NOT EXISTS cloud_beta_order_insert AFTER INSERT ON cloud_records BEGIN INSERT OR IGNORE INTO cloud_beta_order_number(event_id,id) SELECT e.event_id,NEW.id FROM cloud_beta_event e WHERE e.state='active' AND e.day=NEW.day AND NEW.device LIKE 'beta-%' AND COALESCE(json_extract(NEW.payload,'$.archive.timestamp'),json_extract(NEW.payload,'$.audit[0].before.timestamp'),'')>=e.starts_at; INSERT INTO cloud_beta_feed(event_id,id) SELECT e.event_id,NEW.id FROM cloud_beta_event e WHERE e.state='active' AND e.day=NEW.day AND NEW.device LIKE 'beta-%' AND COALESCE(json_extract(NEW.payload,'$.archive.timestamp'),json_extract(NEW.payload,'$.audit[0].before.timestamp'),'')>=e.starts_at; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_beta_order_update AFTER UPDATE ON cloud_records BEGIN INSERT OR IGNORE INTO cloud_beta_order_number(event_id,id) SELECT e.event_id,NEW.id FROM cloud_beta_event e WHERE e.state='active' AND e.day=NEW.day AND NEW.device LIKE 'beta-%' AND COALESCE(json_extract(NEW.payload,'$.archive.timestamp'),json_extract(NEW.payload,'$.audit[0].before.timestamp'),'')>=e.starts_at; INSERT INTO cloud_beta_feed(event_id,id) SELECT e.event_id,NEW.id FROM cloud_beta_event e WHERE e.state='active' AND e.day=NEW.day AND NEW.device LIKE 'beta-%' AND COALESCE(json_extract(NEW.payload,'$.archive.timestamp'),json_extract(NEW.payload,'$.audit[0].before.timestamp'),'')>=e.starts_at; END",
  "CREATE TRIGGER IF NOT EXISTS cloud_beta_status_insert AFTER INSERT ON cloud_beta_output_status BEGIN INSERT INTO cloud_beta_feed(event_id,id) VALUES(NEW.event_id,NEW.id); END",
  "CREATE TRIGGER IF NOT EXISTS cloud_beta_status_update AFTER UPDATE ON cloud_beta_output_status BEGIN INSERT INTO cloud_beta_feed(event_id,id) VALUES(NEW.event_id,NEW.id); END"
];
async function route(req,env){
  const u=new URL(req.url),path=u.pathname;
  if(req.method==="GET" && path==="/health") {
    await env.DB.prepare("SELECT 1 AS ok").first();
    return {ok:true,api:2,pairing:1,delta:1,beta:1,output:1,guardedClose:1,inventoryProof:1,cashierOutput:1};
  }

  // v4 is staged only: dashboards must use the delta read API before deployment.

  if(path==="/v5/event" && req.method==="GET"){
    await credentials(req,env,true);
    const event=await env.DB.prepare("SELECT event_id,day,starts_at,state FROM cloud_beta_event WHERE state='active'").first();
    return {event};
  }
  if(path==="/v5/event" && req.method==="POST"){
    await credentials(req,env,true);
    const p=await readJson(req);requireThat(p&&validDay(p.day)&&p.day!==TEST_DAY,"Veranstaltungstag ungültig");
    const id=crypto.randomUUID(),at=new Date().toISOString();
    try{
      const r=await env.DB.prepare("INSERT INTO cloud_beta_event(event_id,day,starts_at,state) VALUES(?,?,?,'active')").bind(id,p.day,at).run();
      if(r.meta.changes!==1)fail(409,"Veranstaltung konnte nicht begonnen werden");
    }catch(e){if(e.status)throw e;fail(409,"Es ist bereits eine Beta-Veranstaltung aktiv");}
    return {ok:true,event:{event_id:id,day:p.day,starts_at:at,state:"active"}};
  }

  if(path==="/v5/event-check" && req.method==="GET"){
    await credentials(req,env,true);
    const id=u.searchParams.get("event");
    requireThat(str(id,64),"Veranstaltung ungültig");
    const {seq}=await checkClose(env,id);
    return {ok:true,event:id,seq};
  }
  // Old dashboards must pass the same server-side checks as the new UI.
  if((path==="/v5/event-close"||path==="/v5/event-close-checked") && req.method==="POST"){
    await credentials(req,env,true);
    const p=await readJson(req);
    requireThat(p&&str(p.event,64),"Veranstaltung ungültig");
    const {event,seq}=await checkClose(env,p.event);
    if(path==="/v5/event-close-checked"&&p.checkedSeq!==seq)fail(409,"Bestellungen wurden inzwischen geändert. Bitte nochmals prüfen.");
    const r=await env.DB.prepare("UPDATE cloud_beta_event SET state='closed' WHERE event_id=? AND state='active' AND ("+EVENT_SEQ+")=? AND NOT EXISTS ("+UNSETTLED_KASSEN+")")
      .bind(p.event,p.event,seq,...cashierArgs(event)).run();
    if(r.meta.changes!==1)fail(409,"Veranstaltung, Kassen- oder Ausgabestand geändert. Bitte nochmals prüfen.");
    return {ok:true};
  }
  if(path==="/v5/output" && req.method==="GET"){
    const {station,slot}=await outputAccess(req,env,u),clientEvent=u.searchParams.get("event")||"",after=Number(u.searchParams.get("after")||"0");
    requireThat(int(after)&&str(clientEvent,64,true),"Ausgabe-Cursor ungültig");
    const event=await env.DB.prepare("SELECT event_id,day,starts_at FROM cloud_beta_event WHERE state='active'").first();
    if(!event)return {event:null,orders:[],cursor:0,more:false,serverTime:new Date().toISOString()};
    const reset=clientEvent!==event.event_id,cursor=reset?0:after;
    // Feed is append-only. Every changed sale/status creates one entry in the same DB transaction.
    const {results}=await env.DB.prepare("SELECT f.seq,f.id,n.number,r.revision AS record_revision,r.payload,s.signature,s.revision AS status_revision,s.done FROM cloud_beta_feed f JOIN cloud_beta_order_number n ON n.event_id=f.event_id AND n.id=f.id JOIN cloud_records r ON r.id=f.id LEFT JOIN cloud_beta_output_status s ON s.event_id=f.event_id AND s.id=f.id AND s.station=? WHERE f.event_id=? AND f.seq>? AND (?='' OR r.device=?) ORDER BY f.seq LIMIT 101").bind(station,event.event_id,cursor,slot,slot).all();
    const page=results.slice(0,100);
    return {event,reset,orders:page.map(r=>outputOrder(r,station)),cursor:page.length?page[page.length-1].seq:cursor,more:results.length>100,serverTime:new Date().toISOString()};
  }
  if(path==="/v5/output" && req.method==="POST"){
    const {station,slot}=await outputAccess(req,env,u),p=await readJson(req);
    requireThat(p&&str(p.event,64)&&str(p.id,200)&&int(p.recordRevision,1)&&int(p.statusRevision)&&typeof p.done==="boolean","Ausgabestatus ungültig");
    const row=await env.DB.prepare("SELECT r.id,r.revision AS record_revision,r.payload,s.signature,s.revision AS status_revision,s.done FROM cloud_beta_order_number n JOIN cloud_beta_event e ON e.event_id=n.event_id AND e.state='active' JOIN cloud_records r ON r.id=n.id LEFT JOIN cloud_beta_output_status s ON s.event_id=n.event_id AND s.id=n.id AND s.station=? WHERE n.event_id=? AND n.id=? AND (?='' OR r.device=?)").bind(station,p.event,p.id,slot,slot).first();
    if(!row||row.record_revision!==p.recordRevision)fail(409,"Bestellung geändert oder Veranstaltung beendet. Neu laden.");
    const q=outputProjection(JSON.parse(row.payload),station);
    if(!q||q.cancelled)fail(409,"Bestellung storniert oder für diese Ausgabe nicht vorhanden");
    if(slot&&p.signature!==q.signature)fail(409,"Bestellinhalt geändert. Bitte prüfen.");
    if((row.status_revision||0)!==p.statusRevision){
      if(row.signature===q.signature&&row.done===(p.done?1:0))return {ok:true,unchanged:true};
      fail(409,"Ausgabestatus bereits geändert. Neu laden.");
    }
    const at=new Date().toISOString();
    // Atomic compare-and-swap checks event state AND sale revision AND output revision.
    const r=await env.DB.prepare("INSERT INTO cloud_beta_output_status(event_id,id,station,signature,revision,done,updated_at) SELECT ?,?,?,?,1,?,? WHERE EXISTS(SELECT 1 FROM cloud_beta_event WHERE event_id=? AND state='active') AND EXISTS(SELECT 1 FROM cloud_records WHERE id=? AND revision=?) AND COALESCE((SELECT revision FROM cloud_beta_output_status WHERE event_id=? AND id=? AND station=?),0)=? ON CONFLICT(event_id,id,station) DO UPDATE SET signature=excluded.signature,revision=cloud_beta_output_status.revision+1,done=excluded.done,updated_at=excluded.updated_at WHERE cloud_beta_output_status.revision=?").bind(p.event,p.id,station,q.signature,p.done?1:0,at,p.event,p.id,p.recordRevision,p.event,p.id,station,p.statusRevision,p.statusRevision).run();
    if(r.meta.changes!==1)fail(409,"Bestellung oder Ausgabestatus inzwischen geändert. Neu laden.");
    return {ok:true};
  }

  if(path==="/v4/setup" && req.method==="POST"){
    await credentials(req,env,true);
    await env.DB.batch(DELTA_DDL.map(sql=>env.DB.prepare(sql)));
    return {ok:true,delta:1};
  }
  if(path==="/v4/record" && req.method==="POST"){
    const slot=await credentials(req,env,false);if(!slot.startsWith("beta-"))fail(403,"Einzelvorgänge nur in der Beta freigegeben");await installation(req,env,slot);
    const p=await readJson(req);
    requireThat(p&&p.schema===1&&int(p.baseRevision)&&int(p.legacyRevision),"Revision ungültig");
    const next=recordOf(p.day,p.id,p.active,p.audit),body=JSON.stringify(next);
    const row=await env.DB.prepare("SELECT device,day,revision,legacy_revision,payload FROM cloud_records WHERE id=?").bind(next.id).first();
    if(row&&(row.device!==slot||row.day!==next.day))fail(409,"Vorgang gehört zu einem anderen Gerät oder Tag");
    if(row&&row.payload===body)return {ok:true,id:next.id,revision:row.revision,unchanged:true};
    if(p.baseRevision!==(row?row.revision:0))fail(409,"Vorgangsrevision geändert");
    let old=row?JSON.parse(row.payload):null;
    let legacyRevision=row?row.legacy_revision:0;
    if(!row){
      const legacy=await env.DB.prepare("SELECT revision,payload FROM snapshots WHERE device=? AND day=?").bind(slot,next.day).first();
      legacyRevision=legacy?legacy.revision:0;
      if(p.legacyRevision!==legacyRevision)fail(409,"Alter Tagesstand geändert");
      if(legacy){const q=JSON.parse(legacy.payload);const tx=q.history.find(t=>t.id===next.id)||null,audit=q.audit.filter(a=>a.before.id===next.id);if(tx||audit.length)old=recordOf(next.day,next.id,tx,audit);}
    }
    protectRecord(old,next);
    const at=new Date().toISOString();
    let result;
    try{
      result=row?await env.DB.prepare("UPDATE cloud_records SET revision=revision+1,payload=?,updated_at=? WHERE id=? AND device=? AND day=? AND revision=?").bind(body,at,next.id,slot,next.day,row.revision).run():
        await env.DB.prepare("INSERT OR IGNORE INTO cloud_records(id,device,day,revision,legacy_revision,payload,updated_at) VALUES(?,?,?,1,?,?,?)").bind(next.id,slot,next.day,legacyRevision,body,at).run();
    }catch(e){if(/CLOUD_(DUPLICATE_OWNER|LEGACY_CHANGED|RECORD_IMMUTABLE)/.test(String(e&&e.message||e)))fail(409,"Vorgangs- oder Geräte-Konflikt");throw e;}
    if(result.meta.changes!==1)fail(409,"Gleichzeitige Änderung; Upload nicht übernommen");
    return {ok:true,id:next.id,revision:row?row.revision+1:1,unchanged:false};
  }
  if(path==="/v4/record" && req.method==="GET"){
    const slot=await credentials(req,env,false);if(!slot.startsWith("beta-"))fail(403,"Einzelvorgänge nur in der Beta freigegeben");await installation(req,env,slot);
    const id=u.searchParams.get("id"),day=u.searchParams.get("day");
    requireThat(str(id,200)&&validDay(day)&&day!==TEST_DAY,"Vorgang ungültig");
    const row=await env.DB.prepare("SELECT device,day,revision,legacy_revision,payload FROM cloud_records WHERE id=?").bind(id).first();
    if(row){if(row.device!==slot||row.day!==day)fail(409,"Vorgang gehört zu einem anderen Gerät oder Tag");return {revision:row.revision,legacyRevision:row.legacy_revision,record:JSON.parse(row.payload)};}
    const legacy=await env.DB.prepare("SELECT revision,payload FROM snapshots WHERE device=? AND day=?").bind(slot,day).first();
    let record=null;
    if(legacy){const p=JSON.parse(legacy.payload),tx=p.history.find(t=>t.id===id)||null,audit=p.audit.filter(a=>a.before.id===id);if(tx||audit.length)record=recordOf(day,id,tx,audit);}
    return {revision:0,legacyRevision:legacy?legacy.revision:0,record};
  }
  if(path==="/v4/index" && req.method==="GET"){
    await credentials(req,env,true);const mode=modeOf(u);
    const {results}=await env.DB.prepare("SELECT day,version FROM cloud_day_state WHERE mode=? ORDER BY day DESC LIMIT 1001").bind(mode).all();
    return {days:results.slice(0,1000),possiblyTruncated:results.length>1000};
  }
  if(path==="/v4/base" && req.method==="GET"){
    await credentials(req,env,true);
    const day=u.searchParams.get("day"),mode=modeOf(u);
    requireThat(validDay(day)&&day!==TEST_DAY,"Datum ungültig");
    const result=await env.DB.batch([
      env.DB.prepare("SELECT version FROM cloud_day_state WHERE day=? AND mode=?").bind(day,mode),
      env.DB.prepare("SELECT device,revision,payload FROM snapshots WHERE day=? AND (CASE WHEN device LIKE 'beta-%' THEN 'beta' WHEN device LIKE 'test-%' THEN 'test' ELSE 'production' END)=? ORDER BY device LIMIT 101").bind(day,mode)
    ]);
    if(result[1].results.length>100)fail(409,"Zu viele Altgeräte für sichere Auswertung");
    const records=[];
    for(const r of result[1].results)for(const record of recordsOf(JSON.parse(r.payload)))records.push({id:record.id,device:r.device,revision:0,record});
    return {day,version:result[0].results[0]?.version||0,records};
  }
  if(path==="/v4/inventory" && req.method==="GET"){
    const slot=await credentials(req,env,false);if(!slot.startsWith("beta-"))fail(403,"Einzelvorgänge nur in der Beta freigegeben");await installation(req,env,slot);
    const after=u.searchParams.get("after")||"";
    requireThat(str(after,200,true),"Cursor ungültig");

    // Bound payload work to small records. Large records are still checked
    // individually. Never expose payloads through the inventory endpoint.
    const proof=u.searchParams.get("proof")==="1";
    const columns=proof?"id,day,revision,legacy_revision,CASE WHEN length(CAST(payload AS BLOB))<=16384 THEN payload END AS wire":"id,day,revision";
    const {results}=await env.DB.prepare("SELECT "+columns+" FROM cloud_records WHERE device=? AND id>? ORDER BY id LIMIT 101").bind(slot,after).all();
    const page=results.slice(0,100);
    const records=proof?await Promise.all(page.map(async r=>({
      id:r.id,day:r.day,revision:r.revision,legacyRevision:r.legacy_revision,
      sha256:r.wire?await digest(r.wire):null
    }))):page;
    return {records,next:results.length>100?page[page.length-1].id:null};
  }
  if(path==="/v4/records" && req.method==="GET"){
    // Bounded pages; only the administrator can read revenue.
    await credentials(req,env,true);
    const day=u.searchParams.get("day"),after=u.searchParams.get("after")||"",mode=modeOf(u);
    requireThat(validDay(day)&&day!==TEST_DAY&&str(after,200,true),"Datum oder Cursor ungültig");
    const q=await env.DB.batch([
      env.DB.prepare("SELECT version FROM cloud_day_state WHERE day=? AND mode=?").bind(day,mode),
      env.DB.prepare("SELECT id,device,revision,payload,updated_at FROM cloud_records WHERE day=? AND id>? AND (CASE WHEN device LIKE 'beta-%' THEN 'beta' WHEN device LIKE 'test-%' THEN 'test' ELSE 'production' END)=? ORDER BY id LIMIT 26").bind(day,after,mode)
    ]);
    const results=q[1].results,page=results.slice(0,25);
    return {day,version:q[0].results[0]?.version||0,records:page.map(r=>({id:r.id,device:r.device,revision:r.revision,record:JSON.parse(r.payload),updated_at:r.updated_at})),next:results.length>25?page[page.length-1].id:null};
  }

  if(path==="/v2/setup" && req.method==="POST"){
    await credentials(req,env,true);
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS cloud_devices (slot TEXT PRIMARY KEY, installation TEXT UNIQUE NOT NULL, label TEXT NOT NULL, last_seen TEXT NOT NULL, state TEXT NOT NULL, pending INTEGER NOT NULL CHECK(pending>=0))"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS cloud_pair (id INTEGER PRIMARY KEY CHECK(id=1), code_hash TEXT NOT NULL, mode TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL CHECK(attempts>=0))"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS cloud_credentials (slot TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, label TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS cloud_tx_owners (id TEXT PRIMARY KEY, device TEXT NOT NULL, day TEXT NOT NULL)"),
      env.DB.prepare("CREATE TRIGGER IF NOT EXISTS cloud_owner_insert AFTER INSERT ON snapshots WHEN NEW.day <> '2000-01-01' BEGIN SELECT CASE WHEN EXISTS (SELECT 1 FROM (SELECT json_extract(value,'$.id') AS id FROM json_each(NEW.payload,'$.history') UNION SELECT json_extract(value,'$.before.id') AS id FROM json_each(NEW.payload,'$.audit')) AS ids JOIN cloud_tx_owners o ON o.id=ids.id WHERE o.device<>NEW.device OR o.day<>NEW.day) THEN RAISE(ABORT,'CLOUD_DUPLICATE_OWNER') END; INSERT OR IGNORE INTO cloud_tx_owners(id,device,day) SELECT ids.id,NEW.device,NEW.day FROM (SELECT json_extract(value,'$.id') AS id FROM json_each(NEW.payload,'$.history') UNION SELECT json_extract(value,'$.before.id') AS id FROM json_each(NEW.payload,'$.audit')) AS ids; END"),
      env.DB.prepare("CREATE TRIGGER IF NOT EXISTS cloud_owner_update AFTER UPDATE ON snapshots WHEN NEW.day <> '2000-01-01' BEGIN SELECT CASE WHEN EXISTS (SELECT 1 FROM (SELECT json_extract(value,'$.id') AS id FROM json_each(NEW.payload,'$.history') UNION SELECT json_extract(value,'$.before.id') AS id FROM json_each(NEW.payload,'$.audit')) AS ids JOIN cloud_tx_owners o ON o.id=ids.id WHERE o.device<>NEW.device OR o.day<>NEW.day) THEN RAISE(ABORT,'CLOUD_DUPLICATE_OWNER') END; INSERT OR IGNORE INTO cloud_tx_owners(id,device,day) SELECT ids.id,NEW.device,NEW.day FROM (SELECT json_extract(value,'$.id') AS id FROM json_each(NEW.payload,'$.history') UNION SELECT json_extract(value,'$.before.id') AS id FROM json_each(NEW.payload,'$.audit')) AS ids; END"),
      env.DB.prepare("INSERT OR IGNORE INTO cloud_tx_owners(id,device,day) SELECT json_extract(h.value,'$.id') AS id,s.device,s.day FROM snapshots s,json_each(s.payload,'$.history') h WHERE s.day<>'2000-01-01' UNION SELECT json_extract(a.value,'$.before.id') AS id,s.device,s.day FROM snapshots s,json_each(s.payload,'$.audit') a WHERE s.day<>'2000-01-01'")
    ]);
    if(await env.DB.prepare("SELECT 1 AS conflict FROM (SELECT json_extract(h.value,'$.id') AS id,s.device,s.day FROM snapshots s,json_each(s.payload,'$.history') h WHERE s.day<>'2000-01-01' UNION SELECT json_extract(a.value,'$.before.id') AS id,s.device,s.day FROM snapshots s,json_each(s.payload,'$.audit') a WHERE s.day<>'2000-01-01') h JOIN cloud_tx_owners o ON o.id=h.id WHERE o.device<>h.device OR o.day<>h.day LIMIT 1").first())fail(409,"Historischer Geräte-/Vorgangskonflikt; keine automatische Übernahme");
    return {ok:true,api:2,pairing:1};
  }
  if(path==="/v3/pair-code" && req.method==="POST"){
    await credentials(req,env,true);
    const p=await readJson(req);requireThat(p&&(["test","production","beta","beta-food","beta-drink"].includes(p.mode)),"Modus fehlt");
    const code=newCode(),hash=await codeHash(code,env),expires=Date.now()+300000;
    await env.DB.prepare("INSERT INTO cloud_pair(id,code_hash,mode,expires,attempts) VALUES(1,?,?,?,5) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash,mode=excluded.mode,expires=excluded.expires,attempts=5").bind(hash,p.mode,expires).run();
    return {ok:true,code,expires,mode:p.mode};
  }
  if(path==="/v3/pair" && req.method==="POST"){
    const p=await readJson(req);
    requireThat(p&&/^[0-9]{6}$/.test(p.code)&&INSTALL.test(p.id)&&/^[a-f0-9]{64}$/.test(p.token)&&str(p.label,40)&&(["test","production","beta","beta-food","beta-drink"].includes(p.mode)),"Ungültige Anmeldung");
    const slot=(p.mode==="beta-food"?"bf-":p.mode==="beta-drink"?"bd-":p.mode==="beta"?"beta-":p.mode==="test"?"test-":"dev-")+p.id,hash=await digest(p.token),now=Date.now(),ch=await codeHash(p.code,env);
    const existing=await env.DB.prepare("SELECT token_hash,revoked FROM cloud_credentials WHERE slot=?").bind(slot).first();
    if(existing){if(!existing.revoked&&equalSecret(hash,existing.token_hash))return {ok:true,slot,installation:p.id};fail(409,"Gerätekennung bereits vergeben");}
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO cloud_credentials(slot,token_hash,label,created_at) SELECT ?,?,?,? FROM cloud_pair WHERE id=1 AND expires>? AND attempts>0 AND code_hash=? AND mode=?").bind(slot,hash,p.label,new Date(now).toISOString(),now,ch,p.mode),
      env.DB.prepare("UPDATE cloud_pair SET attempts=CASE WHEN EXISTS (SELECT 1 FROM cloud_credentials WHERE slot=? AND token_hash=?) THEN 0 ELSE attempts-1 END WHERE id=1 AND expires>? AND attempts>0").bind(slot,hash,now)
    ]);
    const row=await env.DB.prepare("SELECT token_hash,revoked FROM cloud_credentials WHERE slot=?").bind(slot).first();
    if(!row||row.revoked||!equalSecret(row.token_hash,hash))fail(403,"Code ungültig, abgelaufen oder aufgebraucht");
    return {ok:true,slot,installation:p.id};
  }
  if(path==="/v3/revoke" && req.method==="POST"){
    await credentials(req,env,true);
    const p=await readJson(req);requireThat(p&&/^(dev|test|beta|bf|bd)-[a-f0-9]{32}$/.test(p.slot),"Gerät ungültig");
    const r=await env.DB.batch([env.DB.prepare("UPDATE cloud_credentials SET revoked=1 WHERE slot=?").bind(p.slot),env.DB.prepare("UPDATE cloud_devices SET state='error' WHERE slot=?").bind(p.slot)]);
    return {ok:true,found:r[0].meta.changes===1};
  }
  if(path==="/v3/devices" && req.method==="GET"){
    await credentials(req,env,true);
    const mode=modeOf(u);
    const {results}=await env.DB.prepare("SELECT c.slot,c.label,c.revoked,c.created_at,d.last_seen,d.state FROM cloud_credentials c LEFT JOIN cloud_devices d ON d.slot=c.slot WHERE c.slot NOT LIKE 'bf-%' AND c.slot NOT LIKE 'bd-%' AND (CASE WHEN c.slot LIKE 'beta-%' THEN 'beta' WHEN c.slot LIKE 'test-%' THEN 'test' ELSE 'production' END)=? ORDER BY c.created_at DESC LIMIT 100").bind(mode).all();
    return {devices:results,possiblyTruncated:results.length===100};
  }
  if(path==="/v2/register" && req.method==="POST"){
    const slot=await credentials(req,env,false),id=req.headers.get("X-Installation")||"",p=await readJson(req);
    requireThat(INSTALL.test(id)&&p&&str(p.label,40),"Gerätekennung ungültig");
    await env.DB.prepare("INSERT OR IGNORE INTO cloud_devices(slot,installation,label,last_seen,state,pending) VALUES(?,?,?,?,?,0)").bind(slot,id,p.label,new Date().toISOString(),"syncing").run();
    await installation(req,env,slot);
    if(slot.startsWith("beta-"))await env.DB.prepare("UPDATE cloud_devices SET state='syncing',last_seen=? WHERE slot=? AND installation=?").bind(new Date().toISOString(),slot,id).run();
    const {results}=await env.DB.prepare("SELECT day FROM snapshots WHERE device=? AND day<>? ORDER BY day LIMIT 1001").bind(slot,TEST_DAY).all();
    if(results.length>1000)fail(409,"Zu viele Tage für sichere Synchronisierung");
    return {ok:true,slot,installation:id,days:results.map(r=>r.day)};
  }
  if(path==="/v2/heartbeat" && req.method==="POST"){
    const slot=await credentials(req,env,false),id=await installation(req,env,slot),p=await readJson(req);
    requireThat(p&&str(p.label,40)&&["ready","syncing","paused","error"].includes(p.state)&&int(p.pending)&&p.pending<=100000,"Status ungültig");
    const result=await env.DB.prepare("UPDATE cloud_devices SET label=?,last_seen=?,state=?,pending=? WHERE slot=? AND installation=?").bind(p.label,new Date().toISOString(),p.state,p.pending,slot,id).run();
    if(result.meta.changes!==1)fail(409,"Gerätezuordnung geändert");
    return {ok:true};
  }
  if(path==="/v2/status" && req.method==="GET"){
    await credentials(req,env,true);
    const mode=modeOf(u);const {results}=await env.DB.prepare("SELECT slot,installation,label,last_seen,state,pending FROM cloud_devices WHERE (CASE WHEN slot LIKE 'beta-%' THEN 'beta' WHEN slot LIKE 'test-%' THEN 'test' ELSE 'production' END)=? ORDER BY slot").bind(mode).all();
    return {devices:results,serverTime:new Date().toISOString()};
  }
  if(path==="/v1/device" && req.method==="GET"){
    const slot=await credentials(req,env,false),day=u.searchParams.get("day");
    await installation(req,env,slot);
    requireThat(validDay(day)&&day!==TEST_DAY,"Datum ungültig");
    const row=await env.DB.prepare("SELECT revision, updated_at, count FROM snapshots WHERE device=? AND day=?").bind(slot,day).first();
    return row || {revision:0,updated_at:null,count:0};
  }
  if(path==="/v1/snapshot" && req.method==="POST"){
    const slot=await credentials(req,env,false),p=await readJson(req);
    if(slot.startsWith("beta-"))fail(403,"Beta-Gerät verwendet Einzelvorgänge");
    await installation(req,env,slot);
    const next=payload(p,p&&p.day),body=JSON.stringify(next),day=next.day;
    requireThat(day!==TEST_DAY,"Reserviertes Testdatum");
    const old=await env.DB.prepare("SELECT revision,payload FROM snapshots WHERE device=? AND day=?").bind(slot,day).first();
    const rev=old?old.revision:0;
    if(old && old.payload===body)return {ok:true,revision:rev,count:next.history.length,unchanged:true};
    if(p.baseRevision!==rev)fail(409,"Cloud-Stand geändert; kein automatisches Überschreiben");
    if(old)protect(JSON.parse(old.payload),next);
    let result;
    try{
    if(old)result=await env.DB.prepare("UPDATE snapshots SET revision=revision+1,payload=?,count=?,updated_at=? WHERE device=? AND day=? AND revision=?").bind(body,next.history.length,new Date().toISOString(),slot,day,rev).run();
    else result=await env.DB.prepare("INSERT OR IGNORE INTO snapshots(device,day,revision,payload,count,updated_at) VALUES(?,?,1,?,?,?)").bind(slot,day,body,next.history.length,new Date().toISOString()).run();
    }catch(e){if(String(e&&e.message||e).includes("CLOUD_DELTA_ACTIVE"))fail(409,"Dieser Tag verwendet die neue Vorgangssynchronisierung");if(String(e&&e.message||e).includes("CLOUD_DUPLICATE_OWNER"))fail(409,"Vorgang gehört bereits zu einem anderen Gerät oder Buchungstag");throw e;}
    if(result.meta.changes!==1)fail(409,"Gleichzeitige Änderung; Upload nicht übernommen");
    return {ok:true,revision:rev+1,count:next.history.length,unchanged:false};
  }
  if(path==="/v1/days" && req.method==="GET"){
    await credentials(req,env,true);
    const {results}=await env.DB.prepare("SELECT day,device,revision,count,updated_at FROM snapshots WHERE day<>? AND (CASE WHEN device LIKE 'beta-%' THEN 'beta' WHEN device LIKE 'test-%' THEN 'test' ELSE 'production' END)=? ORDER BY day DESC,device LIMIT 1000").bind(TEST_DAY,modeOf(u)).all();
    return {days:results,possiblyTruncated:results.length===1000};
  }
  if(path==="/v1/day" && req.method==="GET"){
    await credentials(req,env,true);const day=u.searchParams.get("day");
    requireThat(validDay(day)&&day!==TEST_DAY,"Datum ungültig");
    const {results}=await env.DB.prepare("SELECT device,revision,payload,count,updated_at FROM snapshots WHERE day=? AND (CASE WHEN device LIKE 'beta-%' THEN 'beta' WHEN device LIKE 'test-%' THEN 'test' ELSE 'production' END)=? ORDER BY device LIMIT 100").bind(day,modeOf(u)).all();
    if(results.length===100)fail(409,"Gerätelimit erreicht; Auswertung nicht vollständig");
    const m=merge(results);
    return {day,...m,devices:results.map(({payload,...r})=>({...r,label:JSON.parse(payload).label,audit:JSON.parse(payload).audit}))};
  }
  fail(404,"Nicht gefunden");
}
export default {async fetch(req,env){
  const origin=req.headers.get("Origin");
  const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};
  if(origin===ORIGIN)Object.assign(headers,{"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type, X-Device, X-Installation","Access-Control-Max-Age":"600"});
  const reply=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers});
  if(origin && origin!==ORIGIN)return reply({error:"Origin nicht erlaubt"},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  try{return reply(await route(req,env));}
  catch(e){return reply({error:e.status?e.message:"Cloud-Dienst momentan nicht verfügbar"},e.status||503);}
}};

