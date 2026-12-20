/* Separate page: never touches normal version selection or normal caches. */
(function(w,d){
'use strict';
var KEY='veranstaltungskasse.v0.data',DRAFT='veranstaltungskasse.v02.draft',PIN='veranstaltungskasse.release.selection';
var banner=d.getElementById('versionBootStatus'),main=d.querySelector('main'),nav=d.querySelector('nav'),head=d.querySelector('header');
function hide(n,yes){if(n)n.style.display=yes?'none':'';}
function show(t){banner.textContent=t;banner.style.cssText='padding:18px;background:#fff3dc;color:#342617;font:16px Arial;max-width:680px;margin:20px auto;border:1px solid #a68b60;border-radius:12px;line-height:1.55';}
function node(tag,text){var n=d.createElement(tag);n.textContent=text;return n;}
function openDraft(x){if(!x)return false;return !!(x.out||x.back||x.tip||(x.cash||'').trim()||Object.keys(x.q||{}).some(function(k){return x.q[k]>0;})||Object.keys(x.aq||{}).some(function(k){return x.aq[k]>0;}));}
function link(){var a=node('a','Zur normalen Kasse zurück');a.href=w.VK_FOOD_NORMAL||'../../';a.style.display='block';a.style.marginTop='16px';banner.appendChild(a);}
hide(main,true);hide(nav,true);hide(head,true);
try{
 var raw=w.localStorage.getItem(KEY),pin=w.localStorage.getItem(PIN),data=raw?JSON.parse(raw):null;
 if(!data||data.version!==4||!Array.isArray(data.history)||!Array.isArray(data.products)||!data.products.length){show('Keine bestehende Kassa in diesem Browserprofil gefunden. Bitte dieselbe Browseransicht verwenden, in der du bislang kassierst. Es werden hier keine neuen Kassadaten angelegt.');link();return;}
 if(pin&&pin!=='latest'){show('Du verwendest derzeit einen Rückfallstand. Bitte die laufende Kasse unverändert lassen.');link();return;}
 var draft=data.draft,j=w.localStorage.getItem(DRAFT);
 if(j){var x=JSON.parse(j);if(!x||!x.draft||x.revision!==data.draftRevision)throw Error('Bestelljournal nicht eindeutig');draft=x.draft;}
 var resume=false;try{resume=w.sessionStorage.getItem('vk.food.entry')==='1'&&!!(w.performance&&w.performance.navigation&&w.performance.navigation.type===1);}catch(ignore){}
 if(!resume&&(openDraft(draft)||data.reopened||(data.parked||[]).length)){show('Eine Bestellung, geparkte Bestellung oder Korrektur ist noch offen. Bitte zuerst in der bisherigen Kasse abschließen.');link();return;}
 var history=data.history,last=history.length?history[history.length-1]:null;
 function start(){
  if(w.localStorage.getItem(KEY)!==raw||w.localStorage.getItem(DRAFT)!==j){show('Kassadaten wurden zwischenzeitlich geändert. Bitte Seite neu laden, sobald die normale Kassa geschlossen wurde.');link();return;}
  try{w.sessionStorage.setItem('vk.food.entry','1');}catch(ignore){}
  hide(main,false);hide(nav,false);hide(head,false);
  var script=d.createElement('script');script.src=w.VK_FOOD_CORE;script.onload=function(){banner.style.display='none';};script.onerror=function(){show('Kassenmodul konnte nicht geladen werden. Die normale Kassa ist weiterhin verfügbar.');link();};d.body.appendChild(script);
 }
 if(resume){start();return;}
 show('Separater Speisenbetrieb – nur öffnen, wenn die normale Kassa geschlossen ist. Vergleiche die lokalen Daten mit der bisherigen Kassa:');
 banner.appendChild(node('p','Gerät: '+(data.device||'Kasse 1')+' · '+history.length+' gespeicherte Vorgänge'+(last?' · letzter Vorgang '+(last.date||'')+' '+(last.localTime||''):'')));
 var b=node('button','Daten stimmen – Speisenkasse öffnen');b.type='button';b.style.cssText='display:block;width:100%;min-height:48px;margin-top:12px;padding:8px;color:white;background:#237047;border:0;border-radius:8px';b.onclick=start;banner.appendChild(b);link();
}catch(e){show('Speisenkasse nicht geöffnet: '+e.message);link();}
}(window,document));
