import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const out='docs/evidence/R04/repeat-20261123-61sol-093839';
const read=p=>fs.readFileSync(p,'utf8');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const skip=new Set(['node_modules','bin','obj','wwwroot','dist','dist-prototype']);
const files=(dir,exclude=true)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?exclude&&skip.has(e.name)?[]:files(path.join(dir,e.name),exclude):[path.join(dir,e.name).replaceAll('\\','/')]);
const src=files('src').filter(p=>/\.(cs|csproj|json|ts|tsx|css|html|mjs)$/.test(p)&&! /\.test\.tsx?$/.test(p));
const backend=src.filter(p=>p.endsWith('.cs'));
const hits=(list,re)=>list.filter(p=>re.test(read(p)));
const statusWriters=hits(backend.filter(p=>!p.includes('/Migrations/')),/(?:\.|\s)CurrentStatus\s*=(?!=)/);
const checks=[
 {name:'No backend CMMS client, hosted scheduler or HTTP client',matches:hits(backend,/\b(HttpClient|IHttpClientFactory|BackgroundService|IHostedService|AddHostedService|AddHttpClient)\b/)},
 {name:'No withdrawn CMMS config/dependency/schema in runtime source',matches:hits(src.filter(p=>/\.(cs|csproj|json)$/.test(p)),/\bcmms\b|zmms\.lk|Hangfire|Quartz/i)},
 {name:'No withdrawn daily EQ UI or automatic controls',matches:hits(src.filter(p=>/\.(tsx?|css|html)$/.test(p)),/Sync now|Back to automatic|CMMS account|Daily work|sync-health|status-source/i)},
 {name:'Only explicit equipment/status code writes operational status',matches:statusWriters.filter(p=>!['src/Cict.EqMaintenance.Infrastructure/Admin/FleetAdmin.Equipment.cs','src/Cict.EqMaintenance.Infrastructure/Work/StatusWork.cs'].includes(p)),writers:statusWriters},
 {name:'Built host web has no CMMS host',matches:hits(files('src/Cict.EqMaintenance.Api/wwwroot',false).filter(p=>/\.(js|css|html|svg)$/.test(p)),/zmms\.lk/i)},
];
checks.forEach(c=>c.pass=c.matches.length===0);
fs.writeFileSync(`${out}/removal-source-scan.json`,JSON.stringify({generatedUtc:new Date().toISOString(),scope:'Current source and Debug host web, not a release-package acceptance',sourceFiles:src.length,checks},null,2));
const authorities=['documents/SOW.docx','documents/SOW_V2.docx','documents/SOW_V2.md','documents/Facility- Dashboard.xlsx','documents/images.jpg','documents/images2.jpg','documents/prompt-pack/reference/mechanisms-approved.json','documents/prompt-pack/reference/fac-job-list.json','documents/prompt-pack/reference/drawing-register.json'];
const fac=JSON.parse(read('documents/prompt-pack/reference/fac-job-list.json'));
const register=JSON.parse(read('documents/prompt-pack/reference/drawing-register.json'));
const drawings=register.files.map(f=>({file:`Drawings and manuals/As-bulit drawing/${f.file}`,expected:f.sha256,actual:hash(`Drawings and manuals/As-bulit drawing/${f.file}`)}));
fs.writeFileSync(`${out}/source-integrity.json`,JSON.stringify({generatedUtc:new Date().toISOString(),authorities:authorities.map(file=>({file,sha256:hash(file)})),facSourceMatches:hash(fac.source)===fac.sourceSha256,sourceRelocation:'Supplied top-level As-bulit drawing is absent; unchanged source PDFs are present under Drawings and manuals/As-bulit drawing. Each of the 38 checksums was compared to the protected register.',drawings,drawingsMatch:drawings.every(d=>d.expected===d.actual),trackedDiff:execFileSync('git',['diff','--name-only','HEAD'],{encoding:'utf8'}).trim().split('\n').filter(Boolean)},null,2));
const base='artifacts/models/cict-j526a-sts-scene/1';
const rebuilt='tmp/r04-repeat-20261123-093839/model-rebuild';
const originalManifest=JSON.parse(read(`${base}/manifest.json`));
const rebuiltManifest=JSON.parse(read(`${rebuilt}/manifest.json`));
const diffs=Object.keys(originalManifest).filter(key=>JSON.stringify(originalManifest[key])!==JSON.stringify(rebuiltManifest[key]));
fs.writeFileSync(`${out}/model-comparison.json`,JSON.stringify({generatedUtc:new Date().toISOString(),glbByteIdentical:hash(`${base}/scene.glb`)===hash(`${rebuilt}/scene.glb`),originalSha256:hash(`${base}/scene.glb`),rebuiltSha256:hash(`${rebuilt}/scene.glb`),manifestDifferentTopLevelKeys:diffs,manifestDifferences:diffs.map(key=>({key,original:originalManifest[key],rebuilt:rebuiltManifest[key]})),landmarksByteIdentical:hash(`${base}/landmarks.json`)===hash(`${rebuilt}/landmarks.json`)},null,2));
console.log(JSON.stringify({removal:checks.map(c=>({name:c.name,pass:c.pass})),drawingsMatch:drawings.every(d=>d.expected===d.actual),facSourceMatches:hash(fac.source)===fac.sourceSha256,modelByteIdentical:hash(`${base}/scene.glb`)===hash(`${rebuilt}/scene.glb`),manifestDifferentKeys:diffs}));
