import fs from 'node:fs';
const out='docs/evidence/R04/repeat-20261123-61sol-093839';
const runs=JSON.parse(fs.readFileSync(`${out}/walkthrough-exits.json`));
if(runs.length!==9) throw new Error('Wait for the full nine-run suite before generating final coverage');
const summary=runs.map(r=>{
 const data=JSON.parse(fs.readFileSync(`${out}/${r.name}/result.json`));
 const results=data.results??data.checks;
 if(!Array.isArray(results)) throw new Error(`Unknown result shape: ${r.name}`);
 return {...r,summary:data.summary,passed:results.filter(x=>x.result==='PASS'||x.pass===true).length,failed:results.filter(x=>x.result==='FAIL'||x.pass===false).map(x=>({id:x.id,name:x.name,detail:x.detail})),total:results.length};
});
const historyPath=`${out}/history-race/result.json`;
const additionalRuns=[];
if(fs.existsSync(historyPath)){
 const data=JSON.parse(fs.readFileSync(historyPath));
 additionalRuns.push({name:'history-race',command:`node tmp/r04-repeat-20261123-093839/history-race.mjs ${out}/history-race`,exit:0,finishedUtc:data.generatedUtc,summary:data.summary,passed:data.results.filter(x=>x.result==='PASS').length,total:data.results.length,failed:data.results.filter(x=>x.result==='FAIL')});
}
fs.writeFileSync(`${out}/review-summary.json`,JSON.stringify({generatedUtc:new Date().toISOString(),runs:summary,additionalRuns},null,2));
console.log(JSON.stringify(summary.map(r=>({name:r.name,exit:r.exit,passed:r.passed,total:r.total,failed:r.failed})),null,2));
if(summary.some(r=>r.failed.length)) throw new Error('Investigate failures before writing acceptance verdict');
if(additionalRuns.some(r=>r.failed.length)) throw new Error('Investigate additional-run failures');
const original=fs.readFileSync('documents/prompt-pack/ACCEPTANCE_CHECKLIST.md','utf8');
const cases=[...original.matchAll(/^\| ((?:SRC|AUTH|ADM|JOB|HIS|VIS|FILE|OPS|ACC|AM|SP|FAC|FDB)\d{2}) \| ([^|]+) \|/gm)].map(m=>({id:m[1],requirements:m[2].trim()}));
const groups={
 SRC:['Source review, Admin SQL/API/browser','admin/result.json','Catalogue, applicability and qualified source facts verified.'],
 AUTH:['Auth SQL/API tests and provisioned browser roles','validation.log','Role, profile, audience and CSRF refusals verified locally.'],
 ADM:['Admin SQL/API/browser','admin/result.json','Explicit status, stable instances, imports, source conflicts and Access verified.'],
 JOB:['Transactional SQL tests and EQ work/status browser','eq-work/result.json','Persisted manual work/status, retry, concurrency, rollback and corrections verified.'],
 HIS:['History SQL/API/browser and two-QC viewer','files-history/result.json','Equipment-specific exact/descendant history and empty states verified.'],
 VIS:['Source/model validation, SQL/API and real WebGL browser','qc-viewer/result.json','Versioned identity, picking, fallback, cancellation and disposal verified.'],
 FILE:['Host SQL/API and protected evidence browser','files-history/result.json','Authorized storage, uploads, refusals, ranges and unavailable states verified.'],
 OPS:['Host SQL/API/browser and source/bundle inspection','dashboards/result.json','Local fleet counts, refresh and routing verified.'],
 ACC:['Access SQL/API and Admin/role browser','admin/result.json','Role ceilings, optional FAC master right, revocation and route denials verified.'],
 AM:['Source scan and status/dashboard/QC browser','manual-status/result.json','Current management scope and retained EQ/FAC behavior verified.'],
 SP:['SQL transaction/prediction tests and EQ/browser','eq-work/result.json','Independent register, atomic completion and retained prior values verified.'],
 FAC:['FAC SQL/API/browser with 114-row import and photos','fac/result.json','Import, cycle, progress, undo, correction, photos and export verified.'],
 FDB:['Dashboard SQL/API/browser','dashboards/result.json','KPI reconciliation, motion, refresh, TV and phone behavior verified.'],
};
const limits={
 AUTH01:['BLOCKED','Actual Portal launcher sign-in was not rerun; local browser uses a test issuer stand-in. R03 remains the recorded prior local gate.'],
 AUTH05:['BLOCKED','Live-issuer token test skipped without EQ_P05_LIVE_TOKENS; actual Portal password/logout/refresh workflow not rerun. Local session/security tests passed.'],
 AUTH07:['BLOCKED','Current deployed consumer matrix and shared enablement were not tested; G1 remains P12/R05 under D-269. Local compatibility tests passed.'],
 OPS02:['BLOCKED','Keyboard and responsive checks ran; full screen-reader/manual accessibility acceptance remains P11.'],
 OPS03:['BLOCKED','Development headless browser counters only; no agreed office desktop/GPU measurement.'],
 OPS04:['BLOCKED','Protected deep links and local routes verified with a test issuer; actual Portal sign-in/out and an OS-level offline rehearsal were not repeated.'],
 OPS05:['NOT RUN','No clean-restore release-package inspection in this read-only R04. Debug build and host bundle guard passed; release work belongs to P12/R05.'],
 OPS06:['NOT RUN','No isolated IIS release/rollback rehearsal in R04; target-environment work remains P12/R05.'],
 FDB05:['BLOCKED','Authenticated TV behavior passed, but this review did not repeat the 30-minute soak; prior P09 builder evidence is not claimed as a fresh reviewer result.'],
};
const date='2026-11-23';
const lines=['# R04 repeat acceptance coverage','',`Candidate: 4abd4cf37846fbf8302758b232022ea55431dbd2. Date: ${date}. ${cases.length} permanent cases mapped. This table records local R04 evidence; it does not declare all Stage 1, target-environment or production acceptance complete.`, '', 'Environment: current Debug EQ host on loopback, real marked dedicated SQL Server LocalDB databases and protected stores; synthetic records and locally provisioned authenticated roles. Test-host suites use their isolated test authentication; browser runs use signed shared cookies from a local issuer stand-in. Exact databases/ports and command results are in review-summary.json.', '', '| Case | Status | Method | Environment/database | Artifact/test | Actual result | Date | Remaining issue |','|---|---|---|---|---|---|---|---|'];
for(const c of cases){
 const prefix=c.id.match(/^[A-Z]+/)[0]; const [method,evidence,result]=groups[prefix]; const limit=limits[c.id];
 lines.push(`| ${c.id} (${c.requirements}) | ${limit?.[0]??'PASS'} | ${method} | Dedicated LocalDB (review-summary.json) | [${evidence}](${evidence}) + [SQL/web](validation.log) | ${result} | ${date} | ${limit?.[1]??'No defect found in the evaluated local case.'} |`);
}
lines.push('','HIS01/HIS05/HIS06 additionally use the separate fresh two-QC replacement and delayed-history checks in [history-race/result.json](history-race/result.json). AM08/AM09 additionally use the desktop/phone workbook checks in qc-viewer/result.json. FAC03/FAC04/FAC05/FAC07 additionally use fac-repairs/result.json, guard-repairs/result.json and FacCompletionRegressionTests in the full SQL run. VIS05 additionally uses guard-repairs/result.json and SceneViewerTests/SceneVersionTests. AM02/AM03/AM06 additionally use removal-source-scan.json and manual-status/result.json. VIS01/VIS02/VIS09 additionally use model-validation.json, model-comparison.json, source-integrity.json and the source-image/geometry review described in REPORT.md.','');
fs.writeFileSync(`${out}/acceptance-matrix.md`,lines.join('\n'));
