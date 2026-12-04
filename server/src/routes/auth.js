import express from 'express';
import bcrypt from 'bcryptjs';
import db, { logSystem } from '../db/database.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = express.Router();

router.post('/register', async (req, res) => {
  const { name, email, mobile, password } = req.body || {};

  if (!name || !name.trim() || !email || !email.trim() || !mobile || !mobile.trim() || !password) {
    return res.status(400).json({ error: 'All fields (name, email, mobile, password) are required.' });
  }

  const emailNorm = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  if (!/^\d{10}$/.test(mobile.trim())) {
    return res.status(400).json({ error: 'Mobile number must be a valid 10-digit number.' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const existing = await db.prepare('SELECT id FROM users WHERE email = ?').get(emailNorm);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email address already exists.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = await db
    .prepare('INSERT INTO users (name, email, mobile, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)')
    .run(name.trim(), emailNorm, mobile.trim(), passwordHash, 'passenger');

  const user = await db
    .prepare('SELECT id, name, email, mobile, role, is_active, created_at FROM users WHERE id = ?')
    .get(result.lastInsertRowid);

  const token = signToken(user);
  await logSystem('INFO', 'auth', `New passenger registered: ${emailNorm}`, user.id);

  return res.status(201).json({
    message: 'Account created successfully.',
    token,
    user
  });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const emailNorm = email.trim().toLowerCase();
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(emailNorm);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    await logSystem('WARN', 'auth', `Failed login attempt for ${emailNorm}`);
    return res.status(401).json({ error: 'Incorrect email address or password.' });
  }

  if (!user.is_active) {
    return res.status(403).json({ error: 'This account has been disabled. Contact an administrator.' });
  }

  const token = signToken(user);
  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    is_active: user.is_active,
    created_at: user.created_at
  };

  await logSystem('INFO', 'auth', `User logged in: ${emailNorm}`, user.id);
  return res.json({ message: 'Login successful.', token, user: safeUser });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

export default router;
