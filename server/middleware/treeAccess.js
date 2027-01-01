const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const { jwtSecret } = require('../config');

const isUuid = (v) => /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v || '');

/** The pass a relative gets after typing the family code. A new code ends every old pass. */
const signFamilyPass = (tree) =>
  jwt.sign({ treeId: tree.id, codeVersion: tree.code_version }, jwtSecret, { expiresIn: '180d' });

function hasFamilyPass(req, tree) {
  try {
    const pass = jwt.verify(req.headers['x-family-pass'] || '', jwtSecret);
    return pass.treeId === tree.id && pass.codeVersion === tree.code_version;
  } catch {
    return false;
  }
}

/** 'admin' | 'family' | 'guest' (sees a reduced tree) | null (sees nothing) */
async function treeRole(req, tree) {
  if (req.user) {
    const { rows } = await pool.query(
      'SELECT role FROM tree_members WHERE user_id = $1 AND family_tree_id = $2',
      [req.user.id, tree.id]
    );
    if (rows[0]) return rows[0].role === 'admin' ? 'admin' : 'family';
  }
  if (hasFamilyPass(req, tree)) return 'family';
  return tree.visibility === 'link' ? 'guest' : null;
}

/** For routes under /api/trees/:treeId that only this family's admins may use. */
async function requireTreeAdmin(req, res, next) {
  const { treeId } = req.params;
  try {
    const { rows } = isUuid(treeId)
      ? await pool.query(
        `SELECT 1 FROM tree_members WHERE user_id = $1 AND family_tree_id = $2 AND role = 'admin'`,
        [req.user.id, treeId]
      )
      : { rows: [] };
    if (!rows[0]) return res.status(403).json({ error: 'التعديل لمسؤول الشجرة فقط' });
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { requireTreeAdmin, treeRole, signFamilyPass, isUuid };
