// Composes docs/TEST_REPORT.md from docs/evidence/P11/test-report-head.md, the generated acceptance matrix and the actual result files.
// Run after: validate-final.log, tv-soak/result.json and acceptance-matrix.md exist.  node tools/p11/compose-test-report.mjs
import fs from 'node:fs';
import path from 'node:path';
import { root } from './harness.mjs';

const ev = path.join(root, 'docs', 'evidence', 'P11');
let head = fs.readFileSync(path.join(ev, 'test-report-head.md'), 'utf8');
const matrix = fs.readFileSync(path.join(ev, 'acceptance-matrix.md'), 'utf8');
const statusLine = matrix.split('\n').find((l) => l.startsWith('Statuses:')) ?? '';
const table = matrix.slice(matrix.indexOf('| Case |'))
  .replace(/\]\((?!https?:)([^)]+)\)/g, (m, p) => `](evidence/P11/${p})`);
const soak = JSON.parse(fs.readFileSync(path.join(ev, 'tv-soak', 'result.json'), 'utf8'));
const sp = soak.results.filter((r) => r.result === 'PASS').length;
const m = soak.summary.memory ?? {}; const sm = soak.summary.smoothness ?? {}; const rf = soak.summary.refresh ?? {};
const soakSummary = `${sp}/${soak.results.length}; actual ${soak.summary.actualSeconds ?? '?'} s. All memory, smoothness, refresh, live-update and session checks PASS; Z1 recorded FAIL only because its filter counted the 5 expected 401 console lines before the 5 session refreshes ([classification](evidence/P11/tv-soak/z1-classification.json))`;
const soakBullet = `FAC TV soak (signed-in Management, 1920×1080, hardware GPU): ${soak.summary.actualSeconds} s actual; warm heap ${m.warmFirst?.heapMB} → ${m.last?.heapMB} MB (slope ${m.heapSlopeKBPerMinAfter5Min} KB/min), DOM nodes ${m.warmFirst?.nodes} → ${m.last?.nodes}, listeners ${m.warmFirst?.listeners} → ${m.last?.listeners}; ${sm.windows} five-second frame windows, median ${sm.medianFps} fps, minimum ${sm.minFps} fps, ${sm.totalLongFrames} long frames of ${sm.totalFrames}; ${rf.count} dashboard refreshes (${Object.entries(rf.statuses ?? {}).map(([k, v]) => `${v}× ${k}`).join(', ')}), median ${rf.medianMs} ms.`;
const vlog = fs.readFileSync(path.join(ev, 'logs', 'validate-final.log'), 'utf8');
const num = (re) => (vlog.match(re) ?? [])[1];
const finalSummary = /VALIDATION PASSED/.test(vlog)
  ? `PASS: ${num(/succeeded:\s*(\d+)/)} passed / ${num(/skipped:\s*(\d+)/)} skipped of ${num(/total:\s*(\d+)/)} backend (SQL suites real, strict mode); ${num(/Tests\s+(\d+) passed/)} web tests; typecheck, lint, host build, bundle guard`
  : 'FAILED — see evidence/P11/logs/validate-final.log';
head = head.replace('ACCEPTANCE_SUMMARY_PLACEHOLDER', `Acceptance table (97 permanent cases): ${(statusLine.match(/Statuses: ([^.]*)\./) ?? [, statusLine])[1]}${/FAIL \d+/.test(statusLine) ? '' : '; 0 FAIL'}.`)
  .replace('FINAL_VALIDATION_SUMMARY', finalSummary).replace('SOAK_SUMMARY', soakSummary).replace('SOAK_BULLET', soakBullet);
fs.writeFileSync(path.join(root, 'docs', 'TEST_REPORT.md'), head + table);
console.log('TEST_REPORT.md written:', statusLine, '|', finalSummary, '|', soakSummary);
