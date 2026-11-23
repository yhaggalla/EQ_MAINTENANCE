import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
const root = process.cwd();
const evidence = path.join(root,'docs/evidence/R04/repeat-20261123-61sol-093839');
const scratch = path.join(root,'tmp/r04-repeat-20261123-093839');
const sources = [];
for (const name of ['fac','guards']) {
  const source = `tmp/repair-r04/${name}.mjs`;
  const original = fs.readFileSync(source,'utf8');
  const copy = original.replaceAll('EqMaintenanceDisposable_RepairR04','EqMaintenanceDisposable_RepeatR04')
    .replaceAll('eq-repair-r04-','eq-repeat-r04-');
  fs.writeFileSync(path.join(scratch,`${name}.mjs`),copy);
  sources.push({source,sha256:crypto.createHash('sha256').update(original).digest('hex'),copy:`tmp/r04-repeat-20261123-093839/${name}.mjs`,changes:'Only disposable DB/store prefixes changed; source harness remains unchanged.'});
}
const jobs = [
 ['fac-repairs','tmp/r04-repeat-20261123-093839/fac.mjs',[5426,5427,9386]],
 ['guard-repairs','tmp/r04-repeat-20261123-093839/guards.mjs',[5430,5431,9390]],
 ['admin','tools/p06/admin-walkthrough.mjs',[5386,5387,9346]],
 ['eq-work','tools/p07/work-walkthrough.mjs',[5386,5387,9346]],
 ['manual-status','tools/p07b/manual-status-walkthrough.mjs',[5386,5387,9346]],
 ['files-history','tools/p08/evidence-walkthrough.mjs',[5386,5387,9346]],
 ['fac','tools/p08b/fac-walkthrough.mjs',[5396,5397,9356]],
 ['dashboards','tools/p09/dashboard-walkthrough.mjs',[5406,5407,9366]],
 ['qc-viewer','tools/p10/viewer-walkthrough.mjs',[5416,5417,9376,9377,9378]],
];
async function isFree(port) {
 return await new Promise(resolve => { const server=net.createServer(); server.once('error',()=>resolve(false)); server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true))); });
}
fs.writeFileSync(path.join(evidence,'scratch-provenance.json'),JSON.stringify(sources,null,2));
const exits=[];
for (const [name,script,ports] of jobs) {
 for (const port of ports) if(!await isFree(port)) throw new Error(`Refusing occupied port ${port} before ${name}`);
 const startedUtc=new Date().toISOString(); console.log(`START ${name} ${startedUtc}`);
 const out=path.join(evidence,name); fs.mkdirSync(out,{recursive:true});
 const fd=fs.openSync(path.join(evidence,`${name}.log`),'w');
 const child=spawn(process.execPath,[script,out],{cwd:root,stdio:['ignore',fd,fd]});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
 fs.closeSync(fd);
 exits.push({name,command:`node ${script} docs/evidence/R04/repeat-20261123-61sol-093839/${name}`,startedUtc,finishedUtc:new Date().toISOString(),exit:code});
 fs.writeFileSync(path.join(evidence,'walkthrough-exits.json'),JSON.stringify(exits,null,2));
 console.log(`END ${name} exit=${code}`);
}
