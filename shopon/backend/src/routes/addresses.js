import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { normalizeIndiaPhone, normalizeIndiaPin } from '../utils/validators.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const result = await query(
    'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC',
    [req.user.id]
  );
  res.json({ addresses: result.rows });
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const {
      full_name,
      phone,
      pin_code,
      address_line1,
      address_line2 = '',
      city,
      state,
      label = 'Home',
      is_default = false,
    } = req.body;

    if (!full_name || !address_line1 || !city || !state) {
      return res.status(400).json({ error: 'Full name, address line 1, city, and state are required' });
    }
    const validPhone = normalizeIndiaPhone(phone);
    if (!validPhone) {
      return res.status(400).json({
        error: 'Invalid India phone number. Enter a 10-digit mobile number starting with 6-9 (optional +91).',
      });
    }
    const validPin = normalizeIndiaPin(String(pin_code || ''));
    if (!validPin) {
      return res.status(400).json({
        error: 'Invalid India PIN code. Enter a 6-digit postal PIN starting with 1-9.',
      });
    }

    const existing = await query('SELECT COUNT(*)::int AS count FROM addresses WHERE user_id = $1', [
      req.user.id,
    ]);
    const shouldBeDefault = Boolean(is_default) || existing.rows[0].count === 0;

    if (shouldBeDefault) {
      await query('UPDATE addresses SET is_default = false WHERE user_id = $1', [req.user.id]);
    }

    const result = await query(
      `INSERT INTO addresses (user_id, full_name, phone, pin_code, address_line1, address_line2, city, state, label, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [
        req.user.id,
        full_name.trim(),
        validPhone,
        validPin,
        address_line1.trim(),
        address_line2.trim(),
        city.trim(),
        state.trim(),
        label,
        shouldBeDefault,
      ]
    );
    res.status(201).json({ address: result.rows[0] });
  } catch (err) {
    console.error('Create address error:', err);
    res.status(500).json({ error: 'Failed to save address' });
  }
});

router.patch('/:id/default', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const owned = await query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [
    id,
    req.user.id,
  ]);
  if (!owned.rows[0]) {
    return res.status(404).json({ error: 'Address not found' });
  }
  await query('UPDATE addresses SET is_default = false WHERE user_id = $1', [req.user.id]);
  const updated = await query(
    'UPDATE addresses SET is_default = true WHERE id = $1 AND user_id = $2 RETURNING *',
    [id, req.user.id]
  );
  res.json({ address: updated.rows[0] });
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const owned = await query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [
    id,
    req.user.id,
  ]);
  if (!owned.rows[0]) {
    return res.status(404).json({ error: 'Address not found' });
  }
  const wasDefault = owned.rows[0].is_default;
  await query('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (wasDefault) {
    const next = await query(
      'SELECT id FROM addresses WHERE user_id = $1 ORDER BY id DESC LIMIT 1',
      [req.user.id]
    );
    if (next.rows[0]) {
      await query('UPDATE addresses SET is_default = true WHERE id = $1', [next.rows[0].id]);
    }
  }
  res.json({ deleted: true, id });
});

export default router;
