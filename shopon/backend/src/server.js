import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';

import { env, hasLiveKitConfig } from './config/env.js';
import { getDbMode, getPool } from './db/pool.js';
import { initializeDatabase } from './db/init.js';
import { setupSockets } from './sockets/index.js';

import authRoutes from './routes/auth.js';
import addressRoutes from './routes/addresses.js';
import mediaRoutes from './routes/media.js';
import catalogRoutes from './routes/catalog.js';
import cartRoutes from './routes/cart.js';
import orderRoutes from './routes/orders.js';
import auctionRoutes from './routes/auctions.js';
import showRoutes from './routes/shows.js';
import reelRoutes from './routes/reels.js';
import communityRoutes from './routes/community.js';
import adminRoutes from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function createServerApp() {
  await getPool();
  await initializeDatabase();

  const app = express();
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'SHOPON API',
      dbMode: getDbMode(),
      livekitConfigured: hasLiveKitConfig,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/addresses', addressRoutes);
  app.use('/api/media', mediaRoutes);
  app.use('/api/catalog', catalogRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/auctions', auctionRoutes);
  app.use('/api/shows', showRoutes);
  app.use('/api/reels', reelRoutes);
  app.use('/api/community', communityRoutes);
  app.use('/api/admin', adminRoutes);

  // Serve built frontend in production
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: true, credentials: true },
  });
  setupSockets(io);

  return { app, server, io };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const { server } = await createServerApp();
  server.listen(env.port, () => {
    console.log(`[SHOPON] Backend listening on http://localhost:${env.port}`);
  });
}
