/* Pure calendar classification; local timezone, no mutation of original records. */
(function(g){'use strict';
const valid=v=>['week','month','quarter','half','year','custom'].includes(v?.period)&& (v.period!=='custom'||Number.isInteger(v.days)&&v.days>=1&&v.days<=36500);
function cutoff(now,rule){const d=new Date(now),r=valid(rule)?rule:{period:'month'};if(r.period==='week'||r.period==='custom'){d.setDate(d.getDate()-(r.period==='week'?7:r.days));return +d}const n={month:1,quarter:3,half:6,year:12}[r.period];const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()-n);const last=new Date(d);last.setMonth(last.getMonth()+1,0);d.setDate(Math.min(day,last.getDate()));return +d}
function eventTime(n){if(typeof n.due==='string'&&/^\d{4}-\d\d-\d\d$/.test(n.due)){const [y,m,d]=n.due.split('-').map(Number);const v=new Date(0);v.setFullYear(y,m-1,d);const t=/^([01]\d|2[0-3]):[0-5]\d$/.test(n.dueTime||'')?n.dueTime.split(':').map(Number):[0,0];v.setHours(t[0],t[1],0,0);if(v.getFullYear()===y&&v.getMonth()===m-1&&v.getDate()===d)return +v}return Number.isFinite(+n.created)?+n.created:0}
function bucket(n,now=Date.now(),rule){const t=eventTime(n);return t>+now?'future':t<cutoff(now,rule)?'past':'present'}
const api={valid,cutoff,eventTime,bucket};if(typeof module!=='undefined')module.exports=api;else g.GoldyMemoryTime=api;
})(typeof window!=='undefined'?window:globalThis);
