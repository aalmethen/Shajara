const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const { jwtSecret } = require('../config');

const isUuid = (v) => /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v || '');

/** The pass a relative gets after typing the family code. A new code ends every old pass. */
const signFamilyPass = (tree) =>
  jwt.sign({ treeId: tree.id, codeVersion: tree.code_version }, jwtSecret, { expiresIn: '180d' });

/**
 * The key inside the family's one-tap link. It can't be guessed or turned back into the family
 * code, nothing stores it, and a new code changes it, so links sent before then stop working.
 * Letters and digits only: chat apps can drop a dash or underscore from the end of a link.
 */
const familyKey = (tree) =>
  crypto.createHmac('sha256', jwtSecret).update(`family-link:${tree.id}:${tree.code_version}`).digest('hex').slice(0, 24);

function isFamilyKey(tree, key) {
  const given = Buffer.from(typeof key === 'string' ? key : ''), real = Buffer.from(familyKey(tree));
  return given.length === real.length && crypto.timingSafeEqual(given, real);
}

function hasFamilyPass(req, tree) {
  try {
    const pass = jwt.verify(req.headers['x-family-pass'] || '', jwtSecret);
    return pass.treeId === tree.id && pass.codeVersion === tree.code_version;
  } catch {
    return false;
  }
}

/** 'admin' | 'editor' | 'family' | 'guest' (sees a reduced tree) | null (sees nothing) */
async function treeRole(req, tree) {
  if (req.user) {
    const { rows } = await pool.query(
      'SELECT role FROM tree_members WHERE user_id = $1 AND family_tree_id = $2',
      [req.user.id, tree.id]
    );
    if (rows[0]) return ['admin', 'editor'].includes(rows[0].role) ? rows[0].role : 'family';
  }
  if (hasFamilyPass(req, tree)) return 'family';
  return tree.visibility === 'link' ? 'guest' : null;
}

/** For routes under /api/trees/:treeId that only some of this family's accounts may use. */
const requireRole = (roles, error) => async function checkRole(req, res, next) {
  const { treeId } = req.params;
  try {
    const { rows } = isUuid(treeId)
      ? await pool.query(
        `SELECT 1 FROM tree_members WHERE user_id = $1 AND family_tree_id = $2 AND role::text = ANY($3)`,
        [req.user.id, treeId, roles]
      )
      : { rows: [] };
    if (!rows[0]) return res.status(403).json({ error });
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * For use inside SQL, where `m` is a tree_members row. A main admin didn't come by an invite: whoever started the tree,
 * and the admins from before invites. Only they make admins and remove them, so an invited admin can't push them out.
 */
const IS_MAIN = `(m.role = 'admin' AND NOT m.invited)`;

/** Who opens and edits the tree, its name and story, and whole files. */
const requireTreeAdmin = requireRole(['admin'], 'هذا لمسؤول الشجرة فقط');
/** People and marriages. */
const requireTreeEditor = requireRole(['admin', 'editor'], 'التعديل لمسؤول الشجرة واللي يدعوهم فقط');

module.exports = { IS_MAIN, requireTreeAdmin, requireTreeEditor, treeRole, signFamilyPass, familyKey, isFamilyKey, isUuid };
