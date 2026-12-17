// Report production dependency advisories without printing environment values or npm configuration.
import {spawnSync} from 'node:child_process';
const result=spawnSync('npm',['audit','--omit=dev','--json'],{encoding:'utf8',timeout:40000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']});
let report;
try{report=JSON.parse(result.stdout)}catch{}
if(!report||typeof report.vulnerabilities!=='object'||!report.metadata?.vulnerabilities){
 console.log('GOLDY_DEPENDENCY_AUDIT '+JSON.stringify({status:'unavailable'}));
}else{
 const items=Object.entries(report.vulnerabilities).map(([name,v])=>({name,severity:v.severity,direct:v.isDirect,range:v.range,via:(v.via||[]).map(x=>typeof x==='string'?x:{title:x.title,url:x.url,range:x.range,severity:x.severity}),fix:v.fixAvailable}));
 console.log('GOLDY_DEPENDENCY_AUDIT '+JSON.stringify({status:'reported',counts:report.metadata.vulnerabilities,items}));
}
