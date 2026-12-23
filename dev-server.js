// Server lokal untuk pengembangan: meniru perilaku Vercel (public/, /api/*, rewrite /admin).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(process.cwd(), 'public');
const MEDIA = path.join(process.cwd(), '.data', 'media');
const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.ico': 'image/x-icon' };

async function runApi(name, req, res) {
  const file = path.join(process.cwd(), 'api', name + '.js');
  if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('Not found'); }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const buf = Buffer.concat(chunks);
  if ((req.headers['content-type'] || '').includes('json')) { try { req.body = buf.length ? JSON.parse(buf.toString()) : {}; } catch { req.body = {}; } }
  else req.body = buf;
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  try { await (await import(file)).default(req, res); }
  catch (e) { console.error(e); res.statusCode = 500; res.end('Server error'); }
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  let p = u.pathname;
  if (p.startsWith('/api/')) return runApi(p.slice(5).replace(/[^a-z]/g, ''), req, res);
  if (p === '/admin' || p === '/admin/') return runApi('admin', req, res);
  if (p.startsWith('/media/')) {
    const f = path.join(MEDIA, path.basename(p));
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream');
    return fs.createReadStream(f).pipe(res);
  }
  if (p === '/') p = '/index.html';
  const f = path.join(PUB, path.normalize(p));
  if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log('Dev server: http://localhost:' + PORT));
