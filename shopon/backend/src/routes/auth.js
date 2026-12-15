import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { requireAuth, sanitizeUser, signToken } from '../middleware/auth.js';

const router = Router();

router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role = 'buyer', shop_name = '' } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const safeRole = role === 'seller' ? 'seller' : 'buyer';
    const existing = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    const hash = await bcrypt.hash(password, 10);
    const shopName = safeRole === 'seller' ? (shop_name.trim() || `${name.trim()} Live`) : '';
    const result = await query(
      `INSERT INTO users (name, email, password_hash, role, shop_name, avatar_url)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        name.trim(),
        normalizedEmail,
        hash,
        safeRole,
        shopName,
        '/api/media/sample/product-1.svg',
      ]
    );
    const user = sanitizeUser(result.rows[0]);
    const token = signToken(user);
    res.status(201).json({ user, token });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const result = await query('SELECT * FROM users WHERE email = $1', [normalizedEmail]);
    const rawUser = result.rows[0];
    if (!rawUser || !rawUser.is_active) {
      return res.status(401).json({ error: 'Invalid credentials or suspended account' });
    }
    const ok = await bcrypt.compare(password, rawUser.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const user = sanitizeUser(rawUser);
    const token = signToken(user);
    res.json({ user, token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: req.user });
});

router.patch('/me', requireAuth, async (req, res) => {
  try {
    const { name, bio, shop_name, avatar_url } = req.body;
    const result = await query(
      `UPDATE users
       SET name = COALESCE($1, name),
           bio = COALESCE($2, bio),
           shop_name = COALESCE($3, shop_name),
           avatar_url = COALESCE($4, avatar_url)
       WHERE id = $5 RETURNING *`,
      [name ?? null, bio ?? null, shop_name ?? null, avatar_url ?? null, req.user.id]
    );
    res.json({ user: sanitizeUser(result.rows[0]) });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

export default router;
