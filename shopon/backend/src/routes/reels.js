import { Router } from 'express';
import { query } from '../db/pool.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', optionalAuth, async (req, res) => {
  const tab = req.query.tab === 'following' ? 'following' : 'for_you';
  let sql = `
    SELECT r.*, u.name AS seller_name, u.shop_name, u.avatar_url AS seller_avatar, u.seller_verified,
           p.title AS product_title, p.price AS product_price, p.images AS product_images
    FROM reels r
    JOIN users u ON u.id = r.seller_id
    LEFT JOIN products p ON p.id = r.product_id
  `;
  const params = [];

  if (tab === 'following' && req.user) {
    params.push(req.user.id);
    sql += ` WHERE r.seller_id IN (SELECT seller_id FROM follows WHERE follower_id = $1)`;
  }
  sql += ` ORDER BY r.id DESC`;

  const resReels = await query(sql, params);
  let likedIds = new Set();
  let followedIds = new Set();

  if (req.user) {
    const likes = await query('SELECT reel_id FROM reel_likes WHERE user_id = $1', [req.user.id]);
    likedIds = new Set(likes.rows.map((l) => l.reel_id));
    const follows = await query('SELECT seller_id FROM follows WHERE follower_id = $1', [req.user.id]);
    followedIds = new Set(follows.rows.map((f) => f.seller_id));
  }

  const reels = resReels.rows.map((r) => ({
    ...r,
    product_price: r.product_price ? Number(r.product_price) : null,
    is_liked: likedIds.has(r.id),
    is_following: followedIds.has(r.seller_id),
  }));

  res.json({ reels });
});

router.post('/', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const { product_id = null, caption = '', video_url, thumbnail_url = '', category = 'Fashion' } = req.body;
  if (!video_url) return res.status(400).json({ error: 'Video URL is required' });
  const inserted = await query(
    `INSERT INTO reels (seller_id, product_id, caption, video_url, thumbnail_url, category)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [
      req.user.id,
      product_id ? Number(product_id) : null,
      caption.trim(),
      video_url,
      thumbnail_url || '/api/media/sample/product-1.svg',
      category,
    ]
  );
  res.status(201).json({ reel: inserted.rows[0] });
});

router.post('/:id/like', requireAuth, async (req, res) => {
  const reelId = Number(req.params.id);
  const existing = await query('SELECT id FROM reel_likes WHERE reel_id = $1 AND user_id = $2', [
    reelId,
    req.user.id,
  ]);
  if (existing.rows.length > 0) {
    await query('DELETE FROM reel_likes WHERE reel_id = $1 AND user_id = $2', [
      reelId,
      req.user.id,
    ]);
    await query('UPDATE reels SET likes_count = GREATEST(0, likes_count - 1) WHERE id = $1', [
      reelId,
    ]);
    const r = await query('SELECT likes_count FROM reels WHERE id = $1', [reelId]);
    return res.json({ liked: false, likes_count: r.rows[0]?.likes_count || 0 });
  }

  await query('INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, $2)', [reelId, req.user.id]);
  await query('UPDATE reels SET likes_count = likes_count + 1 WHERE id = $1', [reelId]);
  const r = await query('SELECT likes_count FROM reels WHERE id = $1', [reelId]);
  res.json({ liked: true, likes_count: r.rows[0]?.likes_count || 1 });
});

router.get('/:id/comments', async (req, res) => {
  const reelId = Number(req.params.id);
  const resComments = await query(
    `SELECT c.*, u.name AS user_name, u.avatar_url AS user_avatar
     FROM reel_comments c JOIN users u ON u.id = c.user_id
     WHERE c.reel_id = $1 ORDER BY c.id DESC`,
    [reelId]
  );
  res.json({ comments: resComments.rows });
});

router.post('/:id/comments', requireAuth, async (req, res) => {
  const reelId = Number(req.params.id);
  const { body } = req.body;
  if (!body || !body.trim()) return res.status(400).json({ error: 'Comment text is required' });
  const inserted = await query(
    `INSERT INTO reel_comments (reel_id, user_id, body) VALUES ($1, $2, $3) RETURNING *`,
    [reelId, req.user.id, body.trim()]
  );
  await query('UPDATE reels SET comments_count = comments_count + 1 WHERE id = $1', [reelId]);
  res.status(201).json({
    comment: {
      ...inserted.rows[0],
      user_name: req.user.name,
      user_avatar: req.user.avatar_url,
    },
  });
});

router.post('/:id/share', async (req, res) => {
  const reelId = Number(req.params.id);
  await query('UPDATE reels SET shares_count = shares_count + 1 WHERE id = $1', [reelId]);
  const r = await query('SELECT shares_count FROM reels WHERE id = $1', [reelId]);
  res.json({ shares_count: r.rows[0]?.shares_count || 1 });
});

export default router;
