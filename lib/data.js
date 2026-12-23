import seed from './seed.js';
import { readJSON, writeJSON } from './db.js';

export const COLS = ['products', 'brands', 'categories', 'banners', 'coupons', 'shipping', 'payments', 'settings', 'users'];

export async function getCol(name) {
  const fb = name === 'users' ? [] : structuredClone(seed[name]);
  return readJSON('db/' + name, fb);
}
export const setCol = (name, data) => writeJSON('db/' + name, data);

export const nextId = (arr) => arr.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;

// Katalog publik untuk storefront: tidak memuat stok pasti, kupon, atau data pengguna.
export async function publicCatalog() {
  const [products, brands, cats, banners, shipping, payments, settings] = await Promise.all(
    ['products', 'brands', 'categories', 'banners', 'shipping', 'payments', 'settings'].map(getCol));
  const pay = payments.filter((p) => p.on !== false)
    .map((p) => `${p.name}: ${p.acct}${p.holder ? ' a.n. ' + p.holder : ''}`).join('\n');
  return {
    s: { ...settings, pay },
    ban: banners.filter((b) => b.on !== false).sort((a, b) => (a.order || 0) - (b.order || 0)).map((b) => ({ s: b.s, a: b.a })),
    cat: products.filter((p) => p.show !== false).map((p) => ({
      id: p.id, b: p.b, t: p.t, k: p.k, p: p.p, dc: p.dc || 0, r: p.r, show: true, img: p.img || '',
      m: p.m || [], d: p.d || '', cg: p.cg || '', so: p.stock != null && p.stock <= 0,
    })),
    cp: [],
    sh: shipping.filter((x) => x.on !== false).map((x) => ({ n: x.n, c: x.c || 0 })),
    brands: brands.filter((b) => b.nav).map((b) => b.name),
    cats: cats.map((c) => c.name),
  };
}
