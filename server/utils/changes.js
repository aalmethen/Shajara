const pool = require('../db/pool');

const PERSON_FIELDS = ['first_name', 'family_name', 'gender', 'father_id', 'mother_id', 'birth_date', 'death_date', 'status', 'bio'];
const SPOUSE_FIELDS = ['marriage_date', 'divorce_date', 'marriage_order', 'status'];

class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/**
 * Asked again once the tree is locked, because removing someone takes the same lock:
 * an edit that was waiting behind their removal is refused.
 */
async function stillEdits(db, treeId, userId) {
  const { rows } = await db.query(
    `SELECT 1 FROM tree_members WHERE family_tree_id = $1 AND user_id = $2 AND role IN ('admin', 'editor')`, [treeId, userId]
  );
  if (!rows.length) throw new UserError('ما عاد عندك تعديل على هذي الشجرة', 403);
}

/**
 * Runs one edit to a tree and saves how to take it back, all or nothing.
 * `work(edit)` makes the edit through the helpers below, which note each step.
 */
async function changeTree(treeId, userId, action, work) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // One edit at a time per tree.
    const { rows: [tree] } = await db.query('SELECT id, root_person_id FROM family_trees WHERE id = $1 FOR UPDATE', [treeId]);
    if (!tree) throw new UserError('الشجرة غير موجودة', 404);
    await stillEdits(db, treeId, userId);

    const steps = [];
    const edit = { db, tree, ...helpers(db, tree, userId, steps) };
    const result = await work(edit);

    const { rows: [entry] } = await db.query(
      `INSERT INTO audit_log (family_tree_id, action, entity_type, entity_id, changed_by, new_value)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [treeId, action, result.type, result.id, userId, JSON.stringify({ steps })]
    );
    await db.query('UPDATE family_trees SET updated_at = NOW() WHERE id = $1', [treeId]);
    await db.query('COMMIT');
    return { id: result.id, changeId: entry.id };
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

function helpers(db, tree, userId, steps) {
  const live = async (id) => (await db.query(
    'SELECT * FROM persons WHERE id = $1 AND home_tree_id = $2 AND deleted_at IS NULL', [id, tree.id]
  )).rows[0] || null;

  const person = async (id, missing = 'الشخص غير موجود في هذه الشجرة') => {
    const row = await live(id);
    if (!row) throw new UserError(missing, 404);
    return row;
  };

  return {
    live,
    person,

    async addPerson(data) {
      const { rows: [row] } = await db.query(
        `INSERT INTO persons (${PERSON_FIELDS.join(', ')}, home_tree_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [...PERSON_FIELDS.map((f) => data[f] ?? null), tree.id, userId]
      );
      steps.push({ did: 'add-person', id: row.id });
      return row;
    },

    async editPerson(row, changes) {
      const data = { ...changes };
      let letGo = null;
      // Trees from before families were separated can hold a parent from another tree. Let go of
      // that parent when the other one changes, or the database would refuse the edit.
      for (const [field, other] of [['father_id', 'mother_id'], ['mother_id', 'father_id']]) {
        if (data[field] === undefined || data[other] !== undefined || !row[other]) continue;
        const { rows } = await db.query('SELECT 1 FROM persons WHERE id = $1 AND home_tree_id = $2', [row[other], tree.id]);
        if (!rows.length) letGo = other;
      }
      if (letGo) await db.query(`UPDATE persons SET ${letGo} = NULL WHERE id = $1`, [row.id]);
      const before = {}, after = {};
      for (const f of PERSON_FIELDS) {
        if (data[f] !== undefined && data[f] !== row[f]) { before[f] = row[f]; after[f] = data[f]; }
      }
      const fields = Object.keys(after);
      if (!fields.length) return;
      await db.query(
        `UPDATE persons SET ${fields.map((f, i) => `${f} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1`,
        [row.id, ...fields.map((f) => after[f])]
      );
      steps.push({ did: 'edit-person', id: row.id, before, after });
    },

    async removePerson(row) {
      await db.query('UPDATE persons SET deleted_at = NOW() WHERE id = $1', [row.id]);
      steps.push({ did: 'remove-person', id: row.id });
    },

    async addSpouse(a, b, data = {}) {
      if (a.gender === b.gender) throw new UserError('لازم يكون الزواج بين رجل وامرأة');
      const husband = a.gender === 'male' ? a : b;
      const { rows } = await db.query(
        `SELECT s.person_a_id, s.person_b_id FROM spouses s
         JOIN persons w ON w.id = CASE WHEN s.person_a_id = $1 THEN s.person_b_id ELSE s.person_a_id END
         WHERE $1 IN (s.person_a_id, s.person_b_id) AND w.deleted_at IS NULL`,
        [husband.id]
      );
      const other = husband === a ? b : a;
      if (rows.some((s) => [s.person_a_id, s.person_b_id].includes(other.id))) {
        throw new UserError('هذا الزواج مسجّل من قبل');
      }
      const { rows: [row] } = await db.query(
        `INSERT INTO spouses (person_a_id, person_b_id, marriage_date, divorce_date, marriage_order, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [husband.id, other.id, data.marriage_date || null, data.divorce_date || null,
          data.marriage_order || rows.length + 1, data.status || 'married', userId]
      );
      steps.push({ did: 'add-spouse', id: row.id });
      return row;
    },

    async editSpouse(row, data) {
      const before = {}, after = {};
      for (const f of SPOUSE_FIELDS) {
        if (data[f] !== undefined && data[f] !== row[f]) { before[f] = row[f]; after[f] = data[f]; }
      }
      const fields = Object.keys(after);
      if (!fields.length) return;
      await db.query(`UPDATE spouses SET ${fields.map((f, i) => `${f} = $${i + 2}`).join(', ')} WHERE id = $1`,
        [row.id, ...fields.map((f) => after[f])]);
      steps.push({ did: 'edit-spouse', id: row.id, before, after });
    },

    async removeSpouse(row) {
      await db.query('DELETE FROM spouses WHERE id = $1', [row.id]);
      steps.push({ did: 'remove-spouse', id: row.id, row });
    },

    async setRoot(id) {
      if (tree.root_person_id === id) return;
      await db.query('UPDATE family_trees SET root_person_id = $1 WHERE id = $2', [id, tree.id]);
      steps.push({ did: 'set-root', before: tree.root_person_id, after: id });
      tree.root_person_id = id;
    },

    /** The tree starts from the top: when its first person gains a father, it starts from him. */
    async raiseRoot() {
      let top = await live(tree.root_person_id);
      const seen = new Set();
      while (top && !seen.has(top.id)) {
        seen.add(top.id);
        const father = await live(top.father_id);
        if (!father) break;
        top = father;
      }
      if (top) await this.setRoot(top.id);
    },
  };
}

/** True when `id` is `topId` or one of their descendants. */
async function isBelow(db, topId, id) {
  const { rows } = await db.query(
    `WITH RECURSIVE below AS (
       SELECT id FROM persons WHERE id = $1
       UNION SELECT p.id FROM persons p JOIN below b ON p.father_id = b.id OR p.mother_id = b.id
     ) SELECT 1 FROM below WHERE id = $2`, [topId, id]
  );
  return rows.length > 0;
}

const CHANGED_SINCE = 'تغيّرت البيانات بعدها، فما نقدر نتراجع عنها. عدّلها من صفحة الشخص.';

/** Takes one saved edit back, unless something else has been built on it since. */
async function undoChange(treeId, userId, changeId) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows: [tree] } = await db.query('SELECT root_person_id FROM family_trees WHERE id = $1 FOR UPDATE', [treeId]);
    await stillEdits(db, treeId, userId);
    const { rows: [entry] } = await db.query(
      'SELECT id, new_value, undone_at FROM audit_log WHERE id = $1 AND family_tree_id = $2 FOR UPDATE', [changeId, treeId]
    );
    if (!tree || !entry?.new_value?.steps) throw new UserError('ما لقينا هذا التعديل', 404);
    if (entry.undone_at) throw new UserError('تم التراجع عنه من قبل', 409);

    for (const step of [...entry.new_value.steps].reverse()) {
      if (step.did === 'add-person') {
        const { rows } = await db.query(
          `SELECT 1 FROM persons WHERE (father_id = $1 OR mother_id = $1) AND deleted_at IS NULL
           UNION ALL
           SELECT 1 FROM spouses s JOIN persons o ON o.id IN (s.person_a_id, s.person_b_id) AND o.id <> $1
           WHERE $1 IN (s.person_a_id, s.person_b_id) AND o.deleted_at IS NULL`, [step.id]
        );
        if (rows.length) throw new UserError(CHANGED_SINCE, 409);
        await db.query('UPDATE persons SET deleted_at = NOW() WHERE id = $1', [step.id]);
      } else if (step.did === 'remove-person') {
        await db.query('UPDATE persons SET deleted_at = NULL WHERE id = $1', [step.id]);
      } else if (step.did === 'add-spouse') {
        await db.query('DELETE FROM spouses WHERE id = $1', [step.id]);
      } else if (step.did === 'remove-spouse') {
        const r = step.row;
        const { rows } = await db.query(
          'SELECT 1 FROM spouses WHERE $1 IN (person_a_id, person_b_id) AND $2 IN (person_a_id, person_b_id)', [r.person_a_id, r.person_b_id]
        );
        if (rows.length) throw new UserError(CHANGED_SINCE, 409);
        await db.query(
          `INSERT INTO spouses (id, person_a_id, person_b_id, marriage_date, divorce_date, marriage_order, status, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [r.id, r.person_a_id, r.person_b_id, r.marriage_date, r.divorce_date, r.marriage_order, r.status, r.created_by, r.created_at]
        );
      } else if (step.did === 'set-root') {
        if (tree.root_person_id !== step.after) throw new UserError(CHANGED_SINCE, 409);
        await db.query('UPDATE family_trees SET root_person_id = $1 WHERE id = $2', [step.before, treeId]);
        tree.root_person_id = step.before;
      } else {
        const [table, allowed] = step.did === 'edit-person' ? ['persons', PERSON_FIELDS] : ['spouses', SPOUSE_FIELDS];
        const fields = allowed.filter((f) => f in step.before);
        const { rows: [now] } = await db.query(`SELECT * FROM ${table} WHERE id = $1`, [step.id]);
        if (!now || fields.some((f) => now[f] !== step.after[f])) throw new UserError(CHANGED_SINCE, 409);
        for (const parent of [step.before.father_id, step.before.mother_id]) {
          if (parent && await isBelow(db, step.id, parent)) throw new UserError(CHANGED_SINCE, 409);
        }
        await db.query(`UPDATE ${table} SET ${fields.map((f, i) => `${f} = $${i + 2}`).join(', ')} WHERE id = $1`,
          [step.id, ...fields.map((f) => step.before[f])]);
      }
    }

    await db.query('UPDATE audit_log SET undone_at = NOW() WHERE id = $1', [changeId]);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

module.exports = { changeTree, undoChange, isBelow, UserError };
