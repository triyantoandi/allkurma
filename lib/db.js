import { put, head, list, BlobNotFoundError } from '@vercel/blob';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = path.join(process.cwd(), '.data');
export const storageMode = () =>
  process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : process.env.VERCEL ? 'none' : 'local';

// Di Vercel Blob nama file diacak dengan HMAC rahasia, supaya data (pengguna, pesanan)
// tidak bisa ditebak lewat alamat URL.
function physical(key) {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error('SESSION_SECRET_MISSING');
  return 'p/' + crypto.createHmac('sha256', s + '|storage').update(key).digest('hex').slice(0, 48) + '.json';
}

export async function readJSON(key, fallback) {
  const mode = storageMode();
  if (mode === 'blob') {
    try {
      const h = await head(physical(key));
      const r = await fetch(h.url + '?t=' + Date.now(), { cache: 'no-store' });
      return await r.json();
    } catch (e) {
      if (e instanceof BlobNotFoundError || /not.?found/i.test(e.message || '')) return fallback;
      throw e;
    }
  }
  if (mode === 'none') return fallback;
  try { return JSON.parse(await fs.readFile(path.join(DIR, key + '.json'), 'utf8')); } catch { return fallback; }
}

export async function writeJSON(key, data) {
  const mode = storageMode();
  if (mode === 'blob') {
    await put(physical(key), JSON.stringify(data), {
      access: 'public', contentType: 'application/json',
      addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60,
    });
    return;
  }
  if (mode === 'none') throw new Error('BLOB_NOT_CONNECTED');
  const f = path.join(DIR, key + '.json');
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, JSON.stringify(data));
}
