import { Router } from 'express';
import { query } from '../db/pool.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { createNotification, recordChallengeProgress } from '../utils/challengeTracker.js';

const router = Router();

// Inbox Notifications
router.get('/notifications', requireAuth, async (req, res) => {
  const { type } = req.query;
  const params = [req.user.id];
  let sql = 'SELECT * FROM notifications WHERE user_id = $1';
  if (type && type !== 'all') {
    params.push(type);
    sql += ` AND type = $2`;
  }
  sql += ' ORDER BY id DESC LIMIT 50';
  const resNotif = await query(sql, params);
  const unreadRes = await query(
    'SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND is_read = false',
    [req.user.id]
  );
  res.json({
    notifications: resNotif.rows,
    unreadCount: unreadRes.rows[0].unread,
  });
});

router.post('/notifications/read-all', requireAuth, async (req, res) => {
  await query('UPDATE notifications SET is_read = true WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
});

router.delete('/notifications', requireAuth, async (req, res) => {
  await query('DELETE FROM notifications WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
});

// Creator Community & Rewards Hub
router.get('/creators', optionalAuth, async (req, res) => {
  const creators = await query(
    `SELECT id, name, shop_name, bio, avatar_url, seller_verified, coins
     FROM users WHERE role = 'seller' AND is_active = true ORDER BY coins DESC`
  );
  let followed = new Set();
  if (req.user) {
    const f = await query('SELECT seller_id FROM follows WHERE follower_id = $1', [req.user.id]);
    followed = new Set(f.rows.map((x) => x.seller_id));
  }
  const countsRes = await query(
    'SELECT seller_id, COUNT(*)::int AS followers FROM follows GROUP BY seller_id'
  );
  const countMap = new Map(countsRes.rows.map((r) => [r.seller_id, r.followers]));

  res.json({
    creators: creators.rows.map((c) => ({
      ...c,
      followers_count: countMap.get(c.id) || 0,
      is_following: followed.has(c.id),
    })),
  });
});

// Challenges
router.get('/challenges', optionalAuth, async (req, res) => {
  const chRes = await query('SELECT * FROM challenges WHERE is_active = true ORDER BY id ASC');
  let progressMap = new Map();
  if (req.user) {
    const ucRes = await query('SELECT * FROM user_challenges WHERE user_id = $1', [req.user.id]);
    progressMap = new Map(ucRes.rows.map((r) => [r.challenge_id, r]));
  }
  const challenges = chRes.rows.map((c) => {
    const uc = progressMap.get(c.id);
    return {
      ...c,
      progress: uc ? uc.progress : 0,
      completed: uc ? uc.completed : false,
      claimed: uc ? uc.claimed : false,
    };
  });
  res.json({ challenges });
});

router.post('/challenges/:id/claim', requireAuth, async (req, res) => {
  const challengeId = Number(req.params.id);
  const chRes = await query('SELECT * FROM challenges WHERE id = $1', [challengeId]);
  const ch = chRes.rows[0];
  if (!ch) return res.status(404).json({ error: 'Challenge not found' });

  const ucRes = await query(
    'SELECT * FROM user_challenges WHERE user_id = $1 AND challenge_id = $2',
    [req.user.id, challengeId]
  );
  const uc = ucRes.rows[0];
  if (!uc || !uc.completed) {
    return res.status(400).json({ error: 'Challenge not completed yet' });
  }
  if (uc.claimed) {
    return res.status(400).json({ error: 'Reward already claimed' });
  }
  await query('UPDATE user_challenges SET claimed = true WHERE id = $1', [uc.id]);
  const updatedUser = await query(
    'UPDATE users SET coins = coins + $1 WHERE id = $2 RETURNING coins',
    [ch.reward_coins, req.user.id]
  );
  res.json({
    claimed: true,
    reward_coins: ch.reward_coins,
    total_coins: updatedUser.rows[0].coins,
  });
});

// Giveaways
router.get('/giveaways', optionalAuth, async (req, res) => {
  const gRes = await query(
    `SELECT g.*, u.name AS seller_name, u.shop_name, w.name AS winner_name
     FROM giveaways g
     JOIN users u ON u.id = g.seller_id
     LEFT JOIN users w ON w.id = g.winner_id
     ORDER BY CASE WHEN g.status = 'active' THEN 0 ELSE 1 END, g.id DESC`
  );
  const entriesRes = await query(
    'SELECT giveaway_id, COUNT(*)::int AS entries_count FROM giveaway_entries GROUP BY giveaway_id'
  );
  const countMap = new Map(entriesRes.rows.map((r) => [r.giveaway_id, r.entries_count]));

  let joined = new Set();
  if (req.user) {
    const myEntries = await query(
      'SELECT giveaway_id FROM giveaway_entries WHERE user_id = $1',
      [req.user.id]
    );
    joined = new Set(myEntries.rows.map((r) => r.giveaway_id));
  }

  res.json({
    giveaways: gRes.rows.map((g) => ({
      ...g,
      entries_count: countMap.get(g.id) || 0,
      has_entered: joined.has(g.id),
    })),
  });
});

router.post('/giveaways', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const { title, prize_description = '', show_id = null, duration_minutes = 60 } = req.body;
  if (!title) return res.status(400).json({ error: 'Giveaway title is required' });
  const endsAt = new Date(Date.now() + Number(duration_minutes) * 60 * 1000);
  const inserted = await query(
    `INSERT INTO giveaways (seller_id, show_id, title, prize_description, image_url, status, ends_at)
     VALUES ($1, $2, $3, $4, '/api/media/sample/product-1.svg', 'active', $5) RETURNING *`,
    [req.user.id, show_id ? Number(show_id) : null, title.trim(), prize_description.trim(), endsAt]
  );
  res.status(201).json({ giveaway: inserted.rows[0] });
});

router.post('/giveaways/:id/enter', requireAuth, async (req, res) => {
  const giveawayId = Number(req.params.id);
  const gRes = await query('SELECT * FROM giveaways WHERE id = $1', [giveawayId]);
  if (!gRes.rows[0] || gRes.rows[0].status !== 'active') {
    return res.status(400).json({ error: 'Giveaway is not active' });
  }
  const existing = await query(
    'SELECT id FROM giveaway_entries WHERE giveaway_id = $1 AND user_id = $2',
    [giveawayId, req.user.id]
  );
  if (existing.rows.length > 0) {
    return res.json({ entered: true, already_entered: true });
  }
  await query('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES ($1, $2)', [
    giveawayId,
    req.user.id,
  ]);
  await recordChallengeProgress(req.user.id, 'giveaway', 1);
  await createNotification({
    userId: req.user.id,
    type: 'giveaway',
    title: 'Giveaway Entry Confirmed 🎁',
    body: `You entered "${gRes.rows[0].title}". Stay tuned for the draw!`,
    meta: { giveawayId },
  });
  res.status(201).json({ entered: true });
});

router.post('/giveaways/:id/draw', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const giveawayId = Number(req.params.id);
  const entries = await query('SELECT user_id FROM giveaway_entries WHERE giveaway_id = $1', [
    giveawayId,
  ]);
  if (entries.rows.length === 0) {
    return res.status(400).json({ error: 'No participants entered yet' });
  }
  const winnerRow = entries.rows[Math.floor(Math.random() * entries.rows.length)];
  const updated = await query(
    `UPDATE giveaways SET status = 'ended', winner_id = $1 WHERE id = $2 RETURNING *`,
    [winnerRow.user_id, giveawayId]
  );
  await createNotification({
    userId: winnerRow.user_id,
    type: 'giveaway',
    title: 'YOU WON A GIVEAWAY! 🎉',
    body: `Congratulations! You won "${updated.rows[0].title}"!`,
    meta: { giveawayId },
  });
  res.json({ giveaway: updated.rows[0], winner_id: winnerRow.user_id });
});

export default router;
