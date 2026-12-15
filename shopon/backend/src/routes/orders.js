import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateOrderNumber } from '../utils/validators.js';
import { createNotification, recordChallengeProgress } from '../utils/challengeTracker.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const resOrders = await query(
    `SELECT o.*, u.name AS seller_name, u.shop_name
     FROM orders o
     JOIN users u ON u.id = o.seller_id
     WHERE o.buyer_id = $1
     ORDER BY o.id DESC`,
    [req.user.id]
  );
  const orders = resOrders.rows.map((o) => ({ ...o, total_amount: Number(o.total_amount) }));
  const counts = {
    to_pay: orders.filter((o) => o.status === 'to_pay').length,
    to_ship: orders.filter((o) => o.status === 'to_ship').length,
    to_receive: orders.filter((o) => o.status === 'to_receive').length,
    to_review: orders.filter((o) => o.status === 'to_review').length,
    returns: orders.filter((o) => o.status === 'returns').length,
  };
  res.json({ orders, counts });
});

router.get('/seller', requireAuth, requireRole('seller', 'admin'), async (req, res) => {
  const resOrders = await query(
    `SELECT o.*, b.name AS buyer_name, b.email AS buyer_email
     FROM orders o
     JOIN users b ON b.id = o.buyer_id
     WHERE o.seller_id = $1
     ORDER BY o.id DESC`,
    [req.user.id]
  );
  res.json({
    orders: resOrders.rows.map((o) => ({ ...o, total_amount: Number(o.total_amount) })),
  });
});

router.post('/checkout', requireAuth, async (req, res) => {
  try {
    const { address_id, payment_method = 'Test Mode UPI', buy_now_item } = req.body;

    let addrRow = null;
    if (address_id) {
      const aRes = await query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [
        Number(address_id),
        req.user.id,
      ]);
      addrRow = aRes.rows[0] || null;
    } else {
      const aRes = await query(
        'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC LIMIT 1',
        [req.user.id]
      );
      addrRow = aRes.rows[0] || null;
    }

    if (!addrRow) {
      return res.status(400).json({ error: 'Please add a delivery address first' });
    }

    let lineItems = [];
    if (buy_now_item && buy_now_item.product_id) {
      const pRes = await query('SELECT * FROM products WHERE id = $1', [
        Number(buy_now_item.product_id),
      ]);
      const prod = pRes.rows[0];
      if (!prod) return res.status(404).json({ error: 'Product not found' });
      lineItems = [
        {
          product_id: prod.id,
          title: prod.title,
          price: Number(prod.price),
          quantity: Math.max(1, Number(buy_now_item.quantity || 1)),
          seller_id: prod.seller_id,
          image: (prod.images && prod.images[0]) || '/api/media/sample/product-1.svg',
        },
      ];
    } else {
      const cartRes = await query(
        `SELECT c.product_id, c.quantity, p.title, p.price, p.images, p.seller_id
         FROM cart_items c JOIN products p ON p.id = c.product_id
         WHERE c.user_id = $1`,
        [req.user.id]
      );
      if (cartRes.rows.length === 0) {
        return res.status(400).json({ error: 'Cart is empty' });
      }
      lineItems = cartRes.rows.map((r) => ({
        product_id: r.product_id,
        title: r.title,
        price: Number(r.price),
        quantity: r.quantity,
        seller_id: r.seller_id,
        image: (r.images && r.images[0]) || '/api/media/sample/product-1.svg',
      }));
    }

    // Group by seller
    const bySeller = new Map();
    for (const item of lineItems) {
      if (!bySeller.has(item.seller_id)) bySeller.set(item.seller_id, []);
      bySeller.get(item.seller_id).push(item);
    }

    const createdOrders = [];
    for (const [sellerId, items] of bySeller.entries()) {
      const total = items.reduce((s, it) => s + it.price * it.quantity, 0);
      const orderRes = await query(
        `INSERT INTO orders (order_number, buyer_id, seller_id, address_snapshot, items, total_amount, payment_method, payment_status, status, tracking_number, source)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, 'paid', 'to_ship', $8, $9) RETURNING *`,
        [
          generateOrderNumber(),
          req.user.id,
          sellerId,
          JSON.stringify(addrRow),
          JSON.stringify(items),
          total,
          payment_method,
          `SHP${Math.floor(100000 + Math.random() * 900000)}`,
          buy_now_item ? 'buy_now' : 'cart',
        ]
      );
      createdOrders.push(orderRes.rows[0]);
    }

    if (!buy_now_item) {
      await query('DELETE FROM cart_items WHERE user_id = $1', [req.user.id]);
    }

    await recordChallengeProgress(req.user.id, 'order', 1);
    await createNotification({
      userId: req.user.id,
      type: 'shopping',
      title: 'Order confirmed (Test Mode)',
      body: `Order ${createdOrders[0].order_number} is confirmed and ready to ship!`,
      meta: { orderId: createdOrders[0].id },
    });

    res.status(201).json({ orders: createdOrders });
  } catch (err) {
    console.error('Checkout error:', err);
    res.status(500).json({ error: 'Checkout failed' });
  }
});

router.patch('/:id/pay', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await query('SELECT * FROM orders WHERE id = $1 AND buyer_id = $2', [
    id,
    req.user.id,
  ]);
  if (!existing.rows[0]) return res.status(404).json({ error: 'Order not found' });
  const updated = await query(
    `UPDATE orders
     SET payment_status = 'paid',
         status = 'to_ship',
         tracking_number = COALESCE(NULLIF(tracking_number, ''), $1),
         updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [`SHP${Math.floor(100000 + Math.random() * 900000)}`, id]
  );
  await recordChallengeProgress(req.user.id, 'order', 1);
  res.json({ order: updated.rows[0] });
});

router.patch('/:id/status', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { status, tracking_number, review_rating, review_comment } = req.body;
  const existing = await query('SELECT * FROM orders WHERE id = $1', [id]);
  const order = existing.rows[0];
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const isBuyer = order.buyer_id === req.user.id;
  const isSeller = order.seller_id === req.user.id;
  const isAdmin = req.user.role === 'admin';

  if (!isBuyer && !isSeller && !isAdmin) {
    return res.status(403).json({ error: 'Not authorized' });
  }

  const allowed = ['to_pay', 'to_ship', 'to_receive', 'to_review', 'returns', 'completed'];
  if (status && !allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }

  const updated = await query(
    `UPDATE orders
     SET status = COALESCE($1, status),
         tracking_number = COALESCE($2, tracking_number),
         review_rating = COALESCE($3, review_rating),
         review_comment = COALESCE($4, review_comment),
         updated_at = NOW()
     WHERE id = $5 RETURNING *`,
    [
      status ?? null,
      tracking_number ?? null,
      review_rating ? Number(review_rating) : null,
      review_comment ?? null,
      id,
    ]
  );

  await createNotification({
    userId: order.buyer_id,
    type: 'shopping',
    title: `Order ${order.order_number} updated`,
    body: `Your order status is now ${updated.rows[0].status.replace('_', ' ')}.`,
    meta: { orderId: order.id },
  });

  res.json({ order: updated.rows[0] });
});

export default router;
