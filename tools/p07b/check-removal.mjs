// P07B source/package inspection. No network, database, or external service access.
// node tools/p07b/check-removal.mjs [localPublishDir] [outJson]
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const publish = path.resolve(process.argv[2] || 'tmp/p07b-publish');
const out = path.resolve(process.argv[3] || 'docs/evidence/P07B/removal-scan.json');
const skip = new Set(['node_modules', 'bin', 'obj', 'wwwroot', 'dist', 'dist-prototype']);
function files(dir, sourceTree = true) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? sourceTree && skip.has(e.name) ? [] : files(path.join(dir, e.name), sourceTree) : [path.join(dir, e.name)]);
}
const relative = f => path.relative(root, f).replaceAll('\\', '/');
const source = files(path.join(root, 'src')).filter(f => /\.(cs|csproj|json|ts|tsx|css|html|mjs)$/.test(f) && !/\.test\.tsx?$/.test(f));
const backend = source.filter(f => f.endsWith('.cs'));
const checks = [];
const check = (name, matches, detail = {}) => { checks.push({ name, pass: matches.length === 0, matches, ...detail }); };
const hits = (list, re) => list.filter(f => re.test(fs.readFileSync(f, 'utf8'))).map(relative);
check('No application HTTP client, hosted service or scheduler registration/type in backend', hits(backend, /\b(HttpClient|IHttpClientFactory|BackgroundService|IHostedService|AddHostedService|AddHttpClient)\b/));
check('No withdrawn connector/config/schema/dependency in backend or manifests', hits(source.filter(f => /\.(cs|csproj|json)$/.test(f)), /\bcmms\b|zmms\.lk|Hangfire|Quartz/i));
check('No daily EQ list/source/automatic controls in runtime web (redirect names excluded)', hits(source.filter(f => /\.(tsx?|css|html)$/.test(f)), /Sync now|Back to automatic|CMMS account|Daily work|sync-health|status-source/i));
// Migration column declarations are schema, not status mutations; they remain included in the connector/schema scan above.
const writers = backend.filter(f => !relative(f).includes('/Migrations/') && /(?:\.|\s)CurrentStatus\s*=(?!=)/.test(fs.readFileSync(f, 'utf8'))).map(relative).sort();
check('Current status writes are confined to explicit equipment initialization/reactivation and StatusWork', writers.filter(f => ![
  'src/Cict.EqMaintenance.Infrastructure/Admin/FleetAdmin.Equipment.cs', 'src/Cict.EqMaintenance.Infrastructure/Work/StatusWork.cs',
].includes(f)), { writers });
const packaged = files(publish, false);
check('Release files have no connector/test/prototype artifact', packaged.filter(f => /cmms|zmms|prototype|walkthrough|TestHost|IntegrationTests/i.test(path.basename(f))).map(relative));
check('Published config/dependency manifests contain no CMMS requirement', hits(packaged.filter(f => f.endsWith('.json')), /\bcmms\b|zmms\.lk|Hangfire|Quartz/i));
check('Published web contains no external CMMS host', hits(files(path.join(publish, 'wwwroot')).filter(f => /\.(js|css|html|svg)$/.test(f)), /zmms\.lk/i));
const report = { generatedUtc: new Date().toISOString(), scope: 'Current application source and local Release publish only; protected sources and historical records preserved',
  sourceFiles: source.length, publishedFiles: packaged.length, checks, passed: checks.filter(c => c.pass).length, total: checks.length };
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`${report.passed}/${report.total} removal/package checks passed; ${source.length} source files, ${packaged.length} published files`);
process.exit(report.passed === report.total ? 0 : 1);
