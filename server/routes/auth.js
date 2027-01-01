const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { jwtSecret, signupCode, isPublished } = require('../config');
const { createLimiter } = require('../utils/limiter');

const router = express.Router();
const loginTries = createLimiter({ max: 10, windowMs: 15 * 60 * 1000 });
const signupTries = createLimiter({ max: 30, windowMs: 60 * 60 * 1000 });

const sign = (user) => jwt.sign({ userId: user.id, email: user.email }, jwtSecret, { expiresIn: '7d' });
const firstError = (req) => validationResult(req).array()[0]?.msg;
const same = (a, b) => {
  const [x, y] = [a, b].map((v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : '').digest());
  return crypto.timingSafeEqual(x, y);
};

// For someone starting a family's tree. Relatives never need an account.
router.post('/register', [
  body('name').isString().bail().trim().notEmpty().withMessage('اكتب اسمك'),
  body('email').isString().bail().trim().isEmail().withMessage('البريد الإلكتروني غير صحيح'),
  body('password').isString().bail().isLength({ min: 8 }).withMessage('كلمة المرور لازم تكون ٨ أحرف أو أكثر'),
], async (req, res, next) => {
  if (!signupCode) return res.status(403).json({ error: 'التسجيل مقفل حالياً' });
  if (signupTries.blocked('signup')) return res.status(429).json({ error: 'محاولات كثيرة. جرّب بعد ساعة' });
  if (!same(req.body.signup_code || '', signupCode)) {
    signupTries.miss('signup');
    return res.status(403).json({ error: 'رمز التسجيل غير صحيح' });
  }
  const error = firstError(req);
  if (error) return res.status(400).json({ error });

  const { email, password, name } = req.body;
  if (isPublished(password)) return res.status(400).json({ error: 'اختر كلمة مرور ثانية' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows: [user] } = await pool.query(
      `INSERT INTO users (email, password_hash, name)
       SELECT lower($1), $2, $3 WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1))
       ON CONFLICT (email) DO NOTHING RETURNING id, email, name`,
      [email, hash, name]
    );
    if (!user) return res.status(400).json({ error: 'هذا البريد مسجّل من قبل' });
    res.status(201).json({ user, token: sign(user) });
  } catch (err) {
    next(err);
  }
});

router.post('/login', [
  body('email').isString().bail().trim().isEmail().withMessage('البريد الإلكتروني غير صحيح'),
  body('password').isString().bail().notEmpty().withMessage('اكتب كلمة المرور'),
], async (req, res, next) => {
  const error = firstError(req);
  if (error) return res.status(400).json({ error });
  const { email, password } = req.body;
  if (loginTries.blocked(email.toLowerCase())) return res.status(429).json({ error: 'محاولات كثيرة. جرّب بعد ربع ساعة' });

  try {
    const { rows: [user] } = await pool.query('SELECT id, email, name, password_hash FROM users WHERE lower(email) = lower($1)', [email]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      loginTries.miss(email.toLowerCase());
      return res.status(401).json({ error: 'البريد أو كلمة المرور غير صحيحة' });
    }
    if (isPublished(password)) {
      return res.status(403).json({ error: 'كلمة المرور هذه منشورة ولازم تتغيّر قبل الدخول' });
    }
    loginTries.clear(email.toLowerCase());
    res.json({ user: { id: user.id, email: user.email, name: user.name }, token: sign(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows: [user] } = await pool.query('SELECT id, email, name FROM users WHERE id = $1', [req.user.id]);
    if (!user) return res.status(401).json({ error: 'سجّل دخولك أول' });
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
