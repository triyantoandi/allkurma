import { currentUser, can, csrfOk, hashPassword, ROLES, getCol, setCol, nextId } from '../lib/auth.js';
import { allOrders, updateOrder, deleteOrder, STATUSES, PAID } from '../lib/orders.js';

const MEDIA = /^(https:\/\/|\/img\/|\/media\/)/;
const RES = {
  products: { perm: 'products', search: ['t', 'b', 'cg', 'k'], filters: ['b', 'cg', 'show'], sort: 'id', dir: -1,
    schema: { t: 's!', b: 's', cg: 's', k: 's', p: 'n!', dc: 'n', r: 'n', d: 't', stock: 'n', show: 'b', img: 'url', m: 'media' },
    defaults: { show: true, dc: 0, stock: null, img: '', m: [], d: '' } },
  brands: { perm: 'brands', search: ['name', 'note'], filters: ['nav'], sort: 'id', dir: 1, unique: 'name',
    schema: { name: 's!', note: 's', nav: 'b' }, defaults: { nav: false, note: '' } },
  categories: { perm: 'categories', search: ['name'], filters: [], sort: 'id', dir: 1, unique: 'name', schema: { name: 's!' }, defaults: {} },
  banners: { perm: 'banners', search: ['a'], filters: ['on'], sort: 'order', dir: 1,
    schema: { s: 'url!', a: 's', on: 'b', order: 'n' }, defaults: { on: true, a: '' } },
  coupons: { perm: 'coupons', search: ['c'], filters: ['a', 't'], sort: 'id', dir: -1, unique: 'c',
    schema: { c: 's!', t: 'e:p,r', v: 'n!', m: 'n', a: 'b' }, defaults: { t: 'p', m: 0, a: true } },
  shipping: { perm: 'shipping', search: ['n'], filters: ['on'], sort: 'id', dir: 1, unique: 'n',
    schema: { n: 's!', c: 'n', on: 'b' }, defaults: { c: 0, on: true } },
  payments: { perm: 'payments', search: ['name', 'acct', 'holder'], filters: ['on'], sort: 'id', dir: 1,
    schema: { name: 's!', acct: 's!', holder: 's', on: 'b' }, defaults: { on: true, holder: '' } },
};
const SETTINGS = { name: 's!', logo: 's', tag: 's', foot: 't', url: 'https!', c: 'color', wa: 's' };

class HttpErr extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (m) => new HttpErr(400, m);

function clean(schema, body, partial) {
  const out = {}, err = [];
  for (const [k, t0] of Object.entries(schema)) {
    const req = t0.endsWith('!'), t = t0.replace(/!$/, '');
    if (!(k in body)) { if (!partial && req) err.push(`${k} wajib diisi`); continue; }
    let v = body[k];
    if (t === 's') { v = String(v ?? '').trim().slice(0, 200); }
    else if (t === 't') { v = String(v ?? '').trim().slice(0, 5000); }
    else if (t === 'n') {
      if (v === '' || v == null) v = null;
      else { v = Number(v); if (!isFinite(v) || v < 0 || v > 1e10) { err.push(`${k}: angka tidak valid`); continue; } }
      if (req && v === null) err.push(`${k} wajib diisi`);
    }
    else if (t === 'b') v = v === true || v === 'true';
    else if (t === 'url' || t === 'https') {
      v = String(v ?? '').trim();
      if (v && !(t === 'https' ? /^https:\/\//.test(v) : MEDIA.test(v))) err.push(`${k}: alamat tidak valid`);
    }
    else if (t === 'color') { v = String(v ?? '').trim(); if (!/^#[0-9a-f]{6}$/i.test(v)) err.push('Warna harus berformat #rrggbb'); }
    else if (t === 'media') v = Array.isArray(v) ? v.slice(0, 20).filter((m) => m && MEDIA.test(String(m.id))).map((m) => ({ id: String(m.id), v: !!m.v })) : [];
    else if (t.startsWith('e:')) { if (!t.slice(2).split(',').includes(v)) err.push(`${k} tidak valid`); }
    if ((t === 's' || t === 'url' || t === 'https') && req && !v) err.push(`${k} wajib diisi`);
    out[k] = v;
  }
  if (err.length) throw bad(err.join('; '));
  return out;
}

function listOf(arr, def, q) {
  let a = arr;
  const s = (q.get('q') || '').toLowerCase().trim();
  if (s) a = a.filter((x) => def.search.some((k) => String(x[k] ?? '').toLowerCase().includes(s)));
  for (const f of def.filters || []) {
    const v = q.get('f_' + f);
    if (v) a = a.filter((x) => String(x[f] ?? (['show', 'on', 'a'].includes(f) ? true : '')) === v);
  }
  a = [...a].sort((x, y) => ((x[def.sort] ?? 0) > (y[def.sort] ?? 0) ? 1 : -1) * def.dir);
  return paginate(a, q);
}
function paginate(a, q) {
  const per = Math.min(100, Math.max(1, +q.get('per') || 10));
  const pages = Math.max(1, Math.ceil(a.length / per));
  const page = Math.min(pages, Math.max(1, +q.get('page') || 1));
  return { items: a.slice((page - 1) * per, page * per), total: a.length, page, per, pages };
}

async function refCheck(name, p) {
  if (p.b) { const b = await getCol('brands'); if (!b.some((x) => x.name === p.b)) throw bad('Merek tidak ada di Manajemen Merek'); }
  if (p.cg) { const c = await getCol('categories'); if (!c.some((x) => x.name === p.cg)) throw bad('Kategori tidak ada di menu Kategori'); }
}
function tidy(name, o) {
  if (name === 'products') {
    if (o.p != null) o.p = Math.round(o.p);
    if ('dc' in o) o.dc = Math.min(100, Math.round(o.dc || 0));
    if ('r' in o && o.r != null) o.r = Math.min(5, o.r);
    if ('stock' in o && o.stock != null) o.stock = Math.round(o.stock);
  }
  if (name === 'coupons') {
    if (o.c) o.c = o.c.toUpperCase().replace(/\s/g, '');
    if (o.t === 'p' && o.v > 100) o.v = 100;
  }
  return o;
}

const sum = (a, f) => a.reduce((x, o) => x + f(o), 0);
const wibDay = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);

async function dashboard() {
  const [orders, products] = await Promise.all([allOrders(), getCol('products')]);
  const ym = wibDay(new Date().toISOString()).slice(0, 7);
  const paid = orders.filter((o) => PAID.includes(o.status));
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, orders.filter((o) => o.status === s).length]));
  const low = products.filter((p) => p.stock != null && p.stock > 0 && p.stock <= 5);
  const out = products.filter((p) => p.stock != null && p.stock <= 0);
  return {
    counts: { products: products.length, hidden: products.filter((p) => p.show === false).length, low: low.length, out: out.length, orders: orders.length, new: byStatus.baru },
    revenue: { month: sum(paid.filter((o) => wibDay(o.createdAt).startsWith(ym)), (o) => o.total), total: sum(paid, (o) => o.total) },
    byStatus, recent: orders.slice(0, 6), attention: [...out, ...low].slice(0, 8).map((p) => ({ id: p.id, t: p.t, stock: p.stock })),
  };
}

async function reports(q) {
  const from = q.get('from') || '0000-00-00', to = q.get('to') || '9999-99-99';
  const all = (await allOrders()).filter((o) => { const d = wibDay(o.createdAt); return d >= from && d <= to; });
  const paid = all.filter((o) => PAID.includes(o.status));
  const days = {}, top = {};
  paid.forEach((o) => {
    const d = wibDay(o.createdAt); days[d] = days[d] || { d, orders: 0, revenue: 0 }; days[d].orders++; days[d].revenue += o.total;
    o.items.forEach((it) => { top[it.id] = top[it.id] || { t: it.t, q: 0, rev: 0 }; top[it.id].q += it.q; top[it.id].rev += it.s; });
  });
  return {
    summary: { orders: all.length, paidOrders: paid.length, revenue: sum(paid, (o) => o.total), items: sum(paid, (o) => sum(o.items, (i) => i.q)),
      discount: sum(paid, (o) => o.discount || 0), shipping: sum(paid, (o) => o.ship?.c || 0), aov: paid.length ? Math.round(sum(paid, (o) => o.total) / paid.length) : 0 },
    byStatus: Object.fromEntries(STATUSES.map((s) => [s, all.filter((o) => o.status === s).length])),
    byDay: Object.values(days).sort((a, b) => (a.d < b.d ? -1 : 1)),
    top: Object.values(top).sort((a, b) => b.rev - a.rev).slice(0, 10),
    rows: all.slice(0, 2000).map((o) => ({ no: o.no, tanggal: wibDay(o.createdAt), nama: o.customer.n, wa: o.customer.w, status: o.status, total: o.total })),
  };
}

async function usersApi(req, res, q, me) {
  const id = Number(q.get('id')), users = await getCol('users');
  const pub = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active !== false, created: u.created });
  const owners = (a) => a.filter((u) => u.role === 'owner' && u.active !== false).length;
  if (req.method === 'GET') {
    const s = (q.get('q') || '').toLowerCase();
    let a = users.map(pub).filter((u) => !s || (u.username + ' ' + u.name).toLowerCase().includes(s));
    const r = q.get('f_role'); if (r) a = a.filter((u) => u.role === r);
    return paginate(a, q);
  }
  const b = req.body || {};
  if (req.method === 'POST') {
    const username = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw bad('Username 3-30 karakter: huruf kecil, angka, titik, minus, garis bawah');
    if (users.some((u) => u.username === username)) throw bad('Username sudah dipakai');
    if (String(b.password || '').length < 8) throw bad('Kata sandi minimal 8 karakter');
    if (!ROLES.includes(b.role)) throw bad('Peran tidak valid');
    const u = { id: nextId(users), username, name: String(b.name || '').trim().slice(0, 100) || username, role: b.role, active: b.active !== false, sv: 0, hash: hashPassword(String(b.password)), created: new Date().toISOString() };
    await setCol('users', [...users, u]);
    return pub(u);
  }
  const u = users.find((x) => x.id === id);
  if (!u) throw new HttpErr(404, 'Pengguna tidak ditemukan');
  if (req.method === 'PUT') {
    const next = { ...u };
    if ('name' in b) next.name = String(b.name || '').trim().slice(0, 100) || u.username;
    if ('role' in b) { if (!ROLES.includes(b.role)) throw bad('Peran tidak valid'); next.role = b.role; }
    if ('active' in b) next.active = b.active === true || b.active === 'true';
    if (b.password) { if (String(b.password).length < 8) throw bad('Kata sandi minimal 8 karakter'); next.hash = hashPassword(String(b.password)); next.sv = (u.sv || 0) + 1; }
    if (next.role !== u.role || next.active !== (u.active !== false)) next.sv = (u.sv || 0) + 1;
    const after = users.map((x) => (x.id === id ? next : x));
    if (owners(after) < 1) throw bad('Harus ada minimal satu pemilik yang aktif');
    if (id === me.id && (next.role !== u.role || next.active === false)) throw bad('Anda tidak dapat mengubah peran atau menonaktifkan akun sendiri');
    await setCol('users', after);
    return pub(next);
  }
  if (req.method === 'DELETE') {
    if (id === me.id) throw bad('Anda tidak dapat menghapus akun sendiri');
    const after = users.filter((x) => x.id !== id);
    if (owners(after) < 1) throw bad('Harus ada minimal satu pemilik yang aktif');
    await setCol('users', after);
    return { ok: true };
  }
  throw new HttpErr(405, 'Method not allowed');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const me = await currentUser(req);
    if (!me) return res.status(401).json({ error: 'Belum login' });
    const write = req.method !== 'GET';
    if (write && !csrfOk(req)) return res.status(403).json({ error: 'Permintaan ditolak' });
    const q = new URL(req.url, 'http://x').searchParams;
    const r = q.get('r'), id = Number(q.get('id'));
    const need = (perm, w = write) => { if (!can(me.role, perm, w)) throw new HttpErr(403, 'Anda tidak memiliki hak akses untuk ini'); };

    if (r === 'meta') {
      const [b, c, s] = await Promise.all([getCol('brands'), getCol('categories'), getCol('shipping')]);
      return res.json({ brands: b.map((x) => x.name), categories: c.map((x) => x.name), shipping: s.map((x) => x.n) });
    }
    if (r === 'dashboard') { need('dashboard', false); return res.json(await dashboard()); }
    if (r === 'reports') { need('reports', false); return res.json(await reports(q)); }
    if (r === 'users') { need('users'); return res.json(await usersApi(req, res, q, me)); }

    if (r === 'settings') {
      need('settings');
      const cur = await getCol('settings');
      if (!write) return res.json(cur);
      if (req.method !== 'PUT') throw new HttpErr(405, 'Method not allowed');
      const o = clean(SETTINGS, req.body || {}, true);
      if ('wa' in o) { o.wa = o.wa.replace(/[^0-9]/g, ''); if (o.wa.length < 9) throw bad('Nomor WhatsApp tidak valid'); }
      const next = { ...cur, ...o };
      await setCol('settings', next);
      return res.json(next);
    }

    if (r === 'orders') {
      need('orders');
      if (req.method === 'GET') {
        let a = await allOrders();
        const s = (q.get('q') || '').toLowerCase().trim();
        if (s) a = a.filter((o) => (o.no + ' ' + o.customer.n + ' ' + o.customer.w).toLowerCase().includes(s));
        const st = q.get('f_status'); if (st) a = a.filter((o) => o.status === st);
        return res.json(paginate(a, q));
      }
      const no = String(q.get('no') || '');
      if (req.method === 'PUT') {
        const b = req.body || {}, patch = {};
        if ('status' in b) { if (!STATUSES.includes(b.status)) throw bad('Status tidak valid'); patch.status = b.status; }
        if ('note' in b) patch.note = String(b.note || '').slice(0, 1000);
        const o = await updateOrder(no, patch);
        if (!o) throw new HttpErr(404, 'Pesanan tidak ditemukan');
        return res.json(o);
      }
      if (req.method === 'DELETE') {
        if (!['owner', 'admin'].includes(me.role)) throw new HttpErr(403, 'Hanya pemilik atau admin yang dapat menghapus pesanan');
        if (!(await deleteOrder(no))) throw new HttpErr(404, 'Pesanan tidak ditemukan');
        return res.json({ ok: true });
      }
      throw new HttpErr(405, 'Method not allowed');
    }

    if (r === 'inventory') {
      need('inventory');
      const products = await getCol('products');
      if (req.method === 'GET') {
        let a = products;
        const s = (q.get('q') || '').toLowerCase().trim();
        if (s) a = a.filter((p) => (p.t + ' ' + p.b).toLowerCase().includes(s));
        const f = q.get('f_stock');
        if (f === 'out') a = a.filter((p) => p.stock != null && p.stock <= 0);
        else if (f === 'low') a = a.filter((p) => p.stock != null && p.stock > 0 && p.stock <= 5);
        else if (f === 'ok') a = a.filter((p) => p.stock != null && p.stock > 5);
        else if (f === 'none') a = a.filter((p) => p.stock == null);
        return res.json(paginate(a.map((p) => ({ id: p.id, t: p.t, b: p.b, k: p.k, img: p.img, stock: p.stock ?? null })), q));
      }
      if (req.method !== 'PUT') throw new HttpErr(405, 'Method not allowed');
      const p = products.find((x) => x.id === id);
      if (!p) throw new HttpErr(404, 'Produk tidak ditemukan');
      const v = req.body?.stock;
      if (v === null || v === '') p.stock = null;
      else { const n = Math.round(Number(v)); if (!isFinite(n) || n < 0 || n > 1e7) throw bad('Stok harus angka 0 atau lebih'); p.stock = n; }
      await setCol('products', products);
      return res.json({ id: p.id, stock: p.stock });
    }

    const def = RES[r];
    if (!def) return res.status(404).json({ error: 'Menu tidak dikenal' });
    need(def.perm);
    const arr = await getCol(r);

    if (req.method === 'GET') {
      if (id) { const x = arr.find((y) => y.id === id); if (!x) throw new HttpErr(404, 'Data tidak ditemukan'); return res.json(x); }
      return res.json(listOf(arr, def, q));
    }
    const dupe = (o, selfId) => def.unique && o[def.unique] != null && arr.some((x) => x.id !== selfId && String(x[def.unique]).toLowerCase() === String(o[def.unique]).toLowerCase());

    if (req.method === 'POST') {
      const o = tidy(r, { ...def.defaults, ...clean(def.schema, req.body || {}, false) });
      if (dupe(o)) throw bad(`${def.unique === 'c' ? 'Kode kupon' : 'Nama'} sudah ada`);
      if (r === 'products') await refCheck(r, o);
      if (r === 'banners' && o.order == null) o.order = arr.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1;
      const rec = { id: nextId(arr), ...o };
      await setCol(r, [...arr, rec]);
      return res.status(201).json(rec);
    }
    const cur = arr.find((x) => x.id === id);
    if (!cur) throw new HttpErr(404, 'Data tidak ditemukan');

    if (req.method === 'PUT') {
      const o = tidy(r, clean(def.schema, req.body || {}, true));
      if (dupe(o, id)) throw bad('Nama atau kode sudah ada');
      if (r === 'products') await refCheck(r, o);
      const rec = { ...cur, ...o };
      await setCol(r, arr.map((x) => (x.id === id ? rec : x)));
      if ((r === 'brands' || r === 'categories') && o.name && o.name !== cur.name) { // nama berubah: ikut diperbarui di produk
        const key = r === 'brands' ? 'b' : 'cg';
        const prods = await getCol('products');
        await setCol('products', prods.map((p) => (p[key] === cur.name ? { ...p, [key]: o.name } : p)));
      }
      return res.json(rec);
    }
    if (req.method === 'DELETE') {
      if (r === 'brands' || r === 'categories') {
        const key = r === 'brands' ? 'b' : 'cg';
        const n = (await getCol('products')).filter((p) => p[key] === cur.name).length;
        if (n) throw new HttpErr(409, `Tidak bisa dihapus: masih dipakai ${n} produk. Pindahkan produknya dulu.`);
      }
      await setCol(r, arr.filter((x) => x.id !== id));
      return res.json({ ok: true });
    }
    throw new HttpErr(405, 'Method not allowed');
  } catch (e) {
    if (e instanceof HttpErr) return res.status(e.code).json({ error: e.message });
    console.error(e);
    const msg = e.message === 'BLOB_NOT_CONNECTED' ? 'Vercel Blob belum tersambung ke proyek (Storage > Blob > Connect Project), lalu Redeploy' : 'Kesalahan server';
    return res.status(500).json({ error: msg });
  }
}
