import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const isVideo = file.mimetype.startsWith('video/') || file.originalname.toLowerCase().endsWith('.mp4');
    const dir = path.join(env.uploadsDir, isVideo ? 'videos' : 'images');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || (file.mimetype.startsWith('video/') ? '.mp4' : '.png');
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext.toLowerCase()}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB max for MP4 demos
});

router.post(
  '/upload',
  requireAuth,
  requireRole('seller', 'admin'),
  upload.fields([
    { name: 'images', maxCount: 6 },
    { name: 'video', maxCount: 1 },
  ]),
  (req, res) => {
    const imageFiles = req.files?.images || [];
    const videoFiles = req.files?.video || [];

    const images = imageFiles.map((f) => `/api/media/images/${f.filename}`);
    const videoUrl = videoFiles[0] ? `/api/media/videos/${videoFiles[0].filename}` : '';

    res.status(201).json({
      images,
      videoUrl,
      message: 'Media uploaded successfully',
    });
  }
);

const MIME_MAP = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

router.get('/:folder/:filename', (req, res) => {
  const { folder, filename } = req.params;
  if (!['sample', 'images', 'videos'].includes(folder)) {
    return res.status(400).json({ error: 'Invalid media folder' });
  }
  const normalizedFolder = folder === 'sample' ? 'samples' : folder;
  const safeFile = path.basename(filename);
  const filePath = path.join(env.uploadsDir, normalizedFolder, safeFile);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Media file not found' });
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(safeFile).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const isVideo = contentType.startsWith('video/');

  if (isVideo) {
    const range = req.headers.range;
    const fileSize = stat.size;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? Math.min(parseInt(parts[1], 10), fileSize - 1) : fileSize - 1;
      if (Number.isNaN(start) || start >= fileSize || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
        return res.end();
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600',
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(filePath).pipe(res);
});

export default router;
