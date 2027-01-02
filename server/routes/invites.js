const express = require('express');
const crypto = require('crypto');
const pool = require('../db/pool');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { IS_MAIN, requireTreeAdmin, isUuid } = require('../middleware/treeAccess');
const { sign, shownUser, cleanLine, invitedAccount, firstError, hashPassword, signDevice, findByLogin, taken, createAccount } = require('../utils/accounts');
const { UserError } = require('../utils/changes');
const { createLimiter } = require('../utils/limiter');

/**
 * An invite gives whoever opens it first the right to edit one tree, or to run it with its main admin, so:
 *  - it works once, for 7 days, and an admin can withdraw it before that
 *  - it stops working if the admin who made it could no longer make it: only a main admin invites an admin
 *  - the link can't be guessed, and only its fingerprint is stored, so it is shown once
 *  - it travels after the # of the address and then in a request's body, so our own logs and a chat's preview never see it.
 *    Whoever carries the message does, as with any link
 */
const DAYS = 7;
const MAX_OPEN = 20;
const hashOf = (token) => crypto.createHash('sha256').update(typeof token === 'string' ? token : '').digest('hex');

const IS_OPEN = `(i.used_at IS NULL AND i.withdrawn_at IS NULL AND i.expires_at > NOW() AND EXISTS (
  SELECT 1 FROM tree_members m
  WHERE m.user_id = i.created_by AND m.family_tree_id = i.family_tree_id AND m.role = 'admin' AND (i.role = 'editor' OR ${IS_MAIN})))`;

const OVER = 'هذي الدعوة انتهت أو انسحبت. اطلب دعوة جديدة من اللي أرسلها لك';
const USED = 'هذي الدعوة انستخدمت من قبل، وكل دعوة تشتغل مرة وحدة';

/** What the sharing page lists. */
const openInvites = async (treeId) => (await pool.query(
  `SELECT i.id, i.label, i.role, i.expires_at FROM tree_invites i
   WHERE i.family_tree_id = $1 AND ${IS_OPEN} ORDER BY i.created_at`, [treeId]
)).rows;

// --- /api/trees/:treeId/invites, for the tree's admins
const isMain = async (treeId, userId) => (await pool.query(
  `SELECT 1 FROM tree_members m WHERE m.family_tree_id = $1 AND m.user_id = $2 AND ${IS_MAIN}`, [treeId, userId]
)).rows.length > 0;

const forTree = express.Router({ mergeParams: true });
forTree.use(requireAuth, requireTreeAdmin);

forTree.post('/', async (req, res, next) => {
  try {
    const { treeId } = req.params;
    const label = cleanLine(req.body.label, 60);
    if (!label) throw new UserError('اكتب لمنو الدعوة');
    const { role = 'editor' } = req.body;
    if (!['admin', 'editor'].includes(role)) throw new UserError('اختيار غير صحيح');
    if (role === 'admin' && !(await isMain(treeId, req.user.id))) throw new UserError('ما يضيف مسؤول إلا المسؤول الرئيسي', 403);
    const { rows: out } = await pool.query(
      `SELECT i.role FROM tree_invites i WHERE i.family_tree_id = $1 AND ${IS_OPEN} AND (i.created_by = $2 OR i.role = 'admin')`, [treeId, req.user.id]
    );
    // One at a time: a second link for the same person would let them bring in an admin of their own.
    if (role === 'admin' && out.some((i) => i.role === 'admin')) throw new UserError('فيه دعوة مسؤول ما انقبلت للحين. اسحبها أول، وبعدها سوّ وحدة جديدة');
    if (out.length >= MAX_OPEN) throw new UserError('عندك دعوات كثيرة ما انستخدمت. اسحب اللي ما تحتاجها أول');
    const token = crypto.randomBytes(16).toString('hex');
    const { rows: [invite] } = await pool.query(
      `INSERT INTO tree_invites (family_tree_id, label, token_hash, created_by, expires_at, role)
       VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5), $6) RETURNING id, label, role, expires_at`,
      [treeId, label, hashOf(token), req.user.id, DAYS, role]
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
         WHERE id = $1 AND family_tree_id = $2 AND used_at IS NULL AND (role = 'editor' OR $3) RETURNING id`,
        [id, treeId, await isMain(treeId, req.user.id)])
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
  `SELECT i.id, i.family_tree_id, i.role, i.used_at, ${IS_OPEN} AS is_open, t.name AS tree_name, t.slug, u.name AS maker_name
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
      `INSERT INTO tree_members (user_id, family_tree_id, role, invited) VALUES ($1, $2, $3, true)
       ON CONFLICT (user_id, family_tree_id) DO UPDATE SET role = EXCLUDED.role, invited = true
         WHERE tree_members.role = 'viewer' OR (tree_members.role = 'editor' AND EXCLUDED.role = 'admin')
       RETURNING id`, [user.id, invite.family_tree_id, invite.role]
    );
    // Someone who already had as much keeps it, and the invite stays for the person it was meant for.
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
        `SELECT m.role, ${IS_MAIN} AS main FROM tree_members m WHERE m.user_id = $1 AND m.family_tree_id = $2 AND m.role IN ('admin', 'editor')`,
        [req.user.id, invite.family_tree_id]
      );
      // An editor invited to run the tree still has something to accept.
      if (mine && (mine.role === 'admin' || invite.role === 'editor')) return res.json({ state: 'member', role: mine.role, main: mine.main, open: invite.is_open, slug: invite.slug, tree: invite.tree_name });
    }
    if (invite.is_open) return res.json({ state: 'open', role: invite.role, tree: invite.tree_name, from: invite.maker_name });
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
open.post('/register', invitedAccount, async (req, res, next) => {
  try {
    const { token, name, email, username, password } = req.body;
    const invite = await findInvite(pool, token);
    if (!invite?.is_open) throw new UserError(invite?.used_at ? USED : OVER, 410);
    const error = firstError(req);
    if (error) throw new UserError(error);
    if (accountTries.blocked(invite.id)) throw new UserError('محاولات كثيرة. جرّب بعد ساعة', 429);
    accountTries.miss(invite.id);
    if ((await findByLogin(pool, username ?? email)).user) throw taken({ username }); // before the slow part

    const hash = await hashPassword(password);
    const { user, slug } = await accept(token, (db) => createAccount(db, { name, email, username, hash, canStartTrees: false }));
    res.status(201).json({ user: shownUser(user), token: sign(user), device: signDevice(user), slug });
  } catch (err) {
    if (err.hasAccount !== undefined) return res.status(err.status).json({ error: err.message, hasAccount: err.hasAccount });
    next(err);
  }
});

module.exports = { forTree, open, openInvites };
