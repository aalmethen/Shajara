const express = require('express');
const { body, validationResult } = require('express-validator');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { requireTreeAdmin } = require('../middleware/treeAccess');

const router = express.Router({ mergeParams: true });

// POST /api/trees/:treeId/members — add member
router.post('/', requireAuth, requireTreeAdmin, [
  body('email').isEmail().withMessage('بريد إلكتروني غير صالح'),
  body('role').optional().isIn(['admin', 'viewer']).withMessage('دور غير صالح'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { treeId } = req.params;
  const { email, role } = req.body;

  try {
    // Find user by email
    const { rows: users } = await pool.query(
      'SELECT id FROM users WHERE lower(email) = lower($1)', [email]
    );

    if (users.length === 0) {
      return res.status(404).json({ error: 'المستخدم غير موجود - يجب التسجيل أولاً' });
    }

    const userId = users[0].id;

    const { rows } = await pool.query(
      `INSERT INTO tree_members (user_id, family_tree_id, role)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [userId, treeId, role || 'viewer']
    );

    res.status(201).json({ member: rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'المستخدم عضو بالفعل في هذه الشجرة' });
    }
    console.error('Add member error:', err);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// GET /api/trees/:treeId/members — list members
router.get('/', requireAuth, requireTreeAdmin, async (req, res) => {
  const { treeId } = req.params;

  try {
    const { rows } = await pool.query(
      `SELECT tm.id, tm.role, tm.created_at, u.email, u.name as user_name
       FROM tree_members tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.family_tree_id = $1
       ORDER BY tm.created_at`,
      [treeId]
    );

    res.json({ members: rows });
  } catch (err) {
    console.error('List members error:', err);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// PUT /api/trees/:treeId/members/:id — change role
router.put('/:id', requireAuth, requireTreeAdmin, async (req, res) => {
  const { treeId, id } = req.params;
  const { role } = req.body;
  if (!['admin', 'viewer'].includes(role)) return res.status(400).json({ error: 'دور غير صالح' });

  try {
    const { rows } = await pool.query(
      `UPDATE tree_members SET role = $1
       WHERE id = $2 AND family_tree_id = $3
       RETURNING *`,
      [role, id, treeId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'العضو غير موجود' });
    }

    res.json({ member: rows[0] });
  } catch (err) {
    console.error('Update member error:', err);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// DELETE /api/trees/:treeId/members/:id — remove member
router.delete('/:id', requireAuth, requireTreeAdmin, async (req, res) => {
  const { treeId, id } = req.params;

  try {
    const { rows } = await pool.query(
      'DELETE FROM tree_members WHERE id = $1 AND family_tree_id = $2 RETURNING *',
      [id, treeId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'العضو غير موجود' });
    }

    res.json({ message: 'تم إزالة العضو بنجاح' });
  } catch (err) {
    console.error('Delete member error:', err);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

module.exports = router;
