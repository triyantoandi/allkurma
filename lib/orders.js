import { readJSON, writeJSON } from './db.js';
import { getCol, setCol } from './data.js';

export const STATUSES = ['baru', 'dikonfirmasi', 'dibayar', 'dikirim', 'selesai', 'batal'];
export const PAID = ['dibayar', 'dikirim', 'selesai'];
const monthOf = (no) => { const m = /^PI-(\d{4})(\d{2})\d{2}-/.exec(no); return m ? m[1] + '-' + m[2] : null; };

export async function allOrders() {
  const months = await readJSON('orders/index', []);
  const parts = await Promise.all(months.map((m) => readJSON('orders/' + m, [])));
  return parts.flat().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function findOrder(no) {
  const m = monthOf(no); if (!m) return null;
  return (await readJSON('orders/' + m, [])).find((o) => o.no === no) || null;
}

async function mutateMonth(m, fn) {
  const arr = await readJSON('orders/' + m, []);
  const out = fn(arr);
  await writeJSON('orders/' + m, out);
  return out;
}

export async function addOrder(rec) {
  const m = monthOf(rec.no); if (!m) throw new Error('Nomor invoice tidak valid');
  for (let i = 0; i < 3; i++) { // tulis lalu verifikasi, ulangi bila bentrok dengan pesanan lain
    await mutateMonth(m, (a) => (a.some((o) => o.no === rec.no) ? a : [...a, rec]));
    if ((await readJSON('orders/' + m, [])).some((o) => o.no === rec.no)) break;
  }
  const idx = await readJSON('orders/index', []);
  if (!idx.includes(m)) await writeJSON('orders/index', [...idx, m].sort());
}

export async function updateOrder(no, patch) {
  const m = monthOf(no); if (!m) return null;
  let result = null, oldStatus;
  const products = await getCol('products');
  let touched = false;
  await mutateMonth(m, (a) => a.map((o) => {
    if (o.no !== no) return o;
    oldStatus = o.status;
    const n = { ...o, ...patch };
    // stok berkurang saat pesanan pertama kali dibayar, dan kembali bila dibatalkan
    if (patch.status && patch.status !== oldStatus) {
      if (PAID.includes(patch.status) && !o.stockDeducted) {
        n.items.forEach((it) => { const p = products.find((x) => x.id === it.id); if (p && p.stock != null) { p.stock = Math.max(0, p.stock - it.q); touched = true; } });
        n.stockDeducted = true;
      } else if (patch.status === 'batal' && o.stockDeducted) {
        n.items.forEach((it) => { const p = products.find((x) => x.id === it.id); if (p && p.stock != null) { p.stock += it.q; touched = true; } });
        n.stockDeducted = false;
      }
    }
    result = n; return n;
  }));
  if (touched) await setCol('products', products);
  return result;
}

export async function deleteOrder(no) {
  const m = monthOf(no); let found = false;
  await mutateMonth(m, (a) => a.filter((o) => (o.no === no ? !(found = true) : true)));
  return found;
}

// Hitung ulang harga di server; harga dari browser tidak dipercaya.
export async function findCoupon(code, subtotal) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return { ok: false };
  const cp = (await getCol('coupons')).find((x) => x.a !== false && x.c === c);
  if (!cp) return { ok: false, msg: 'Kode kupon tidak dikenali.' };
  if (subtotal != null && subtotal < (cp.m || 0)) return { ok: false, msg: 'Kupon berlaku untuk belanja minimal Rp' + (cp.m || 0).toLocaleString('id-ID') + '.' };
  return { ok: true, coupon: { c: cp.c, t: cp.t, v: cp.v, m: cp.m || 0 } };
}

export async function priceOrder({ items, coupon, ship }) {
  const products = await getCol('products');
  const lines = [];
  for (const it of (Array.isArray(items) ? items : []).slice(0, 50)) {
    const p = products.find((x) => x.id === Number(it.id) && x.show !== false);
    const q = Math.floor(Number(it.q));
    if (!p || !(q >= 1 && q <= 999)) continue;
    lines.push({ id: p.id, t: p.t, k: p.k || '', q, p: p.p, s: p.p * q });
  }
  if (!lines.length) throw new Error('Tidak ada barang yang valid');
  const subtotal = lines.reduce((a, l) => a + l.s, 0);
  let discount = 0, code = '';
  const cr = await findCoupon(coupon, subtotal);
  if (cr.ok) { const c = cr.coupon; discount = c.t === 'r' ? Math.min(c.v, subtotal) : Math.round(subtotal * Math.min(c.v, 100) / 100); code = c.c; }
  let shipRec = null;
  const sh = (await getCol('shipping')).find((x) => x.on !== false && x.n === String(ship || ''));
  if (sh) shipRec = { n: sh.n, c: sh.c || 0 };
  return { lines, subtotal, discount, code, ship: shipRec, total: subtotal - discount + (shipRec ? shipRec.c : 0) };
}
