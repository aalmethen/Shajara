const express = require('express');
const crypto = require('crypto');
const pool = require('../db/pool');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { requireTreeAdmin, treeRole, signFamilyPass, familyKey, isFamilyKey } = require('../middleware/treeAccess');
const { getTreeData } = require('../utils/treeData');
const { redactForGuest } = require('../utils/privacy');
const { createLimiter } = require('../utils/limiter');
const { toLatinDigits } = require('../utils/digits');
const { UserError } = require('../utils/changes');

const router = express.Router();

const newCode = () => String(crypto.randomInt(0, 100000000)).padStart(8, '0');
// Short, easy to send on WhatsApp, and impossible to guess from the family's name.
const newSlug = () => Array.from(crypto.randomBytes(10), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

const codeTries = createLimiter({ max: 60, windowMs: 60 * 60 * 1000 });

const findTree = async (slug) =>
  (await pool.query('SELECT * FROM family_trees WHERE slug = $1', [slug])).rows[0];

// Start a family's tree
router.post('/', requireAuth, async (req, res, next) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
  if (!name) return res.status(400).json({ error: 'اكتب اسم العائلة' });

  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN');
    const { rows: [me] } = await db.query('SELECT can_start_trees FROM users WHERE id = $1', [req.user.id]);
    if (!me?.can_start_trees) throw new UserError('حسابك لتعديل الشجرة اللي اندعيت لها بس', 403);
    const { rows: [tree] } = await db.query(
      `INSERT INTO family_trees (name, slug, created_by, family_code, traversal_mode, depth_limit)
       VALUES ($1, $2, $3, $4, 'descendants', 20) RETURNING id, name, slug`,
      [name, newSlug(), req.user.id, newCode()]
    );
    await db.query(`INSERT INTO tree_members (user_id, family_tree_id, role) VALUES ($1, $2, 'admin')`, [req.user.id, tree.id]);
    await db.query('COMMIT');
    res.status(201).json({ tree });
  } catch (err) {
    await db?.query('ROLLBACK');
    next(err);
  } finally {
    db?.release();
  }
});

// The trees I belong to
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT ft.id, ft.name, ft.slug, tm.role,
         (SELECT COUNT(*)::int FROM persons p WHERE p.home_tree_id = ft.id AND p.deleted_at IS NULL) AS person_count
       FROM family_trees ft
       JOIN tree_members tm ON tm.family_tree_id = ft.id
       WHERE tm.user_id = $1
       ORDER BY ft.updated_at DESC`,
      [req.user.id]
    );
    const { rows: [me] } = await pool.query('SELECT can_start_trees FROM users WHERE id = $1', [req.user.id]);
    res.json({ trees: rows, canStart: !!me?.can_start_trees });
  } catch (err) {
    next(err);
  }
});

// Open a tree. What comes back depends on who is asking.
router.get('/:slug', optionalAuth, async (req, res, next) => {
  try {
    const tree = await findTree(req.params.slug);
    if (!tree) return res.status(404).json({ error: 'ما لقينا شجرة على هذا الرابط' });

    let role = await treeRole(req, tree);
    if (!role) return res.status(403).json({ locked: true, name: tree.name, error: 'الشجرة للعائلة فقط' });

    // An admin can check what an outsider would see.
    const preview = role === 'admin' && req.query.as === 'guest';
    if (preview) role = 'guest';

    let data = await getTreeData(tree.id);
    if (role === 'guest') data = redactForGuest(data.persons, data.spouses);

    res.json({
      tree: {
        id: tree.id, name: tree.name, slug: tree.slug, root_person_id: tree.root_person_id, visibility: tree.visibility,
        // The story can name anyone, so like notes about a person it stays with the family.
        ...(role === 'guest' ? {} : { story: tree.description || '' }),
      },
      role,
      preview,
      ...(role === 'admin' ? { familyCode: tree.family_code, familyKey: familyKey(tree) } : {}),
      ...data,
    });
  } catch (err) {
    next(err);
  }
});

// A relative opens the one-tap link, or types the family code once, and gets a pass for this tree only
router.post('/:slug/enter', async (req, res, next) => {
  try {
    const tree = await findTree(req.params.slug);
    if (!tree) return res.status(404).json({ error: 'ما لقينا شجرة على هذا الرابط' });
    // Old links stay in chats and keep being tapped. They never count as guesses, or they would lock the family out.
    if (req.body.key !== undefined) {
      if (isFamilyKey(tree, req.body.key)) return res.json({ pass: signFamilyPass(tree) });
      return res.status(403).json({ error: 'هذا الرابط قديم. اطلب الرابط الجديد من مسؤول الشجرة' });
    }
    if (codeTries.blocked(tree.id)) {
      return res.status(429).json({ error: 'محاولات كثيرة. جرّب بعد ساعة أو كلّم مسؤول الشجرة' });
    }
    const typed = Buffer.from(toLatinDigits(req.body.code).replace(/\D/g, ''));
    const real = Buffer.from(tree.family_code);
    if (typed.length !== real.length || !crypto.timingSafeEqual(typed, real)) {
      codeTries.miss(tree.id);
      return res.status(403).json({ error: 'الرمز غير صحيح. تأكد منه مع اللي أرسل لك الرابط' });
    }
    res.json({ pass: signFamilyPass(tree) });
  } catch (err) {
    next(err);
  }
});

// Name, story, and who can open the link
router.put('/:treeId', requireAuth, requireTreeAdmin, async (req, res, next) => {
  const { name, visibility, story } = req.body;
  if (visibility !== undefined && !['family', 'link'].includes(visibility)) {
    return res.status(400).json({ error: 'اختيار غير صحيح' });
  }
  if (story !== undefined && (typeof story !== 'string' || story.trim().length > 2000)) {
    return res.status(400).json({ error: 'القصة طويلة. خلها أقل من ٢٠٠٠ حرف' });
  }
  try {
    await pool.query(
      `UPDATE family_trees SET name = COALESCE($2, name), visibility = COALESCE($3, visibility),
         description = CASE WHEN $4 THEN NULLIF($5, '') ELSE description END, updated_at = NOW() WHERE id = $1`,
      [req.params.treeId, String(name || '').trim().slice(0, 120) || null, visibility ?? null, story !== undefined, (story ?? '').trim()]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// A new code: everyone without an account that edits the tree has to enter it again
router.post('/:treeId/new-code', requireAuth, requireTreeAdmin, async (req, res, next) => {
  try {
    const { rows: [tree] } = await pool.query(
      'UPDATE family_trees SET family_code = $2, code_version = code_version + 1 WHERE id = $1 RETURNING id, family_code, code_version',
      [req.params.treeId, newCode()]
    );
    await pool.query(`DELETE FROM tree_members WHERE family_tree_id = $1 AND role = 'viewer'`, [req.params.treeId]);
    res.json({ familyCode: tree.family_code, familyKey: familyKey(tree) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
