'use strict';
importScripts('/english/shared/chrome/current/goldy-brand-registry.js?v=20261217-1821');
const notificationBrand=self.GoldyBrandRegistry.apps.memory;
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{let d;try{d=e.data.json()}catch{}if(!d||d.app!=='memory'||!Number.isFinite(d.exp)||d.exp<=Date.now())return;
if(d.type==='goldy-reminder'){
 if(typeof d.id!=='string'||!(/^[A-Za-z0-9_-]{1,128}$/).test(d.id)||typeof d.revision!=='string'||!Number.isSafeInteger(d.scheduledAt)||d.scheduledAt<=0)return;
 const en=d.lang==='en';
 e.waitUntil(self.registration.showNotification(notificationBrand.brand[en?'en':'zh'],{body:en?'A reminder is due. Open Memory to view it.':'您有一项提醒到期，请打开魔法记忆查看。',icon:notificationBrand.notificationIcon,tag:'goldy-memory-reminder-'+d.id+'-'+d.scheduledAt,renotify:false,timestamp:d.scheduledAt,data:{type:'goldy-reminder',app:'memory',id:d.id,scheduledAt:d.scheduledAt}}));
 return;
}
if(d.type!=='goldy-open')return;const en=d.lang==='en';e.waitUntil(self.registration.showNotification(notificationBrand.brand[en?'en':'zh'],{body:en?'APP open request received. Tap to confirm.':'收到 APP 打开请求，点击此处确认。',icon:notificationBrand.notificationIcon,tag:'goldy-memory-open',data:{type:'goldy-open',app:'memory'}}))});
self.addEventListener('notificationclick',e=>{if(!['goldy-open','goldy-reminder'].includes(e.notification.data?.type)||e.notification.data?.app!=='memory')return;e.notification.close();const target=new URL('./?goldy-notified=1',self.registration.scope).href;e.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=windows.find(c=>c.url.startsWith(self.registration.scope)&&new URL(c.url).pathname===new URL(self.registration.scope).pathname);if(existing){try{const next=await existing.navigate(target);if(next){await next.focus();return}}catch{}}await self.clients.openWindow(target)})())});