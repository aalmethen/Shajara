const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { jwtSecret, isPublished } = require('../config');
const { UserError } = require('./changes');

const sign = (user) => jwt.sign({ userId: user.id, email: user.email }, jwtSecret, { expiresIn: '7d' });

/** One line of visible text. Invisible characters go: they can turn text around, or leave a name that looks empty. */
const cleanLine = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim().slice(0, max) : '');

/** What a new account needs: for someone starting a tree, and for someone invited to edit one. */
const newAccount = [
  body('name').isString().bail().customSanitizer((v) => cleanLine(v, 200)).matches(/[\p{L}\p{N}]/u).withMessage('اكتب اسمك').isLength({ max: 60 }).withMessage('الاسم طويل'),
  body('email').isString().bail().trim().isEmail().withMessage('البريد الإلكتروني غير صحيح'),
  body('password').isString().bail().isLength({ min: 8 }).withMessage('كلمة المرور لازم تكون ٨ أحرف أو أكثر')
    .isLength({ max: 200 }).withMessage('كلمة المرور طويلة').custom((v) => !isPublished(v)).withMessage('اختر كلمة مرور ثانية'),
];
const firstError = (req) => validationResult(req).array()[0]?.msg;

const hashPassword = (password) => bcrypt.hash(password, 12);

const EMAIL_TAKEN = 'هذا البريد مسجّل من قبل';
const emailTaken = async (db, email) =>
  (await db.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email])).rows.length > 0;

/** `hash` is made before a transaction starts, since it takes a while. */
async function createAccount(db, { name, email, hash, canStartTrees }) {
  const { rows: [user] } = await db.query(
    `INSERT INTO users (email, password_hash, name, can_start_trees)
     SELECT lower($1), $2, $3, $4 WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1))
     ON CONFLICT (email) DO NOTHING RETURNING id, email, name`,
    [email, hash, name, canStartTrees]
  );
  if (!user) throw Object.assign(new UserError(EMAIL_TAKEN, 409), { hasAccount: true });
  return user;
}

module.exports = { sign, cleanLine, newAccount, firstError, hashPassword, emailTaken, createAccount, EMAIL_TAKEN };
