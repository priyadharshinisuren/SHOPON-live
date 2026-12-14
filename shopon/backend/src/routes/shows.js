import { Router } from 'express';
import { AccessToken } from 'livekit-server-sdk';
import { env, hasLiveKitConfig } from '../config/env.js';
import { query } from '../db/pool.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { recordChallengeProgress } from '../utils/challengeTracker.js';

const router = Router();

router.get('/', optionalAuth, async (req, res) => {
  const resShows = await query(
    `SELECT s.*, u.name AS seller_name, u.shop_name, u.avatar_url AS seller_avatar, u.seller_verified,
            p.title AS pinned_title, p.price AS pinned_price, p.images AS pinned_images
     FROM live_shows s
     JOIN users u ON u.id = s.seller_id
     LEFT JOIN products p ON p.id = s.pinned_product_id
     ORDER BY CASE WHEN s.status = 'live' THEN 0 WHEN s.status = 'upcoming' THEN 1 ELSE 2 END, s.scheduled_at ASC`
  );
  res.json({ shows: resShows.rows });
});

router.get('/:id', optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  const resShow = await query(
    `SELECT s.*, u.name AS seller_name, u.shop_name, u.avatar_url AS seller_avatar, u.seller_verified
     FROM live_shows s
     JOIN users u ON u.id = s.seller_id
     WHERE s.id = $1`,
    [id]
  );
  if (!resShow.rows[0]) return res.status(404).json({ error: 'Show not found' });
  const show = resShow.rows[0];

  const auctions = await query(
    `SELECT a.*, p.title AS product_title, p.images AS product_images, w.name AS winner_name
     FROM auctions a
     JOIN products p ON p.id = a.product_id
     LEFT JOIN users w ON w.id = a.winner_id
     WHERE a.show_id = $1
     ORDER BY CASE WHEN a.status = 'live' THEN 0 ELSE 1 END, a.id DESC`,
    [id]
  );
  const products = await query(
    `SELECT * FROM products WHERE seller_id = $1 AND status = 'active' ORDER BY id DESC LIMIT 12`,
    [show.seller_id]
  );
  const giveaways = await query(
    `SELECT * FROM giveaways WHERE show_id = $1 AND status = 'active' ORDER BY id DESC`,
    [id]
  );

  let isFollowing = false;
  if (req.user) {
    const fRes = await query(
      'SELECT id FROM follows WHERE follower_id = $1 AND seller_id = $2',
      [req.user.id, show.seller_id]
    );
    isFollowing = fRes.rows.length > 0;
  }

  res.json({
    show,
    auctions: auctions.rows.map((a) => ({
      ...a,
      starting_price: Number(a.starting_price),
      current_bid: Number(a.current_bid),
      min_increment: Number(a.min_increment),
    })),
    products: products.rows.map((p) => ({ ...p, price: Number(p.price) })),
    giveaways: giveaways.rows,
    isFollowing,
  });
});

router.post('/', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const {
    title,
    category = 'Sneakers',
    description = '',
    pinned_product_id = null,
    status = 'live',
    scheduled_at = null,
  } = req.body;
  if (!title) return res.status(400).json({ error: 'Show title is required' });

  const roomName = `shopon-${req.user.id}-${Date.now()}`;
  const isLive = status === 'live';
  const result = await query(
    `INSERT INTO live_shows (seller_id, title, category, description, thumbnail_url, room_name, status, scheduled_at, started_at, viewer_count, pinned_product_id)
     VALUES ($1, $2, $3, $4, '/api/media/sample/show-1.svg', $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      req.user.id,
      title.trim(),
      category,
      description.trim(),
      roomName,
      isLive ? 'live' : 'upcoming',
      scheduled_at ? new Date(scheduled_at) : new Date(),
      isLive ? new Date() : null,
      isLive ? 1 : 0,
      pinned_product_id ? Number(pinned_product_id) : null,
    ]
  );
  res.status(201).json({ show: result.rows[0] });
});

router.patch('/:id/status', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const id = Number(req.params.id);
  const { status, pinned_product_id } = req.body;
  const existing = await query('SELECT * FROM live_shows WHERE id = $1', [id]);
  if (!existing.rows[0]) return res.status(404).json({ error: 'Show not found' });
  if (req.user.role !== 'admin' && existing.rows[0].seller_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }

  const updated = await query(
    `UPDATE live_shows
     SET status = COALESCE($1, status),
         pinned_product_id = COALESCE($2, pinned_product_id),
         started_at = CASE WHEN $1 = 'live' AND started_at IS NULL THEN NOW() ELSE started_at END,
         ended_at = CASE WHEN $1 = 'ended' THEN NOW() ELSE ended_at END
     WHERE id = $3 RETURNING *`,
    [status ?? null, pinned_product_id ?? null, id]
  );
  res.json({ show: updated.rows[0] });
});

// Mint LiveKit WebRTC token (or return Socket.IO WebRTC fallback config when LiveKit server keys aren't set)
router.post('/:id/livekit-token', optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  const showRes = await query('SELECT * FROM live_shows WHERE id = $1', [id]);
  const show = showRes.rows[0];
  if (!show) return res.status(404).json({ error: 'Show not found' });

  const requestedRole = req.body?.role === 'publisher' ? 'publisher' : 'subscriber';
  const canPublish =
    requestedRole === 'publisher' &&
    req.user &&
    (req.user.id === show.seller_id || req.user.role === 'admin');

  const identity = req.user
    ? `user-${req.user.id}-${req.user.name.replace(/\s+/g, '')}`
    : `guest-${Math.random().toString(36).slice(2, 8)}`;

  if (!hasLiveKitConfig) {
    return res.json({
      mode: 'webrtc-fallback',
      roomName: show.room_name,
      identity,
      canPublish: Boolean(canPublish),
      livekitUrl: null,
      token: null,
    });
  }

  try {
    const at = new AccessToken(env.livekitApiKey, env.livekitApiSecret, {
      identity,
      name: req.user?.name || 'SHOPON Viewer',
    });
    at.addGrant({
      roomJoin: true,
      room: show.room_name,
      canPublish: Boolean(canPublish),
      canSubscribe: true,
      canPublishData: true,
    });
    const token = await at.toJwt();
    res.json({
      mode: 'livekit',
      roomName: show.room_name,
      identity,
      canPublish: Boolean(canPublish),
      livekitUrl: env.livekitUrl,
      token,
    });
  } catch (err) {
    console.error('LiveKit token error:', err);
    res.status(500).json({ error: 'Failed to generate LiveKit token' });
  }
});

router.post('/follow/:sellerId', requireAuth, async (req, res) => {
  const sellerId = Number(req.params.sellerId);
  if (sellerId === req.user.id) {
    return res.status(400).json({ error: 'Cannot follow yourself' });
  }
  const existing = await query(
    'SELECT id FROM follows WHERE follower_id = $1 AND seller_id = $2',
    [req.user.id, sellerId]
  );
  if (existing.rows.length > 0) {
    await query('DELETE FROM follows WHERE follower_id = $1 AND seller_id = $2', [
      req.user.id,
      sellerId,
    ]);
    return res.json({ following: false });
  }
  await query('INSERT INTO follows (follower_id, seller_id) VALUES ($1, $2)', [
    req.user.id,
    sellerId,
  ]);
  await recordChallengeProgress(req.user.id, 'follow', 1);
  res.json({ following: true });
});

export default router;
