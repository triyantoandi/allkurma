import crypto from 'node:crypto';
import { getCol, setCol, nextId } from './data.js';

const secret = () => process.env.SESSION_SECRET || '';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const mac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('base64url');
const TTL = 8 * 3600; // detik

// ---- hak akses per peran ----
const ALL = ['dashboard', 'products', 'brands', 'categories', 'banners', 'orders', 'inventory', 'coupons', 'shipping', 'payments', 'reports', 'settings', 'users'];
const ROLE_RW = {
  owner: ALL,
  admin: ALL.filter((r) => r !== 'users'),
  staff: ['dashboard', 'products', 'orders', 'inventory'],
  viewer: [],
};
const ROLE_R = {
  owner: ALL,
  admin: ALL.filter((r) => r !== 'users'),
  staff: ['dashboard', 'products', 'orders', 'inventory', 'brands', 'categories'],
  viewer: ALL.filter((r) => !['users', 'settings'].includes(r)),
};
export const ROLES = ['owner', 'admin', 'staff', 'viewer'];
export const can = (role, res, write) => (write ? ROLE_RW : ROLE_R)[role]?.includes(res) || false;
export const permsOf = (role) => Object.fromEntries(ALL.map((r) => [r, { r: can(role, r, false), w: can(role, r, true) }]));

// ---- kata sandi ----
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
export function checkPassword(pw, stored) {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const a = crypto.scryptSync(pw, salt, 64), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function safeEq(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// ---- sesi (cookie HttpOnly bertanda tangan; dicek ulang ke data pengguna di setiap permintaan) ----
export function makeToken(u) {
  const p = b64({ u: u.id, v: u.sv || 0, e: Math.floor(Date.now() / 1000) + TTL });
  return p + '.' + mac(p);
}
function readToken(t) {
  if (!secret() || !t) return null;
  const [p, s] = String(t).split('.');
  if (!p || !s || s.length !== mac(p).length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(mac(p)))) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.e > Date.now() / 1000 ? o : null; } catch { return null; }
}
export function parseCookies(req) {
  const o = {};
  String(req.headers.cookie || '').split(';').forEach((c) => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
  return o;
}
const secure = (req) => !!process.env.VERCEL || req.headers['x-forwarded-proto'] === 'https';
export function setSession(req, res, token) {
  res.setHeader('Set-Cookie', `ks=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL}${secure(req) ? '; Secure' : ''}`);
}
export function clearSession(req, res) {
  res.setHeader('Set-Cookie', `ks=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure(req) ? '; Secure' : ''}`);
}
export async function currentUser(req) {
  const t = readToken(parseCookies(req).ks);
  if (!t) return null;
  const u = (await getCol('users')).find((x) => x.id === t.u && x.active !== false && (x.sv || 0) === t.v);
  return u ? { id: u.id, username: u.username, name: u.name, role: u.role } : null;
}

// ---- perlindungan CSRF dan pembatasan percobaan login ----
export function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
export const csrfOk = (req) => sameOrigin(req) && req.headers['x-requested-with'] === 'XMLHttpRequest';
export const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

const tries = new Map();
export function throttle(key, max, windowMs) {
  const now = Date.now(), r = tries.get(key) || { n: 0, t: now };
  if (now - r.t > windowMs) { r.n = 0; r.t = now; }
  r.n++; tries.set(key, r);
  if (tries.size > 5000) tries.clear();
  return r.n > max;
}

// ---- login (termasuk pembuatan pemilik pertama dari ADMIN_PASSWORD) ----
export async function login(username, password) {
  const users = await getCol('users');
  username = String(username || '').trim().toLowerCase();
  if (users.length === 0) {
    const pw = process.env.ADMIN_PASSWORD;
    if (pw && username === 'admin' && safeEq(password, pw)) {
      const owner = { id: 1, username: 'admin', name: 'Pemilik', role: 'owner', active: true, sv: 0, hash: hashPassword(String(password)), created: new Date().toISOString() };
      await setCol('users', [owner]);
      return owner;
    }
    return null;
  }
  const u = users.find((x) => x.username === username && x.active !== false);
  if (!u) { hashPassword('x'); return null; } // samakan waktu respons
  return checkPassword(String(password), u.hash) ? u : null;
}
export { nextId, getCol, setCol };
