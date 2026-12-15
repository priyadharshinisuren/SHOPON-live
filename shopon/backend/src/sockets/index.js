import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { placeBid, setAuctionIo } from '../services/auctionEngine.js';

const showBroadcasters = new Map(); // showId -> broadcasterSocketId

export function setupSockets(io) {
  setAuctionIo(io);

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (token) {
      try {
        const decoded = jwt.verify(token, env.jwtSecret);
        const res = await query(
          'SELECT id, name, email, role, avatar_url, shop_name FROM users WHERE id = $1 AND is_active = true',
          [decoded.id]
        );
        socket.user = res.rows[0] || null;
      } catch {
        socket.user = null;
      }
    } else {
      socket.user = null;
    }
    next();
  });

  io.on('connection', (socket) => {
    socket.on('show:join', async ({ showId }) => {
      if (!showId) return;
      const room = `show:${showId}`;
      socket.join(room);
      const count = io.sockets.adapter.rooms.get(room)?.size || 1;
      await query('UPDATE live_shows SET viewer_count = GREATEST(viewer_count, $1) WHERE id = $2', [
        count,
        Number(showId),
      ]).catch(() => {});
      io.to(room).emit('show:viewers', { showId: Number(showId), viewerCount: count });

      const broadcasterId = showBroadcasters.get(String(showId));
      if (broadcasterId && broadcasterId !== socket.id) {
        socket.emit('rtc:broadcaster-available', { showId: Number(showId), broadcasterId });
      }
    });

    socket.on('show:leave', ({ showId }) => {
      if (!showId) return;
      const room = `show:${showId}`;
      socket.leave(room);
      const count = io.sockets.adapter.rooms.get(room)?.size || 0;
      io.to(room).emit('show:viewers', { showId: Number(showId), viewerCount: count });
    });

    socket.on('show:chat', ({ showId, message }) => {
      if (!showId || !message?.trim()) return;
      const sender = socket.user ? socket.user.name : 'Guest Shopper';
      io.to(`show:${showId}`).emit('show:chat', {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        showId: Number(showId),
        sender,
        role: socket.user?.role || 'guest',
        message: message.trim().slice(0, 240),
        createdAt: new Date().toISOString(),
      });
    });

    socket.on('show:like', ({ showId }) => {
      if (!showId) return;
      io.to(`show:${showId}`).emit('show:like', {
        showId: Number(showId),
        sender: socket.user?.name || 'Guest',
      });
    });

    socket.on('auction:bid', async ({ auctionId, amount, maxProxyAmount }, ack) => {
      try {
        if (!socket.user) {
          throw Object.assign(new Error('Please sign in to place a bid'), { status: 401 });
        }
        const result = await placeBid({
          auctionId: Number(auctionId),
          userId: socket.user.id,
          amount,
          maxProxyAmount,
        });
        if (typeof ack === 'function') ack({ ok: true, ...result });
      } catch (err) {
        if (typeof ack === 'function') ack({ ok: false, error: err.message });
      }
    });

    // Built-in WebRTC signaling for Live Camera Broadcasts (when LiveKit isn't configured)
    socket.on('rtc:broadcaster-ready', ({ showId }) => {
      if (!showId) return;
      showBroadcasters.set(String(showId), socket.id);
      socket.join(`show:${showId}`);
      socket.to(`show:${showId}`).emit('rtc:broadcaster-available', {
        showId: Number(showId),
        broadcasterId: socket.id,
      });
    });

    socket.on('rtc:viewer-join', ({ showId }) => {
      const broadcasterId = showBroadcasters.get(String(showId));
      if (broadcasterId) {
        io.to(broadcasterId).emit('rtc:viewer-joined', {
          showId: Number(showId),
          viewerId: socket.id,
        });
      }
    });

    socket.on('rtc:offer', ({ targetId, sdp, showId }) => {
      io.to(targetId).emit('rtc:offer', {
        fromId: socket.id,
        sdp,
        showId,
      });
    });

    socket.on('rtc:answer', ({ targetId, sdp, showId }) => {
      io.to(targetId).emit('rtc:answer', {
        fromId: socket.id,
        sdp,
        showId,
      });
    });

    socket.on('rtc:ice-candidate', ({ targetId, candidate, showId }) => {
      io.to(targetId).emit('rtc:ice-candidate', {
        fromId: socket.id,
        candidate,
        showId,
      });
    });

    socket.on('rtc:broadcaster-stopped', ({ showId }) => {
      if (!showId) return;
      if (showBroadcasters.get(String(showId)) === socket.id) {
        showBroadcasters.delete(String(showId));
        io.to(`show:${showId}`).emit('rtc:broadcaster-stopped', { showId: Number(showId) });
      }
    });

    socket.on('disconnect', () => {
      for (const [showId, bId] of showBroadcasters.entries()) {
        if (bId === socket.id) {
          showBroadcasters.delete(showId);
          io.to(`show:${showId}`).emit('rtc:broadcaster-stopped', { showId: Number(showId) });
        }
      }
    });
  });
}
