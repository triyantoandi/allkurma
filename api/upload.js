import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { handleUpload } from '@vercel/blob/client';
import { currentUser, can, sameOrigin } from '../lib/auth.js';
import { storageMode } from '../lib/db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Ditolak' });
  const url = new URL(req.url, 'http://x');
  const allowed = async () => {
    const u = await currentUser(req);
    return u && (can(u.role, 'products', true) || can(u.role, 'banners', true));
  };
  try {
    // Pengembangan lokal: simpan ke .data/media (di Vercel dipakai Vercel Blob)
    if (url.searchParams.get('local') === '1') {
      if (storageMode() !== 'local') return res.status(400).json({ error: 'Tidak tersedia' });
      if (!(await allowed())) return res.status(401).json({ error: 'Tidak diizinkan' });
      if (!Buffer.isBuffer(req.body) || req.body.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'File kosong atau lebih dari 8 MB' });
      const nm = crypto.randomBytes(6).toString('hex') + '-' + String(url.searchParams.get('name') || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
      await fs.mkdir(path.join(process.cwd(), '.data', 'media'), { recursive: true });
      await fs.writeFile(path.join(process.cwd(), '.data', 'media', nm), req.body);
      return res.json({ url: '/media/' + nm });
    }
    const json = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async () => {
        if (!(await allowed())) throw new Error('Tidak diizinkan');
        return { allowedContentTypes: ['image/*', 'video/*'], maximumSizeInBytes: 100 * 1024 * 1024, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {},
    });
    res.json(json);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
}
