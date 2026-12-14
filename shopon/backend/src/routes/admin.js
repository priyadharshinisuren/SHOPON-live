import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { settleSingleAuction } from '../services/auctionEngine.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/overview', async (req, res) => {
  const [users, sellers, products, shows, auctions, orders, revenue] = await Promise.all([
    query('SELECT COUNT(*)::int AS count FROM users'),
    query(`SELECT COUNT(*)::int AS count FROM users WHERE role = 'seller'`),
    query('SELECT COUNT(*)::int AS count FROM products'),
    query(`SELECT COUNT(*)::int AS count FROM live_shows WHERE status = 'live'`),
    query(`SELECT COUNT(*)::int AS count FROM auctions WHERE status = 'live'`),
    query('SELECT COUNT(*)::int AS count FROM orders'),
    query(`SELECT COALESCE(SUM(total_amount), 0)::numeric AS sum FROM orders WHERE payment_status = 'paid'`),
  ]);

  res.json({
    metrics: {
      totalUsers: users.rows[0].count,
      totalSellers: sellers.rows[0].count,
      totalProducts: products.rows[0].count,
      liveShows: shows.rows[0].count,
      liveAuctions: auctions.rows[0].count,
      totalOrders: orders.rows[0].count,
      gmv: Number(revenue.rows[0].sum),
    },
  });
});

router.get('/users', async (req, res) => {
  const resUsers = await query(
    'SELECT id, name, email, role, shop_name, seller_verified, coins, is_active, created_at FROM users ORDER BY id DESC'
  );
  res.json({ users: resUsers.rows });
});

router.patch('/users/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { role, seller_verified, is_active } = req.body;
  const updated = await query(
    `UPDATE users
     SET role = COALESCE($1, role),
         seller_verified = COALESCE($2, seller_verified),
         is_active = COALESCE($3, is_active)
     WHERE id = $4
     RETURNING id, name, email, role, shop_name, seller_verified, coins, is_active`,
    [role ?? null, seller_verified ?? null, is_active ?? null, id]
  );
  if (!updated.rows[0]) return res.status(404).json({ error: 'User not found' });
  res.json({ user: updated.rows[0] });
});

router.get('/products', async (req, res) => {
  const resProds = await query(
    `SELECT p.*, u.name AS seller_name, u.shop_name
     FROM products p JOIN users u ON u.id = p.seller_id ORDER BY p.id DESC`
  );
  res.json({ products: resProds.rows.map((p) => ({ ...p, price: Number(p.price) })) });
});

router.get('/shows', async (req, res) => {
  const resShows = await query(
    `SELECT s.*, u.name AS seller_name, u.shop_name
     FROM live_shows s JOIN users u ON u.id = s.seller_id ORDER BY s.id DESC`
  );
  res.json({ shows: resShows.rows });
});

router.patch('/shows/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { status, is_featured } = req.body;
  const updated = await query(
    `UPDATE live_shows
     SET status = COALESCE($1, status),
         is_featured = COALESCE($2, is_featured)
     WHERE id = $3 RETURNING *`,
    [status ?? null, is_featured ?? null, id]
  );
  res.json({ show: updated.rows[0] });
});

router.get('/auctions', async (req, res) => {
  const resAuctions = await query(
    `SELECT a.*, u.name AS seller_name, w.name AS winner_name
     FROM auctions a
     JOIN users u ON u.id = a.seller_id
     LEFT JOIN users w ON w.id = a.winner_id
     ORDER BY a.id DESC`
  );
  res.json({
    auctions: resAuctions.rows.map((a) => ({
      ...a,
      current_bid: Number(a.current_bid),
      starting_price: Number(a.starting_price),
    })),
  });
});

router.post('/auctions/:id/force-settle', async (req, res) => {
  const result = await settleSingleAuction(Number(req.params.id));
  if (!result) return res.status(404).json({ error: 'Live auction not found' });
  res.json(result);
});

router.get('/orders', async (req, res) => {
  const resOrders = await query(
    `SELECT o.*, b.name AS buyer_name, s.name AS seller_name
     FROM orders o
     JOIN users b ON b.id = o.buyer_id
     JOIN users s ON s.id = o.seller_id
     ORDER BY o.id DESC`
  );
  res.json({
    orders: resOrders.rows.map((o) => ({ ...o, total_amount: Number(o.total_amount) })),
  });
});

export default router;
