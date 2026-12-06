// Demo-U2: serves a built demo site like GitHub Pages (static files under a sub-path, 404.html for unknown paths, .gz served as is,
// no Content-Encoding) on 127.0.0.1 only. Usage: node tools/demo/serve.mjs <siteDir> [port=5470] [base=/EQ_MAINTENANCE/]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const site = path.resolve(process.argv[2] ?? 'tmp/demo-u2/site');
const port = Number(process.argv[3] ?? 5470);
const base = process.argv[4] ?? '/EQ_MAINTENANCE/';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.gz': 'application/gzip', '.glb': 'model/gltf-binary', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (!rel.startsWith(base)) { res.writeHead(302, { location: base }); return res.end(); }
  rel = rel.slice(base.length);
  let file = path.resolve(site, rel);
  if (!file.startsWith(site)) { res.writeHead(400); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  let status = 200;
  if (!fs.existsSync(file)) { status = 404; file = path.join(site, '404.html'); console.log(`404 ${url.pathname}`); }
  res.writeHead(status, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`demo site ${site} on http://127.0.0.1:${port}${base}`));
