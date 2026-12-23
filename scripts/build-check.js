// Pemeriksaan "build" untuk proyek ini (tanpa langkah kompilasi): sintaks, berkas, rute, dan modul API.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

let fail = 0;
const ok = (m) => console.log('OK    ' + m);
const bad = (m) => { fail++; console.log('GAGAL ' + m); };

for (const f of ['public/index.html', 'admin/app.html', 'admin/login.html']) {
  const html = fs.readFileSync(f, 'utf8');
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach((m, i) => {
    try { new vm.Script(m[1]); ok(`sintaks JavaScript ${f} #${i + 1}`); } catch (e) { bad(`sintaks ${f} #${i + 1}: ${e.message}`); }
  });
}
for (const id of ['grid', 'tabs', 'cats', 'admbtn', 'cos']) fs.readFileSync('public/index.html', 'utf8').includes(`id="${id}"`) ? ok('storefront #' + id) : bad('storefront #' + id);
for (const id of ['nav', 'view', 'md', 'lo']) fs.readFileSync('admin/app.html', 'utf8').includes(`id="${id}"`) ? ok('admin #' + id) : bad('admin #' + id);

const cfg = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
(cfg.rewrites || []).some((r) => r.source === '/admin' && r.destination === '/api/admin') ? ok('rewrite /admin -> /api/admin') : bad('rewrite /admin belum ada');
cfg.functions?.['api/admin.js']?.includeFiles ? ok('admin/** disertakan ke fungsi /api/admin') : bad('includeFiles untuk api/admin.js belum ada');

process.env.SESSION_SECRET ||= 'check-only';
for (const f of fs.readdirSync('api')) {
  try { await import(path.resolve('api', f)); ok('api/' + f); } catch (e) { bad('api/' + f + ': ' + e.message); }
}
for (const f of fs.readdirSync('public/img')) if (!fs.statSync('public/img/' + f).size) bad('gambar kosong ' + f);
ok('gambar bawaan: ' + fs.readdirSync('public/img').length + ' berkas');
if (fail) { console.log(`\nPemeriksaan gagal: ${fail} masalah`); process.exit(1); }
console.log('\nPemeriksaan lolos.');
