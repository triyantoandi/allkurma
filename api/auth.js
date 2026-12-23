import { currentUser, login, makeToken, setSession, clearSession, csrfOk, clientIp, throttle, permsOf, hashPassword, checkPassword, getCol, setCol } from '../lib/auth.js';
import { storageMode } from '../lib/db.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const a = new URL(req.url, 'http://x').searchParams.get('a');
  try {
    if (req.method === 'GET' && a === 'me') {
      const u = await currentUser(req);
      // 200 + ok:false (bukan 401) supaya halaman toko tidak mencatat error di konsol
      return res.json(u ? { ok: true, user: u, perms: permsOf(u.role), storage: storageMode() } : { ok: false });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!csrfOk(req)) return res.status(403).json({ error: 'Permintaan ditolak' });

    if (a === 'login') {
      if (!process.env.SESSION_SECRET) return res.status(500).json({ error: 'Server belum dikonfigurasi: SESSION_SECRET belum diisi' });
      const ip = clientIp(req);
      if (throttle('login:' + ip, 8, 15 * 60 * 1000)) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' });
      const { username, password } = req.body || {};
      const u = await login(username, password);
      if (!u) { await new Promise((r) => setTimeout(r, 700)); return res.status(401).json({ error: 'Username atau kata sandi salah' }); }
      setSession(req, res, makeToken(u));
      return res.json({ ok: true, user: { id: u.id, username: u.username, name: u.name, role: u.role } });
    }
    if (a === 'logout') { clearSession(req, res); return res.json({ ok: true }); }

    if (a === 'password') {
      const me = await currentUser(req);
      if (!me) return res.status(401).json({ error: 'Belum login' });
      const { old, next } = req.body || {};
      if (String(next || '').length < 8) return res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter' });
      const users = await getCol('users');
      const u = users.find((x) => x.id === me.id);
      if (!u || !checkPassword(String(old || ''), u.hash)) return res.status(400).json({ error: 'Kata sandi lama salah' });
      u.hash = hashPassword(String(next)); u.sv = (u.sv || 0) + 1; // semua sesi lama otomatis tidak berlaku
      await setCol('users', users);
      setSession(req, res, makeToken(u));
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Aksi tidak dikenal' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message === 'BLOB_NOT_CONNECTED' ? 'Vercel Blob belum tersambung ke proyek' : 'Kesalahan server' });
  }
}
