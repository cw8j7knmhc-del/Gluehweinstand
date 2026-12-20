(function(w){
'use strict';
var BASE='https://veranstaltungskasse-speisen.5fv4zn6svc.workers.dev';
function url(s){s=String(s||'').trim().replace(/\/+$/,'');if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(s))throw Error('Gültige HTTPS-Worker-Adresse eingeben');return s;}
function random(n){if(!w.crypto||!w.crypto.getRandomValues)throw Error('Sichere Gerätekennung nicht verfügbar');var b=w.crypto.getRandomValues(new Uint8Array(n)),s='';for(var i=0;i<b.length;i++)s+=('0'+b[i].toString(16)).slice(-2);return s;}
function req(base,method,path,body,cred,cb){var x=new XMLHttpRequest(),ended=false;function finish(n,v){if(ended)return;ended=true;cb(n,v);}try{x.open(method,url(base)+path,true);x.timeout=10000;if(cred){x.setRequestHeader('Authorization','Bearer '+cred.token);if(cred.id)x.setRequestHeader('X-Device',cred.id);}if(body!==null)x.setRequestHeader('Content-Type','application/json');x.onload=function(){var r=null;try{r=JSON.parse(x.responseText);}catch(e){}finish(x.status,r);};x.onerror=x.ontimeout=x.onabort=function(){finish(0,null);};x.send(body===null?null:JSON.stringify(body));}catch(e){finish(0,{error:e.message});}}
function textError(n,v){return v&&v.error?v.error:n?'HTTP '+n:'Keine Verbindung zur Küche';}
w.VKFoodCommon={base:BASE,url:url,random:random,req:req,error:textError};
}(window));
