// P11 production-build exclusion scan of a local Release publish folder (not a release package and not deployed; OPS05 stays P12).
// Usage: node tools/p11/release-scan.mjs tmp/p11/publish-release docs/evidence/P11/release-scan.json
// Reports: test assemblies/handlers, development auth bypass strings, prototype/fixture data in the SPA, credentials/connection strings
// in configuration, external URLs in the shell/bundle, wwwroot completeness and which assemblies still contain fixture-seeder code.
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] ?? 'tmp/p11/publish-release');
const out = path.resolve(process.argv[3] ?? 'docs/evidence/P11/release-scan.json');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(dir); const rel = (f) => path.relative(dir, f).replaceAll('\\', '/');
const checks = []; const add = (id, name, ok, detail) => { checks.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };
const binHits = (needle) => files.filter((f) => /\.(dll|exe)$/i.test(f)).filter((f) => fs.readFileSync(f).includes(Buffer.from(needle, 'utf16le')) || fs.readFileSync(f).includes(Buffer.from(needle, 'utf8'))).map(rel);

add('R1', 'No test assemblies, xUnit, MVC testing host or AdminCli in the host publish', !files.some((f) => /(Tests?\.dll|xunit|Mvc\.Testing|TestHost|AdminCli)/i.test(rel(f))), files.filter((f) => /(Tests?\.dll|xunit|Mvc\.Testing|TestHost|AdminCli)/i.test(rel(f))).map(rel));
add('R2', 'No test authentication handler/header scheme in published assemblies', binHits('TestHeaderAuthHandler').length === 0 && binHits('TestHeaders').length === 0, { TestHeaderAuthHandler: binHits('TestHeaderAuthHandler'), TestHeaders: binHits('TestHeaders') });
const settings = files.filter((f) => /appsettings.*\.json$/i.test(f)).map((f) => ({ file: rel(f), text: fs.readFileSync(f, 'utf8') }));
const secretLike = settings.filter((s) => !/Example/i.test(s.file)).filter((s) => /(Password|Pwd|User ID|AccountKey|SharedAccessKey)\s*=/i.test(s.text) || /"(Credential|ClientSecret|Secret)"\s*:\s*"[^"]{8,}"/i.test(s.text) || /Server=[^";]+;[^"]*Database=/i.test(s.text));
add('R3', 'Runtime configuration files contain no credentials or concrete connection strings', secretLike.length === 0, { files: settings.map((s) => s.file), flagged: secretLike.map((s) => s.file) });
add('R3b', 'Placeholder/development example configuration is not part of the publish output (finding if present)', !settings.some((s) => /Example/i.test(s.file)), { present: settings.filter((s) => /Example/i.test(s.file)).map((s) => s.file), note: 'Placeholders only (no secret); exclude from the P12 release package.' });
const web = files.filter((f) => /wwwroot\/.+\.(js|css|html)$/i.test(rel(f)));
const webText = web.map((f) => ({ f: rel(f), t: fs.readFileSync(f, 'utf8') }));
const proto = webText.filter((x) => /Prototype - synthetic data|prototype\.user|SYN-(QC|RTG|ES)\d|U1 development records|Duplicate trolley wheel replacement request/i.test(x.t)).map((x) => x.f);
add('R4', 'SPA bundle has no prototype banner, prototype users or development seed data', web.length > 0 && proto.length === 0, { webFiles: web.length, flagged: proto });
const ext = webText.flatMap((x) => [...x.t.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)/gi)].map((m) => `${x.f}: ${m[1]}`)).filter((u) => !/www\.w3\.org/.test(u));
const fontFaces = webText.filter((x) => /@font-face/i.test(x.t)).map((x) => x.f);
add('R5', 'No external script/style/image/font references in the shell or bundle', ext.length === 0 && fontFaces.length === 0, { external: ext.slice(0, 5), fontFaceFiles: fontFaces });
add('R6', 'Withdrawn CMMS host absent from published code and configuration', binHits('zmms.lk').length === 0 && !webText.some((x) => /zmms\.lk/i.test(x.t)) && !settings.some((s) => /zmms/i.test(s.text)), { assemblies: binHits('zmms.lk') });
add('R7', 'Published wwwroot has index.html under /eq-maintenance/assets/', fs.existsSync(path.join(dir, 'wwwroot', 'index.html')) && fs.readFileSync(path.join(dir, 'wwwroot', 'index.html'), 'utf8').includes('/eq-maintenance/assets/'), {});
const seederIn = binHits('FixtureSeeder');
add('R8', 'Development fixture seeder code is not shipped in the host publish (finding if present; reachable only from AdminCli)', seederIn.length === 0, { assembliesContainingFixtureSeeder: seederIn, note: 'FixtureSeeder lives in Cict.EqMaintenance.Infrastructure; the host registers no endpoint or service for it. Decide in P12 whether to move it to AdminCli/dev-only assembly.' });
add('R9', 'Development-only insecure HTTP switch is not enabled by shipped runtime appsettings', !settings.filter((s) => !/Example/i.test(s.file)).some((s) => /AllowInsecureHttpForDevelopment"\s*:\s*true/i.test(s.text)), {});
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ generatedUtc: new Date().toISOString(), publishDir: path.relative(process.cwd(), dir).replaceAll('\\', '/'), files: files.length, bytes: files.reduce((a, f) => a + fs.statSync(f).size, 0), checks }, null, 2));
console.log(`${checks.filter((c) => c.result === 'PASS').length}/${checks.length} PASS`);
