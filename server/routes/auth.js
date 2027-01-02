const express = require('express');
const crypto = require('crypto');
const { body } = require('express-validator');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { signupCode, isPublished } = require('../config');
const { sign, shownUser, cleanLine, newAccount, firstError, hashPassword, checkPassword, signDevice, knowsDevice, findByLogin, createAccount } = require('../utils/accounts');
const { createLimiter } = require('../utils/limiter');

const router = express.Router();
const loginTries = createLimiter({ max: 10, windowMs: 15 * 60 * 1000 });
const signupTries = createLimiter({ max: 30, windowMs: 60 * 60 * 1000 });

const nobody = hashPassword(crypto.randomBytes(16).toString('hex'));

const same = (a, b) => {
  const [x, y] = [a, b].map((v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : '').digest());
  return crypto.timingSafeEqual(x, y);
};

// For someone starting a family's tree. Relatives never need an account, and an editor's comes with their invite.
router.post('/register', newAccount, async (req, res, next) => {
  if (!signupCode) return res.status(403).json({ error: 'التسجيل مقفل حالياً' });
  if (signupTries.blocked('signup')) return res.status(429).json({ error: 'محاولات كثيرة. جرّب بعد ساعة' });
  if (!same(req.body.signup_code || '', signupCode)) {
    signupTries.miss('signup');
    return res.status(403).json({ error: 'رمز التسجيل غير صحيح' });
  }
  const error = firstError(req);
  if (error) return res.status(400).json({ error });

  const { email, password, name } = req.body;
  try {
    const hash = await hashPassword(password);
    const user = await createAccount(pool, { name, email, hash, canStartTrees: true });
    res.status(201).json({ user: shownUser(user), token: sign(user), device: signDevice(user) });
  } catch (err) {
    next(err);
  }
});

router.post('/login', [
  // `login` is an email or a username. A page from before usernames sends `email`.
  (req, res, next) => { req.body = { ...req.body, login: req.body.login ?? req.body.email }; next(); },
  body('login').isString().bail().customSanitizer((v) => cleanLine(v, 255)).isLength({ min: 1, max: 255 }).withMessage('اكتب اسم المستخدم أو البريد'),
  body('password').isString().bail().notEmpty().withMessage('اكتب كلمة المرور'),
], async (req, res, next) => {
  const error = firstError(req);
  if (error) return res.status(400).json({ error });
  const { login, password } = req.body;

  try {
    const { user, key: typed } = await findByLogin(pool, login);
    const key = knowsDevice(req.body.device, user) ? `device:${user.id}` : `login:${typed}`;
    if (loginTries.blocked(key)) return res.status(429).json({ error: 'محاولات كثيرة. جرّب بعد ربع ساعة' });
    // Compared even when there is no such account, so the time it takes doesn't say which logins exist.
    const right = await checkPassword(password, user?.password_hash || await nobody);
    if (!user || !right) {
      loginTries.miss(key);
      return res.status(401).json({ error: 'اسم المستخدم أو البريد أو كلمة المرور غير صحيحة' });
    }
    if (isPublished(password)) {
      return res.status(403).json({ error: 'كلمة المرور هذه منشورة ولازم تتغيّر قبل الدخول' });
    }
    loginTries.clear(key);
    res.json({ user: shownUser(user), token: sign(user), device: signDevice(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows: [user] } = await pool.query('SELECT id, email, username, name FROM users WHERE id = $1', [req.user.id]);
    if (!user) return res.status(401).json({ error: 'سجّل دخولك أول' });
    res.json({ user, device: signDevice(user) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
