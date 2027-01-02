const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { requireTreeAdmin, isUuid } = require('../middleware/treeAccess');
const { UserError } = require('../utils/changes');
const { openInvites } = require('./invites');

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTreeAdmin);

// Everyone with an account on this tree, and the invites nobody has used yet
router.get('/', async (req, res, next) => {
  const { treeId } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT tm.id, tm.role, u.name, u.email, tm.user_id = $2 AS you,
         (SELECT i.label FROM tree_invites i WHERE i.family_tree_id = tm.family_tree_id AND i.used_by = tm.user_id
          ORDER BY i.used_at DESC LIMIT 1) AS invited_as
       FROM tree_members tm JOIN users u ON u.id = tm.user_id
       WHERE tm.family_tree_id = $1
       ORDER BY tm.role = 'viewer', tm.role, tm.created_at`,
      [treeId, req.user.id]
    );
    res.json({ members: rows, invites: await openInvites(treeId) });
  } catch (err) {
    next(err);
  }
});

// Nobody removes themselves, so a tree always keeps an admin.
router.delete('/:id', async (req, res, next) => {
  const { treeId, id } = req.params;
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN');
    // One at a time per tree: two admins removing each other must not both succeed.
    await db.query('SELECT 1 FROM family_trees WHERE id = $1 FOR UPDATE', [treeId]);
    const { rows: [me] } = await db.query(
      `SELECT id FROM tree_members WHERE user_id = $1 AND family_tree_id = $2 AND role = 'admin'`, [req.user.id, treeId]
    );
    if (!me) throw new UserError('هذا لمسؤول الشجرة فقط', 403);
    if (me.id === id) throw new UserError('ما تقدر تشيل نفسك');
    const { rowCount } = isUuid(id)
      ? await db.query('DELETE FROM tree_members WHERE id = $1 AND family_tree_id = $2', [id, treeId])
      : { rowCount: 0 };
    if (!rowCount) throw new UserError('هذا الشخص مو موجود في القائمة', 404);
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
