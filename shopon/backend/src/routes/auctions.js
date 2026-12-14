import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getAuctionWithBids, placeBid, settleSingleAuction } from '../services/auctionEngine.js';

const router = Router();

router.get('/', async (req, res) => {
  const { status = 'live', show_id } = req.query;
  const params = [];
  const clauses = [];
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`a.status = $${params.length}`);
  }
  if (show_id) {
    params.push(Number(show_id));
    clauses.push(`a.show_id = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const resAuctions = await query(
    `SELECT a.*, p.title AS product_title, p.images AS product_images, p.price AS buy_now_price,
            u.name AS seller_name, u.shop_name, w.name AS winner_name
     FROM auctions a
     JOIN products p ON p.id = a.product_id
     JOIN users u ON u.id = a.seller_id
     LEFT JOIN users w ON w.id = a.winner_id
     ${where}
     ORDER BY a.id DESC`,
    params
  );
  res.json({
    auctions: resAuctions.rows.map((a) => ({
      ...a,
      starting_price: Number(a.starting_price),
      current_bid: Number(a.current_bid),
      min_increment: Number(a.min_increment),
      buy_now_price: Number(a.buy_now_price),
    })),
  });
});

router.get('/:id', async (req, res) => {
  const auction = await getAuctionWithBids(Number(req.params.id));
  if (!auction) return res.status(404).json({ error: 'Auction not found' });
  res.json({ auction });
});

router.post('/', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  try {
    const {
      product_id,
      show_id = null,
      title,
      starting_price,
      min_increment = 100,
      duration_seconds = 180,
      mode = 'standard',
    } = req.body;

    if (!product_id || !starting_price) {
      return res.status(400).json({ error: 'Product and starting price are required' });
    }
    const prodRes = await query('SELECT * FROM products WHERE id = $1', [Number(product_id)]);
    const prod = prodRes.rows[0];
    if (!prod) return res.status(404).json({ error: 'Product not found' });
    if (req.user.role !== 'admin' && prod.seller_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only auction your own products' });
    }

    const endsAt = new Date(Date.now() + Math.max(15, Number(duration_seconds)) * 1000);
    const antiSnipe = mode === 'sudden_death' ? 0 : 5;

    const inserted = await query(
      `INSERT INTO auctions (product_id, show_id, seller_id, title, starting_price, current_bid, min_increment, mode, anti_snipe_seconds, status, ends_at)
       VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, 'live', $9) RETURNING *`,
      [
        prod.id,
        show_id ? Number(show_id) : null,
        prod.seller_id,
        title || prod.title,
        Number(starting_price),
        Number(min_increment),
        mode === 'sudden_death' ? 'sudden_death' : 'standard',
        antiSnipe,
        endsAt,
      ]
    );
    const enriched = await getAuctionWithBids(inserted.rows[0].id);
    res.status(201).json({ auction: enriched });
  } catch (err) {
    console.error('Create auction error:', err);
    res.status(500).json({ error: 'Failed to create auction' });
  }
});

router.post('/:id/bid', requireAuth, async (req, res) => {
  try {
    const { amount, max_proxy_amount } = req.body;
    const result = await placeBid({
      auctionId: Number(req.params.id),
      userId: req.user.id,
      amount,
      maxProxyAmount: max_proxy_amount,
    });
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Bid failed' });
  }
});

router.post('/:id/settle', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const result = await settleSingleAuction(Number(req.params.id));
  if (!result) return res.status(404).json({ error: 'Live auction not found' });
  res.json(result);
});

export default router;
