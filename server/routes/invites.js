const express = require('express');
const crypto = require('crypto');
const pool = require('../db/pool');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { requireTreeAdmin, isUuid } = require('../middleware/treeAccess');
const { sign, cleanLine, newAccount, firstError, hashPassword, emailTaken, createAccount, EMAIL_TAKEN } = require('../utils/accounts');
const { UserError } = require('../utils/changes');
const { createLimiter } = require('../utils/limiter');

/**
 * An invite gives whoever opens it first the right to edit one tree, so:
 *  - it works once, for 7 days, and an admin can withdraw it before that
 *  - it stops working if the admin who made it is no longer an admin
 *  - the link can't be guessed, and only its fingerprint is stored, so it is shown once
 *  - it travels after the # of the address and then in a request's body, so our own logs and a chat's preview never see it.
 *    Whoever carries the message does, as with any link
 */
const DAYS = 7;
const MAX_OPEN = 20;
const hashOf = (token) => crypto.createHash('sha256').update(typeof token === 'string' ? token : '').digest('hex');

const IS_OPEN = `(i.used_at IS NULL AND i.withdrawn_at IS NULL AND i.expires_at > NOW() AND EXISTS (
  SELECT 1 FROM tree_members maker
  WHERE maker.user_id = i.created_by AND maker.family_tree_id = i.family_tree_id AND maker.role = 'admin'))`;

const OVER = 'هذي الدعوة انتهت أو انسحبت. اطلب دعوة جديدة من اللي أرسلها لك';
const USED = 'هذي الدعوة انستخدمت من قبل، وكل دعوة تشتغل مرة وحدة';

/** What the sharing page lists. */
const openInvites = async (treeId) => (await pool.query(
  `SELECT i.id, i.label, i.expires_at FROM tree_invites i
   WHERE i.family_tree_id = $1 AND ${IS_OPEN} ORDER BY i.created_at`, [treeId]
)).rows;

// --- /api/trees/:treeId/invites, for the tree's admins
const forTree = express.Router({ mergeParams: true });
forTree.use(requireAuth, requireTreeAdmin);

forTree.post('/', async (req, res, next) => {
  try {
    const { treeId } = req.params;
    const label = cleanLine(req.body.label, 60);
    if (!label) throw new UserError('اكتب لمنو الدعوة');
    if ((await openInvites(treeId)).length >= MAX_OPEN) throw new UserError('عندك دعوات كثيرة ما انستخدمت. اسحب اللي ما تحتاجها أول');
    const token = crypto.randomBytes(16).toString('hex');
    const { rows: [invite] } = await pool.query(
      `INSERT INTO tree_invites (family_tree_id, label, token_hash, created_by, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5)) RETURNING id, label, expires_at`,
      [treeId, label, hashOf(token), req.user.id, DAYS]
    );
    res.status(201).json({ invite, token });
  } catch (err) {
    next(err);
  }
});

forTree.delete('/:id', async (req, res, next) => {
  try {
    const { treeId, id } = req.params;
    const { rows: [gone] } = isUuid(id)
      ? await pool.query(
        `UPDATE tree_invites SET withdrawn_at = COALESCE(withdrawn_at, NOW())
         WHERE id = $1 AND family_tree_id = $2 AND used_at IS NULL RETURNING id`, [id, treeId])
      : { rows: [] };
    if (!gone) throw new UserError('ما قدرنا نسحبها. يمكن انقبلت قبل شوي، فشوف القائمة', 409);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- /api/invites, for whoever holds the link
const open = express.Router();
const accountTries = createLimiter({ max: 20, windowMs: 60 * 60 * 1000 });

const findInvite = async (db, token, lock = '') => (await db.query(
  `SELECT i.id, i.family_tree_id, i.used_at, ${IS_OPEN} AS is_open, t.name AS tree_name, t.slug, u.name AS maker_name
   FROM tree_invites i JOIN family_trees t ON t.id = i.family_tree_id JOIN users u ON u.id = i.created_by
   WHERE i.token_hash = $1 ${lock}`, [hashOf(token)]
)).rows[0];

/** Uses the invite up and lets the account in, both or neither. `getUser(db)` finds or makes the account. */
async function accept(token, getUser) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // The lock makes two people opening one link at the same moment take turns. Then look again at what is true now.
    await db.query('SELECT 1 FROM tree_invites WHERE token_hash = $1 FOR UPDATE', [hashOf(token)]);
    const invite = await findInvite(db, token);
    if (!invite?.is_open) throw new UserError(invite?.used_at ? USED : OVER, 410);
    const user = await getUser(db);
    const { rows: [joined] } = await db.query(
      `INSERT INTO tree_members (user_id, family_tree_id, role) VALUES ($1, $2, 'editor')
       ON CONFLICT (user_id, family_tree_id) DO UPDATE SET role = 'editor' WHERE tree_members.role = 'viewer'
       RETURNING id`, [user.id, invite.family_tree_id]
    );
    // Someone who could already edit keeps what they had, and the invite stays for the person it was meant for.
    if (joined) await db.query('UPDATE tree_invites SET used_at = NOW(), used_by = $2 WHERE id = $1', [invite.id, user.id]);
    await db.query('COMMIT');
    return { user, slug: invite.slug };
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

// What the invite's page shows first. Looking never uses the invite up.
open.post('/look', optionalAuth, async (req, res, next) => {
  try {
    const invite = await findInvite(pool, req.body.token);
    if (!invite) throw new UserError(OVER, 410);
    if (req.user) {
      const { rows: [mine] } = await pool.query(
        `SELECT role FROM tree_members WHERE user_id = $1 AND family_tree_id = $2 AND role IN ('admin', 'editor')`,
        [req.user.id, invite.family_tree_id]
      );
      if (mine) return res.json({ state: 'member', role: mine.role, open: invite.is_open, slug: invite.slug, tree: invite.tree_name });
    }
    if (invite.is_open) return res.json({ state: 'open', tree: invite.tree_name, from: invite.maker_name });
    if (invite.used_at) return res.json({ state: 'used', message: USED, slug: invite.slug });
    throw new UserError(OVER, 410);
  } catch (err) {
    next(err);
  }
});

// Someone who already has an account
open.post('/join', requireAuth, async (req, res, next) => {
  try {
    const { slug } = await accept(req.body.token, async (db) => {
      const { rows: [user] } = await db.query('SELECT id FROM users WHERE id = $1', [req.user.id]);
      if (!user) throw new UserError('سجّل دخولك أول', 401);
      return user;
    });
    res.json({ slug });
  } catch (err) {
    next(err);
  }
});

// Someone new: the invite stands in for the sign-up code
open.post('/register', newAccount, async (req, res, next) => {
  try {
    const { token, name, email, password } = req.body;
    const invite = await findInvite(pool, token);
    if (!invite?.is_open) throw new UserError(invite?.used_at ? USED : OVER, 410);
    const error = firstError(req);
    if (error) throw new UserError(error);
    if (accountTries.blocked(invite.id)) throw new UserError('محاولات كثيرة. جرّب بعد ساعة', 429);
    accountTries.miss(invite.id);
    if (await emailTaken(pool, email)) return res.status(409).json({ error: EMAIL_TAKEN, hasAccount: true }); // before the slow part

    const hash = await hashPassword(password);
    const { user, slug } = await accept(token, (db) => createAccount(db, { name, email, hash, canStartTrees: false }));
    res.status(201).json({ user, token: sign(user), slug });
  } catch (err) {
    if (err.hasAccount) return res.status(err.status).json({ error: err.message, hasAccount: true });
    next(err);
  }
});

module.exports = { forTree, open, openInvites };
