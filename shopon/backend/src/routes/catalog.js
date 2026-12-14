import { Router } from 'express';
import { query } from '../db/pool.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/categories', async (req, res) => {
  const result = await query(
    `SELECT category, COUNT(*)::int AS count
     FROM products
     WHERE status = 'active'
     GROUP BY category
     ORDER BY count DESC, category ASC`
  );
  res.json({ categories: result.rows });
});

router.get('/products', optionalAuth, async (req, res) => {
  try {
    const { q = '', category = '', seller_id = '', sort = 'newest' } = req.query;
    const params = [];
    const clauses = [`p.status = 'active'`];

    if (category && category !== 'All') {
      params.push(category);
      clauses.push(`p.category = $${params.length}`);
    }
    if (seller_id) {
      params.push(Number(seller_id));
      clauses.push(`p.seller_id = $${params.length}`);
    }
    if (q.trim()) {
      params.push(`%${q.trim().toLowerCase()}%`);
      clauses.push(
        `(LOWER(p.title) LIKE $${params.length} OR LOWER(p.description) LIKE $${params.length} OR LOWER(p.category) LIKE $${params.length})`
      );
    }

    let orderBy = 'p.id DESC';
    if (sort === 'price_asc') orderBy = 'p.price ASC';
    else if (sort === 'price_desc') orderBy = 'p.price DESC';
    else if (sort === 'popular') orderBy = 'p.likes_count DESC';

    const sql = `
      SELECT p.*, u.name AS seller_name, u.shop_name, u.avatar_url AS seller_avatar, u.seller_verified
      FROM products p
      JOIN users u ON u.id = p.seller_id
      WHERE ${clauses.join(' AND ')}
      ORDER BY ${orderBy}
    `;
    const prodRes = await query(sql, params);
    const auctionsRes = await query(`SELECT * FROM auctions WHERE status = 'live'`);
    const auctionByProd = new Map();
    for (const a of auctionsRes.rows) {
      if (!auctionByProd.has(a.product_id)) {
        auctionByProd.set(a.product_id, a);
      }
    }

    const products = prodRes.rows.map((p) => ({
      ...p,
      price: Number(p.price),
      original_price: Number(p.original_price),
      active_auction: auctionByProd.get(p.id) || null,
    }));

    res.json({ products, total: products.length });
  } catch (err) {
    console.error('Products list error:', err);
    res.status(500).json({ error: 'Failed to load products' });
  }
});

router.get('/products/:id', async (req, res) => {
  const id = Number(req.params.id);
  const resProd = await query(
    `SELECT p.*, u.name AS seller_name, u.shop_name, u.avatar_url AS seller_avatar, u.seller_verified
     FROM products p
     JOIN users u ON u.id = p.seller_id
     WHERE p.id = $1`,
    [id]
  );
  if (!resProd.rows[0]) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const auctionRes = await query(
    `SELECT * FROM auctions WHERE product_id = $1 ORDER BY id DESC LIMIT 1`,
    [id]
  );
  const auction = auctionRes.rows[0] || null;
  let bids = [];
  if (auction) {
    const bidsRes = await query(
      `SELECT b.id, b.amount, b.is_auto_bid, b.created_at, u.name AS bidder_name
       FROM bids b JOIN users u ON u.id = b.user_id
       WHERE b.auction_id = $1
       ORDER BY b.id DESC LIMIT 12`,
      [auction.id]
    );
    bids = bidsRes.rows;
  }

  const p = resProd.rows[0];
  res.json({
    product: {
      ...p,
      price: Number(p.price),
      original_price: Number(p.original_price),
      active_auction: auction,
      bids,
    },
  });
});

router.post('/products', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  try {
    const {
      title,
      description = '',
      category = 'Collectibles',
      price,
      original_price,
      stock = 1,
      condition = 'New',
      images = [],
      video_url = '',
      is_auction_eligible = true,
    } = req.body;

    if (!title || price === undefined || Number(price) <= 0) {
      return res.status(400).json({ error: 'Title and valid price are required' });
    }
    const safeImages =
      Array.isArray(images) && images.length > 0 ? images : ['/api/media/sample/product-1.svg'];

    const result = await query(
      `INSERT INTO products (seller_id, title, description, category, price, original_price, stock, condition, images, video_url, is_auction_eligible)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11) RETURNING *`,
      [
        req.user.id,
        title.trim(),
        description.trim(),
        category,
        Number(price),
        Number(original_price || price),
        Math.max(1, Number(stock)),
        condition,
        JSON.stringify(safeImages),
        video_url || '',
        Boolean(is_auction_eligible),
      ]
    );
    res.status(201).json({ product: result.rows[0] });
  } catch (err) {
    console.error('Create product error:', err);
    res.status(500).json({ error: 'Failed to create product' });
  }
});

router.patch('/products/:id', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query('SELECT * FROM products WHERE id = $1', [id]);
  if (!existing.rows[0]) {
    return res.status(404).json({ error: 'Product not found' });
  }
  if (req.user.role !== 'admin' && existing.rows[0].seller_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized to edit this product' });
  }
  const { title, description, category, price, stock, status, video_url, images } = req.body;
  const updated = await query(
    `UPDATE products
     SET title = COALESCE($1, title),
         description = COALESCE($2, description),
         category = COALESCE($3, category),
         price = COALESCE($4, price),
         stock = COALESCE($5, stock),
         status = COALESCE($6, status),
         video_url = COALESCE($7, video_url),
         images = COALESCE($8::jsonb, images)
     WHERE id = $9 RETURNING *`,
    [
      title ?? null,
      description ?? null,
      category ?? null,
      price !== undefined ? Number(price) : null,
      stock !== undefined ? Number(stock) : null,
      status ?? null,
      video_url ?? null,
      images ? JSON.stringify(images) : null,
      id,
    ]
  );
  res.json({ product: updated.rows[0] });
});

router.delete('/products/:id', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query('SELECT * FROM products WHERE id = $1', [id]);
  if (!existing.rows[0]) {
    return res.status(404).json({ error: 'Product not found' });
  }
  if (req.user.role !== 'admin' && existing.rows[0].seller_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  await query('DELETE FROM products WHERE id = $1', [id]);
  res.json({ deleted: true, id });
});

export default router;
