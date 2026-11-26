import { validate as oldV } from './validate-90d.mjs';
import { validate as newV } from './validate-new.mjs';
const qc = 'F:/CODEX/EQ_MAINTENANCE/artifacts/models/cict-j526a-sts-scene/1';
const rtg = 'F:/CODEX/EQ_MAINTENANCE/artifacts/models/cict-zp12-1874-rtg-provisional/1';
const a = oldV(qc), b = newV(qc);
const sig = (r) => r.results.map((x) => x.id + ':' + x.pass + ':' + JSON.stringify(x.detail)).sort();
const sa = sig(a), sb = sig(b);
console.log('QC old', a.status, a.results.length, 'new', b.status, b.results.length, 'identical', JSON.stringify(sa) === JSON.stringify(sb));
console.log('only old', sa.filter((x) => !sb.includes(x)).map(s=>s.slice(0,120)));
console.log('only new', sb.filter((x) => !sa.includes(x)).map(s=>s.slice(0,120)));
const r = newV(rtg);
console.log('RTG new', r.status, r.results.length, 'failed', r.results.filter((x) => !x.pass).map((x) => x.id), r.counts);
let oldRtg; try { oldRtg = oldV(rtg); console.log('RTG with 90d47ce validator', oldRtg.status, oldRtg.results.filter((x) => !x.pass).map((x) => x.id)); } catch (e) { console.log('RTG with 90d47ce validator throws', String(e.message).slice(0, 120)); }
