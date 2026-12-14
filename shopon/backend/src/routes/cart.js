import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const resCart = await query(
    `SELECT c.id, c.product_id, c.quantity, p.title, p.price, p.images, p.stock, p.seller_id, u.shop_name, u.name AS seller_name
     FROM cart_items c
     JOIN products p ON p.id = c.product_id
     JOIN users u ON u.id = p.seller_id
     WHERE c.user_id = $1
     ORDER BY c.id DESC`,
    [req.user.id]
  );
  const items = resCart.rows.map((r) => ({ ...r, price: Number(r.price) }));
  const subtotal = items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  res.json({ items, subtotal });
});

router.post('/', requireAuth, async (req, res) => {
  const { product_id, quantity = 1 } = req.body;
  const prodId = Number(product_id);
  const qty = Math.max(1, Number(quantity));
  const prod = await query('SELECT * FROM products WHERE id = $1', [prodId]);
  if (!prod.rows[0]) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const existing = await query(
    'SELECT * FROM cart_items WHERE user_id = $1 AND product_id = $2',
    [req.user.id, prodId]
  );
  if (existing.rows[0]) {
    await query(
      'UPDATE cart_items SET quantity = quantity + $1 WHERE id = $2',
      [qty, existing.rows[0].id]
    );
  } else {
    await query(
      'INSERT INTO cart_items (user_id, product_id, quantity) VALUES ($1, $2, $3)',
      [req.user.id, prodId, qty]
    );
  }
  const updated = await query(
    `SELECT c.id, c.product_id, c.quantity, p.title, p.price, p.images, p.stock, p.seller_id
     FROM cart_items c JOIN products p ON p.id = c.product_id
     WHERE c.user_id = $1 ORDER BY c.id DESC`,
    [req.user.id]
  );
  res.status(201).json({ items: updated.rows });
});

router.patch('/:productId', requireAuth, async (req, res) => {
  const productId = Number(req.params.productId);
  const qty = Number(req.body.quantity);
  if (qty <= 0) {
    await query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
      req.user.id,
      productId,
    ]);
  } else {
    await query('UPDATE cart_items SET quantity = $1 WHERE user_id = $2 AND product_id = $3', [
      qty,
      req.user.id,
      productId,
    ]);
  }
  res.json({ ok: true });
});

router.delete('/:productId', requireAuth, async (req, res) => {
  const productId = Number(req.params.productId);
  await query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
    req.user.id,
    productId,
  ]);
  res.json({ deleted: true });
});

export default router;
