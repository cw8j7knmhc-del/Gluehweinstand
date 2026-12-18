// Run with Node 24. Uses the real worker and an isolated SQLite :memory: database.
// No external requests, persistent data, or actual station credentials.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import api from "../cloud-v130/worker-v4-delta.js";
async function db() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(
    "CREATE TABLE snapshots(device TEXT NOT NULL,day TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),payload TEXT NOT NULL,count INTEGER NOT NULL CHECK(count>=0),updated_at TEXT NOT NULL,PRIMARY KEY(device,day))",
  );
  class Stmt {
    constructor(q) {
      this.q = q;
      this.values = [];
    }
    bind(...values) {
      this.values = values;
      return this;
    }
    first() {
      return sql.prepare(this.q).get(...this.values) || null;
    }
    all() {
      return {
        results: sql.prepare(this.q).all(...this.values),
        success: true,
        meta: { changes: 0 },
      };
    }
    run() {
      let r = sql.prepare(this.q).run(...this.values);
      return { success: true, meta: { changes: r.changes }, results: [] };
    }
  }
  const DB = {
    prepare(q) {
      return new Stmt(q);
    },
    batch(stmts) {
      sql.exec("BEGIN");
      try {
        let responses = stmts.map((s) =>
          /^SELECT/.test(s.q) ? s.all() : s.run(),
        );
        sql.exec("COMMIT");
        return responses;
      } catch (e) {
        sql.exec("ROLLBACK");
        console.log("SQL", e.message);
        throw e;
      }
    },
  };
  const admin = crypto.randomBytes(24).toString("hex"),
    env = { DB, ADMIN_KEY: admin };
  async function request(path, data = null, who = admin) {
    let headers = { "Content-Type": "application/json" };
    if (typeof who === "string") headers.Authorization = "Bearer " + who;
    else if (who)
      Object.assign(headers, {
        Authorization: "Bearer " + who.token,
        "X-Installation": who.id,
        "X-Device": who.slot,
      });
    let r = await api.fetch(
      new Request("https://local.invalid" + path, {
        method: data === null ? "GET" : "POST",
        headers,
        body: data === null ? null : JSON.stringify(data),
      }),
      env,
    );
    return [r.status, await r.json()];
  }

  assert.equal((await request("/v2/setup", {}))[0], 200);
  return { sql, request };
}
const d = await db(),
  r = d.request,
  sql = d.sql;
const day = "2026-12-18";
assert.equal((await r("/v4/setup", {}))[0], 200);
const post = (path, p, cred) => r(path, p, cred),
  get = (path, cred) => r(path, null, cred);
async function pair(mode, label) {
  const code = (await post("/v3/pair-code", { mode }))[1].code;
  const id = crypto.randomBytes(16).toString("hex"),
    token = crypto.randomBytes(32).toString("hex");
  const slot = (
    await post("/v3/pair", { mode, code, label, token, id }, null)
  )[1].slot;
  const c = { token, slot, id };
  if (mode === "beta")
    assert.equal((await post("/v2/register", { label }, c))[0], 200);
  return c;
}
const a = await pair("beta", "Kassa 1"),
  b = await pair("beta", "Kassa 2"),
  drink = await pair("beta-drink", "Getränke");
const event = (await post("/v5/event", { day }))[1].event.event_id;
const check = () => get("/v5/event-check?event=" + event);
const close = () => post("/v5/event-close", { event });
const checked = (seq) =>
  post("/v5/event-close-checked", { event, checkedSeq: seq });
const beat = (c, state = "ready", pending = 0) =>
  post(
    "/v2/heartbeat",
    { label: c === a ? "Kassa 1" : "Kassa 2", state, pending },
    c,
  );
const make = (i, c = a) => ({
  profileId: "",
  profileName: "",
  id: "test-" + String(i).padStart(6, "0"),
  date: day,
  calendarDate: day,
  timestamp: new Date().toISOString(),
  localTime: "18:00",
  device: c === a ? "Kasse 1" : "Kasse 2",
  items: [
    { id: "g1", name: "Punsch", price: 400, qty: 1, category: "Getränke" },
  ],
  drinkSum: 400,
  out: 1,
  back: 0,
  deposit: 500,
  tip: 0,
  total: 900,
  cash: 900,
  change: 0,
});
const put = (t, c = a, baseRevision = 0, audit = []) =>
  post(
    "/v4/record",
    {
      schema: 1,
      day,
      id: t.id,
      active: t,
      audit,
      baseRevision,
      legacyRevision: 0,
    },
    c,
  );
let all = [];
for (let i = 0; i < 111; i++) {
  let c = i % 2 ? b : a,
    t = make(i, c);
  all.push(t);
  let reply = await put(t, c);
  assert.equal(reply[0], 200);
  if (i === 0) assert.equal((await put(t, c))[1].unchanged, true);
}
await beat(a);
await beat(b);
assert.equal(
  sql
    .prepare(
      "select sum(json_extract(payload,'$.active.total')) as cash from cloud_records",
    )
    .get().cash,
  99900,
);
let page1 = (await get("/v5/output", drink))[1],
  page2 = (
    await get("/v5/output?event=" + event + "&after=" + page1.cursor, drink)
  )[1];
assert.equal(page1.orders.length, 100);
assert.equal(page2.orders.length, 11);
assert.equal(
  new Set([...page1.orders, ...page2.orders].map((t) => t.number)).size,
  111,
);
assert.equal((await close())[0], 409);
console.log(
  "PASS 111 sales/2 cashiers, repeated submission, 999 EUR, blocked server close",
);
const complete = (o, done = true) =>
  post(
    "/v5/output",
    {
      event,
      id: o.id,
      recordRevision: o.recordRevision,
      statusRevision: o.statusRevision,
      done,
    },
    drink,
  );
// Beta 4: cashier may access only own tickets and station.
let own = (await get("/v5/output?station=drink", a))[1];
assert.equal(own.orders.length, 56);
assert(own.orders.every(o => o.device === "Kasse 1"));
let first=own.orders[0], alien=page1.orders.find(o=>o.device==="Kasse 2");
const cashierChange=(o,done,cred=a)=>post("/v5/output?station=drink",{event,id:o.id,recordRevision:o.recordRevision,statusRevision:o.statusRevision,signature:o.signature,done},cred);
assert.equal((await cashierChange(alien,true))[0],409);
assert.equal((await cashierChange(first,true,drink))[0],403);
assert.equal((await cashierChange({...first,signature:"wrong"},true))[0],409);
assert.equal((await cashierChange(first,true))[0],200);
let checkedOwn=(await get("/v5/output?station=drink",a))[1].orders.filter(o=>o.id===first.id).at(-1);
assert(checkedOwn.done);
assert.equal((await cashierChange(checkedOwn,false))[0],200);
// restore the first order revision for the original test sequence
sql.prepare("delete from cloud_beta_output_status where id=?").run(first.id);
console.log("PASS cashier own-order access, foreign order denied, station scope, content guard, complete/reopen");
for (let o of page1.orders) assert.equal((await complete(o))[0], 200);
let left = await close();
assert.equal(left[0], 409);
assert.match(left[1].error, /B-101/);
for (let o of page2.orders) assert.equal((await complete(o))[0], 200);
let seq = (await check())[1].seq;
assert.equal(typeof seq, "number");
let reopen = { ...page1.orders[0], statusRevision: 1 };
assert.equal((await complete(reopen, false))[0], 200);
assert.equal((await checked(seq))[0], 409);
assert.equal((await complete({ ...reopen, statusRevision: 2 }))[0], 200);
assert.equal((await checked(seq))[0], 409);
console.log(
  "PASS second page, reopened, stale confirmation after re-completion",
);
await beat(a, "syncing", 1);
assert.equal((await close())[0], 409);
await beat(a, "paused");
assert.equal((await close())[0], 409);
await beat(a);
sql
  .prepare("update cloud_devices set last_seen=? where slot=?")
  .run(new Date(Date.now() - 77000).toISOString(), b.slot);
assert.equal((await close())[0], 409);
await beat(b);
assert.equal((await check())[0], 200);
console.log("PASS pending, paused, stale cashier and resumption");
const t = all[0],
  edited = { ...t, items: [{ ...t.items[0], name: "Tee" }] };
const audit = (kind, id, after) => ({
  kind,
  id,
  before: t,
  after,
  at: new Date().toISOString(),
  actorId: "",
  actor: "A",
  reason: "Test",
});
let response = await put(edited, a, 1, [
  audit("open", "op", null),
  audit("correct", "co", edited),
]);
assert.equal(response[0], 200);
assert.equal((await close())[0], 409);
assert.equal(
  (await complete({ ...reopen, recordRevision: 2, statusRevision: 3 }))[0],
  200,
);
seq = (await check())[1].seq;
assert.equal(typeof seq, "number");
assert.equal((await checked(seq))[0], 200);
assert.equal((await close())[0], 409);
assert.equal((await get("/v5/output", drink))[1].event, null);
console.log(
  "PASS correction re-opens ticket, completion finally permits one close",
);

// Cold start: 1000 acknowledged records, one new transaction. Need only
// one full record GET. Inventory must still confirm the complete history.
const win = { crypto: crypto.webcrypto, TextEncoder };
vm.runInNewContext(
  readFileSync(new URL("../handy-beta/delta.js", import.meta.url), "utf8"),
  { window: win },
);
const c = await pair("beta", "Kassa 3");
let rows = [],
  clock = 0,
  when = null,
  ready = false,
  uploads = 0,
  reads = 0,
  pages = 0,
  flight = null;
for (let i = 0; i < 1001; i++) {
  let sale = make(3000 + i);
  rows.push(sale);
  if (i === 1000) break;
  const wire = win.VKDelta.canonical({
    id: sale.id,
    day,
    active: sale,
    audit: [],
  });
  sql
    .prepare(
      "INSERT INTO cloud_records(id,device,day,revision,legacy_revision,payload,updated_at) VALUES(?,?,?,1,0,?,?)",
    )
    .run(sale.id, c.slot, day, JSON.stringify(wire), sale.timestamp);
}
const engine = win.VKDelta.create({
  now: () => clock,
  online: () => true,
  snapshot: () => ({ label: "Kassa 3", history: rows, audit: empty }),
  checkHistory: (a) => a,
  checkAudit: (a) => a,
  status: (s) => {
    ready = s.state === "ready";
  },
  request: (cfg, method, path, body, cb) => {
    if (path.startsWith("/v4/inventory")) pages++;
    if (path.startsWith("/v4/record")) {
      if (method === "GET") reads++;
      else {
        assert.equal(body.id, rows[1000].id);
        when = clock;
        uploads++;
      }
    }
    flight = r(path, body, c).then(([code, reply]) => {
      assert.equal(code, 200);
      cb(code, reply);
    });
  },
});
const empty = [];
engine.configure({ ...c, enabled: true });
for (let i = 0; i < 100 && !ready; i++) {
  clock = i * 3000;
  engine.tick();
  while (flight) {
    const done = flight;
    flight = null;
    await done;
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
}
assert(ready);
assert.equal(reads, 1);
assert.equal(uploads, 1);
assert.equal(pages, 11);
assert.equal(when, 3000);
assert.equal(
  sql
    .prepare("SELECT count(*) AS n FROM cloud_records WHERE device=?")
    .get(c.slot).n,
  1001,
);
console.log(
  "PASS 1000 prior sales, one priority upload and full inventory reconciliation",
);
sql.close();


// Lost acknowledgement / retryable conflict: no manual retry and no overwrite.
let time=0,attempt=0,confirmed=false,readCount=0,local=make(9999),auditEmpty=[],persisted=null;
const retryEngine=win.VKDelta.create({
 now:()=>time,online:()=>true,snapshot:()=>({label:"Kasse Test",history:[local],audit:auditEmpty}),
 checkHistory:a=>a,checkAudit:a=>a,status:s=>{confirmed=s.state==="ready";},
 request:(cfg,m,path,body,cb)=>{
 if(path==="/v2/register")return cb(200,{ok:true,slot:cfg.slot,installation:cfg.id,days:[]});
 if(path==="/v2/heartbeat")return cb(200,{ok:true});
 if(path.startsWith("/v4/inventory"))return cb(200,{records:[],next:null});
 if(m==="GET"){readCount++;return cb(200,{revision:persisted?1:0,legacyRevision:0,record:persisted});}
 attempt++;persisted=win.VKDelta.canonical({id:local.id,day,active:local,audit:[]});return cb(409,{error:"Gleichzeitige Änderung"});
 }});
retryEngine.configure({slot:"beta-test",id:"test",enabled:true});
for(let i=0;i<30&&!confirmed;i++){time+=3000;retryEngine.tick();}
assert(confirmed);assert.equal(attempt,1);assert.equal(readCount,2);
console.log("PASS automatic 409 reconciliation after lost ACK, exactly one mutation");
