import { publicCatalog } from '../lib/data.js';

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=60');
    res.json(await publicCatalog());
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Gagal membaca data' });
  }
}
