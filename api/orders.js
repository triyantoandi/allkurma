import { addOrder, priceOrder, findCoupon, findOrder } from '../lib/orders.js';
import { clientIp, throttle, sameOrigin } from '../lib/auth.js';

const str = (v, n) => String(v ?? '').trim().slice(0, n);

// Endpoint publik untuk storefront: mencatat pesanan dan memeriksa kupon.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = new URL(req.url, 'http://x').searchParams;
  const ip = clientIp(req);
  try {
    if (req.method === 'GET' && q.get('a') === 'coupon') {
      if (throttle('cp:' + ip, 40, 10 * 60 * 1000)) return res.status(429).json({ ok: false, msg: 'Terlalu banyak percobaan.' });
      return res.json(await findCoupon(q.get('code'), null));
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Ditolak' });
    if (throttle('ord:' + ip, 20, 60 * 60 * 1000)) return res.status(429).json({ error: 'Terlalu banyak pesanan dari alamat ini' });
    const b = req.body || {};
    const no = str(b.no, 30);
    if (!/^PI-\d{8}-\d{4}-\d{3}$/.test(no)) return res.status(400).json({ error: 'Nomor invoice tidak valid' });
    const n = str(b.n, 100), w = str(b.w, 30).replace(/[^0-9+]/g, '');
    if (!n || w.replace(/\D/g, '').length < 9) return res.status(400).json({ error: 'Nama dan nomor WhatsApp wajib diisi' });
    if (await findOrder(no)) return res.json({ ok: true, no, dup: true });
    const pr = await priceOrder(b);
    await addOrder({
      no, createdAt: new Date().toISOString(), status: 'baru',
      customer: { n, w, a: str(b.a, 400), c: str(b.c, 500) },
      items: pr.lines, subtotal: pr.subtotal, discount: pr.discount, coupon: pr.code,
      ship: pr.ship, total: pr.total, note: '', stockDeducted: false,
    });
    res.json({ ok: true, no });
  } catch (e) {
    console.error(e);
    res.status(e.message === 'Tidak ada barang yang valid' ? 400 : 500).json({ error: e.message === 'Tidak ada barang yang valid' ? e.message : 'Gagal menyimpan pesanan' });
  }
}
