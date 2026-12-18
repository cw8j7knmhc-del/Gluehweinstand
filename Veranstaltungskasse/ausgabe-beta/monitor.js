/* Beta output monitor: ES5, authenticated read-only sales projection. */
(function(w,d){
'use strict';
var station=d.body.getAttribute('data-station'),prefix=station==='food'?'bf-':'bd-',mode=station==='food'?'beta-food':'beta-drink',base='https://veranstaltungskasse-api.5fv4zn6svc.workers.dev',key='vk.beta.output.'+station+'.v1',cred=null,orders=Object.create(null),event=null,cursor=0,online=false,busy=false,writing=false,epoch=0,last=null,failures=0,timer=null,showDone=false,showCancelled=true,cacheError=false;
function $(id){return d.getElementById(id);}
function node(tag,text){var n=d.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function clear(n){while(n.firstChild)n.removeChild(n.firstChild);}
function map(){return Object.create(null);}
function validId(s){return typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);}
function validToken(s){return typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);}
function random(n){if(!w.crypto||!w.crypto.getRandomValues)throw Error('Sichere Geräteanmeldung nicht unterstützt.');var b=new Uint8Array(n),s='';w.crypto.getRandomValues(b);for(var i=0;i<n;i++)s+=('0'+b[i].toString(16)).slice(-2);return s;}
function storage(k,v){var raw=JSON.stringify(v);w.localStorage.setItem(key+k,raw);if(w.localStorage.getItem(key+k)!==raw)throw Error('Lokaler Speicher nicht verfügbar');}
function load(k){var raw=w.localStorage.getItem(key+k);return raw?JSON.parse(raw):null;}
function status(msg,bad){$('status').textContent=msg;$('status').className=bad?'alert bad':'alert';}
function int(n,min){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=min&&n<=9007199254740991;}
function safeOrder(x){return x&&typeof x.id==='string'&&x.id.length<=200&&(x.removed===true||typeof x.number==='string'&&typeof x.reference==='string'&&typeof x.device==='string'&&typeof x.time==='string'&&typeof x.timestamp==='string'&&typeof x.cancelled==='boolean'&&typeof x.changed==='boolean'&&typeof x.done==='boolean'&&int(x.recordRevision,1)&&int(x.statusRevision,0)&&Array.isArray(x.items)&&x.items.every(function(p){return p&&typeof p.name==='string'&&int(p.qty,1); }));}
function remember(){try{storage('.cache',{slot:cred.slot,event:event,cursor:cursor,orders:Object.keys(orders).map(function(k){return orders[k];}),last:last});cacheError=false;}catch(e){cacheError=true;}}
function resetData(){orders=map();event=null;cursor=0;last=null;online=false;try{w.localStorage.removeItem(key+'.cache');}catch(e){}}
function req(method,path,body,callback,auth){var x=new XMLHttpRequest(),done=false;function finish(code,b){if(done)return;done=true;callback(code,b);}try{x.open(method,base+path,true);x.timeout=12000;if(auth){x.setRequestHeader('Authorization','Bearer '+cred.token);x.setRequestHeader('X-Device',cred.slot);x.setRequestHeader('X-Installation',cred.id);}if(body!==null)x.setRequestHeader('Content-Type','application/json');x.onload=function(){var b=null;try{b=JSON.parse(x.responseText);}catch(e){}finish(x.status,b);};x.onerror=x.ontimeout=x.onabort=function(){finish(0,null);};x.send(body===null?null:JSON.stringify(body));}catch(e){finish(0,null);}}
function setConnection(v){online=v;$('connection').textContent=v?'Verbunden':'Nicht aktuell / offline';$('connection').className=v?'connection good':'connection';}
function signout(msg){epoch++;cred=null;busy=false;writing=false;resetData();try{w.localStorage.removeItem(key+'.cred');w.localStorage.removeItem(key+'.pending');}catch(e){}$('pair').hidden=false;$('monitor').hidden=true;$('pairMessage').textContent=msg||'Gerät abgemeldet.';status('Nicht verbunden',true);}
function render(){
 $('pair').hidden=!!cred;$('monitor').hidden=!cred;if(!cred)return;
 $('event').textContent=event?'Buchungstag '+event.day:'Keine aktive Veranstaltung';
 $('updated').textContent=last?'Letzter bestätigter Stand: '+new Date(last).toLocaleTimeString():'Noch keine Daten empfangen';
 var all=Object.keys(orders).map(function(k){return orders[k];}).sort(function(a,b){return a.timestamp.localeCompare(b.timestamp)||a.number.localeCompare(b.number);});
 var open=all.filter(function(o){return !o.done&&!o.cancelled;});$('count').textContent=open.length+' offen';
 var totals=map();open.forEach(function(o){o.items.forEach(function(p){totals[p.name]=(totals[p.name]||0)+p.qty;});});
 clear($('totals'));Object.keys(totals).sort().forEach(function(k){$('totals').appendChild(node('span',totals[k]+' × '+k));});$('summary').hidden=!open.length;
 var visible=all.filter(function(o){return o.cancelled?showCancelled:!o.done||showDone;});clear($('orders'));
 if(!visible.length)$('orders').appendChild(node('p',event?'Keine offenen Bestellungen.':'Veranstaltung zuerst in der Beta-Auswertung starten.'));
 visible.forEach(function(o){var card=node('article');card.className='order'+(o.cancelled?' cancelled':o.done?' done':'');var heading=node('h2',o.number+' · Ref. '+o.reference);card.appendChild(heading);card.appendChild(node('p',o.device+' · '+o.time));var flag=node('strong',o.cancelled?'STORNIERT':o.done?'AUSGEGEBEN':o.changed?'GEÄNDERT – OFFEN':'OFFEN');flag.className='flag';card.appendChild(flag);
 o.items.forEach(function(p){card.appendChild(node('div',p.qty+' × '+p.name)).className='item';});
 if(!o.cancelled){var b=node('button',o.done?'Wieder öffnen':'Als ausgegeben markieren');b.disabled=!online||busy||writing;b.onclick=function(){change(o,!o.done);};card.appendChild(b);}
 $('orders').appendChild(card);
 });
}
function schedule(ms){if(timer)clearTimeout(timer);if(cred)timer=setTimeout(poll,ms);}
function poll(){if(!cred||busy||writing||d.hidden){schedule(3000);return;}var e=epoch;busy=true;
 req('GET','/v5/output?event='+encodeURIComponent(event?event.event_id:'')+'&after='+cursor,null,function(code,b){
 if(e!==epoch)return;busy=false;
 if(code===401||code===403){signout('Berechtigung fehlt oder wurde gesperrt. Neuen Code anfordern.');return;}
 if(code!==200||!b||!Array.isArray(b.orders)||!int(b.cursor,0)||typeof b.more!=='boolean'||b.orders.some(function(x){return !safeOrder(x);})||(b.event&&(!b.event.event_id||typeof b.event.day!=='string'))){failures++;setConnection(false);status('Verbindung unterbrochen. Nur zuletzt empfangene Bestellungen sichtbar. Keine Fertigmeldung möglich.',true);render();schedule(Math.min(60000,5000*Math.pow(2,Math.min(failures,4))));return;}
 if(!b.event){orders=map();event=null;cursor=0;}
 else {if(!event||event.event_id!==b.event.event_id||b.reset)orders=map();event=b.event;b.orders.forEach(function(x){if(x.removed)delete orders[x.id];else orders[x.id]=x;});cursor=b.cursor;}
 last=b.serverTime||new Date().toISOString();failures=0;setConnection(!b.more);remember();status(b.more?'Bestellungen werden nachgeladen …':cacheError?'Verbunden – Offline-Sicherung nicht möglich.':'Live · Änderungen automatisch übernommen',cacheError);render();schedule(b.more?250:3000);
 },true);
}
function change(o,done){if(!cred||!online||busy||writing||!event)return;writing=true;setConnection(false);render();var e=epoch;
 req('POST','/v5/output',{event:event.event_id,id:o.id,recordRevision:o.recordRevision,statusRevision:o.statusRevision,done:done},function(code,b){if(e!==epoch)return;writing=false;if(code===401||code===403){signout('Berechtigung fehlt.');return;}status(code===200&&b&&b.ok?'Ausgabestatus bestätigt.':'Status nicht bestätigt. Bitte aktualisierte Bestellung prüfen.',code!==200||!b||!b.ok);poll();},true);
}
$('connect').onclick=function(){if(busy)return;try{var code=$('code').value.trim(),label=$('name').value.trim()||(station==='food'?'Küche':'Getränkeausgabe');if(!/^\d{6}$/.test(code)||label.length>40)throw Error('Bitte gültigen sechsstelligen Code und Gerätenamen eingeben.');
 var p=load('.pending');if(!p||!validId(p.id)||!validToken(p.token)){p={id:random(16),token:random(32)};storage('.pending',p);}
 busy=true;$('connect').disabled=true;$('pairMessage').textContent='Gerät wird verbunden …';$('code').value='';var e=epoch;
 req('POST','/v3/pair',{code:code,id:p.id,token:p.token,label:label,mode:mode},function(http,b){if(e!==epoch)return;busy=false;$('connect').disabled=false;if(http!==200||!b||b.slot!==prefix+p.id||b.installation!==p.id){$('pairMessage').textContent=b&&b.error?b.error:'Anmeldung fehlgeschlagen. Aktuellen Code verwenden.';return;}try{var c={slot:b.slot,id:p.id,token:p.token};storage('.cred',c);cred=c;try{w.localStorage.removeItem(key+'.pending');}catch(ignore){}render();poll();}catch(err){$('pairMessage').textContent=err.message;}},false);
 }catch(e){busy=false;$('connect').disabled=false;$('pairMessage').textContent=e.message;}};
 $('doneFilter').onchange=function(){showDone=this.checked;render();};$('cancelFilter').onchange=function(){showCancelled=this.checked;render();};
 $('refresh').onclick=poll;$('logout').onclick=function(){if(confirm('Gerät lokal abmelden? Für die erneute Anmeldung ist ein neuer Code nötig.'))signout();};
 $('screen').onclick=function(){var el=d.documentElement;if(el.requestFullscreen)el.requestFullscreen().catch(function(){});else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();else status('Vollbild wird vom Browser nicht unterstützt. Am iPad über den Home-Bildschirm öffnen.',false);if(w.navigator.wakeLock&&w.navigator.wakeLock.request)w.navigator.wakeLock.request('screen').then(function(){ $('screen').textContent='Bildschirm aktiv';},function(){});};
 w.addEventListener('online',poll);w.addEventListener('pageshow',poll);w.addEventListener('focus',poll);w.addEventListener('offline',function(){setConnection(false);status('Offline – zuletzt empfangene Bestellungen. Keine Fertigmeldungen.',true);render();});d.addEventListener('visibilitychange',function(){if(!d.hidden)poll();});
 try{var c=load('.cred');if(c&&validId(c.id)&&validToken(c.token)&&c.slot===prefix+c.id){cred=c;var cache=load('.cache');if(cache&&cache.slot===c.slot&&Array.isArray(cache.orders)&&cache.orders.every(safeOrder)&&int(cache.cursor,0)){event=cache.event;cursor=cache.cursor;last=cache.last;cache.orders.forEach(function(o){if(!o.removed)orders[o.id]=o;});}}}catch(e){cacheError=true;}
 if('serviceWorker' in w.navigator)w.navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(function(){});
 render();if(cred){status('Prüfe Verbindung – angezeigte Daten zunächst nicht aktuell.',true);poll();}
}(window,document));
