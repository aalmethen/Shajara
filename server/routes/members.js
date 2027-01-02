const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { IS_MAIN, requireTreeAdmin, isUuid } = require('../middleware/treeAccess');
const { UserError } = require('../utils/changes');
const { openInvites } = require('./invites');

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTreeAdmin);

// Everyone with an account on this tree, and the invites nobody has used yet
router.get('/', async (req, res, next) => {
  const { treeId } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT m.id, m.role, ${IS_MAIN} AS main, u.name, u.email, u.username, m.user_id = $2 AS you,
         (SELECT i.label FROM tree_invites i WHERE i.family_tree_id = m.family_tree_id AND i.used_by = m.user_id
          ORDER BY i.used_at DESC LIMIT 1) AS invited_as
       FROM tree_members m JOIN users u ON u.id = m.user_id
       WHERE m.family_tree_id = $1
       ORDER BY NOT ${IS_MAIN}, m.role = 'viewer', m.role, m.created_at`,
      [treeId, req.user.id]
    );
    // What the person asking may do with each, so the page never offers what would be refused.
    const main = !!rows.find((m) => m.you)?.main;
    res.json({
      // What a main admin signs in with is not for the admins they invite.
      members: rows.map((m) => ({ ...m, ...(m.main && !main ? { email: null, username: null } : {}), removable: !m.you && (main || m.role !== 'admin') })),
      invites: (await openInvites(treeId)).map((i) => ({ ...i, removable: main || i.role !== 'admin' })),
      canInviteAdmin: main,
    });
  } catch (err) {
    next(err);
  }
});

// Nobody removes themselves, and only a main admin removes an admin, so a tree always keeps a main admin.
router.delete('/:id', async (req, res, next) => {
  const { treeId, id } = req.params;
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN');
    // One at a time per tree: two admins removing each other must not both succeed.
    await db.query('SELECT 1 FROM family_trees WHERE id = $1 FOR UPDATE', [treeId]);
    const { rows: [me] } = await db.query(
      `SELECT m.id, ${IS_MAIN} AS main FROM tree_members m WHERE m.user_id = $1 AND m.family_tree_id = $2 AND m.role = 'admin'`, [req.user.id, treeId]
    );
    if (!me) throw new UserError('هذا لمسؤول الشجرة فقط', 403);
    const { rows: [them] } = isUuid(id)
      ? await db.query('SELECT id, user_id, role FROM tree_members WHERE id = $1 AND family_tree_id = $2 FOR UPDATE', [id, treeId])
      : { rows: [] };
    if (!them) throw new UserError('هذا الشخص مو موجود في القائمة', 404);
    if (them.id === me.id) throw new UserError('ما تقدر تشيل نفسك');
    if (them.role === 'admin' && !me.main) throw new UserError('ما يشيل المسؤول إلا المسؤول الرئيسي', 403);
    await db.query('DELETE FROM tree_members WHERE id = $1', [them.id]);
    // Their links must not wake up if they are ever let back in.
    await db.query(
      'UPDATE tree_invites SET withdrawn_at = NOW() WHERE family_tree_id = $1 AND created_by = $2 AND used_at IS NULL AND withdrawn_at IS NULL',
      [treeId, them.user_id]
    );
    await db.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await db?.query('ROLLBACK');
    next(err);
  } finally {
    db?.release();
  }
});

module.exports = router;
