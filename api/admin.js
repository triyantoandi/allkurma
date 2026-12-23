import fs from 'node:fs';
import path from 'node:path';
import { currentUser } from '../lib/auth.js';

const read = (f) => fs.readFileSync(path.join(process.cwd(), 'admin', f), 'utf8');

// /admin dirender oleh server: tanpa sesi yang sah, yang dikirim hanya halaman login.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  let user = null;
  try { user = await currentUser(req); } catch (e) { console.error(e); }
  res.statusCode = 200;
  res.end(read(user ? 'app.html' : 'login.html'));
}
