const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { jwtSecret, isPublished } = require('../config');
const { UserError } = require('./changes');

/**
 * Says that this account has been open on this device. It opens nothing by itself: it only gives the device its own
 * count of wrong passwords, so nobody can shut someone out by typing wrong ones for them elsewhere.
 */
const signDevice = (user) => jwt.sign({ device: user.id }, jwtSecret, { expiresIn: '365d' });
function knowsDevice(token, user) {
  try { return !!user && jwt.verify(typeof token === 'string' ? token : '', jwtSecret).device === user.id; } catch { return false; }
}

const sign = (user) => jwt.sign({ userId: user.id }, jwtSecret, { expiresIn: '7d' });
/** What the person signed in gets to know about their own account. */
const shownUser = ({ id, name, email, username }) => ({ id, name, email, username });

/** One line of visible text. Invisible characters go: they can turn text around, or leave a name that looks empty. */
const cleanLine = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim().slice(0, max) : '');

const nameRule = body('name').isString().bail().customSanitizer((v) => cleanLine(v, 200)).matches(/[\p{L}\p{N}]/u).withMessage('اكتب اسمك').isLength({ max: 60 }).withMessage('الاسم طويل');
const emailRule = (chain = body('email')) => chain.isString().bail().customSanitizer((v) => cleanLine(v, 255)).isEmail().withMessage('البريد الإلكتروني غير صحيح');
const passwordRule = body('password').isString().bail().isLength({ min: 8 }).withMessage('كلمة المرور لازم تكون ٨ أحرف أو أكثر')
  .isLength({ max: 200 }).withMessage('كلمة المرور طويلة').custom((v) => !isPublished(v)).withMessage('اختر كلمة مرور ثانية')
  .custom((v, { req }) => v.toLowerCase() !== String(req.body.username || req.body.email || '').toLowerCase()).withMessage('كلمة المرور لازم تختلف عن اسم المستخدم');

/** For someone starting a tree. */
const newAccount = [nameRule, emailRule(), passwordRule];

/** `login` is one box for either: with an @ it is an email, without one a username. */
function splitLogin(req, res, next) {
  const { login, ...rest } = req.body;
  if (login !== undefined) {
    const text = typeof login === 'string' ? cleanLine(login, 255) : login;
    req.body = { ...rest, email: undefined, username: undefined, [typeof text === 'string' && !text.includes('@') ? 'username' : 'email']: text };
  } else {
    req.body = { ...rest, username: undefined }; // a page from before usernames sends `email`
  }
  next();
}

const USERNAME = 'اسم المستخدم بالإنجليزي: يبدأ بحرف، ومن ٣ إلى ٣٠ حرف أو رقم، بدون مسافات';
/** For someone invited: a username will do, no email needed. */
const invitedAccount = [
  splitLogin,
  nameRule,
  emailRule(body('email').if(body('username').not().exists())),
  body('username').optional().isLength({ min: 3, max: 30 }).withMessage(USERNAME).matches(/^[a-z][a-z0-9]*([._-][a-z0-9]+)*$/i).withMessage(USERNAME),
  passwordRule,
];
const firstError = (req) => validationResult(req).array()[0]?.msg;

/** Passwords are slow to check on purpose. Two at a time, and a short line behind them, so a flood can't stall the site. */
const LINE = 10;
let running = 0;
const line = [];
async function inTurn(work) {
  if (running >= 2) {
    if (line.length >= LINE) throw new UserError('فيه زحمة الحين. جرّب بعد دقيقة', 429);
    await new Promise((go) => { line.push(go); });
  } else running += 1;
  try { return await work(); } finally { if (line.length) line.shift()(); else running -= 1; }
}
const hashPassword = (password) => inTurn(() => bcrypt.hash(password, 12));
const checkPassword = (password, hash) => inTurn(() => bcrypt.compare(password, hash));

/** The account, and `key`: the login as the database compares it, so no other spelling of it gets its own count of tries. */
async function findByLogin(db, login) {
  const { rows: [{ key, ...user }] } = await db.query(
    `SELECT lower($1) AS key, u.id, u.name, u.email, u.username, u.password_hash
     FROM (SELECT 1) AS one LEFT JOIN users u ON ${login.includes('@') ? 'lower(u.email)' : 'lower(u.username)'} = lower($1)`, [login]
  );
  return { key, user: user.id ? user : null };
}

/** Someone who may be the same person, or not: an email is theirs, a username can be anyone's. */
const taken = ({ username }) => Object.assign(
  new UserError(username ? 'اسم المستخدم مأخوذ. اختر اسم ثاني' : 'هذا البريد مسجّل من قبل', 409), { hasAccount: !username }
);

/** `hash` is made before a transaction starts, since it takes a while. */
async function createAccount(db, { name, email, username, hash, canStartTrees }) {
  const { rows: [user] } = await db.query(
    `INSERT INTO users (email, username, password_hash, name, can_start_trees)
     SELECT lower($1::text), $2::text, $3, $4, $5
     WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1::text))
     ON CONFLICT DO NOTHING RETURNING id, email, username, name`,
    [email ?? null, username ?? null, hash, name, canStartTrees]
  );
  if (!user) throw taken({ username });
  return user;
}

module.exports = { sign, shownUser, cleanLine, newAccount, invitedAccount, firstError, hashPassword, checkPassword, signDevice, knowsDevice, findByLogin, taken, createAccount };
