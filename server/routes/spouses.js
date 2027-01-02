const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireTreeEditor, isUuid } = require('../middleware/treeAccess');
const { changeTree, UserError } = require('../utils/changes');

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTreeEditor);

const STATUSES = ['married', 'divorced', 'widowed'];

async function findMarriage(edit, id) {
  const { rows: [row] } = isUuid(id)
    ? await edit.db.query(
      `SELECT s.* FROM spouses s JOIN persons p ON p.id = s.person_a_id WHERE s.id = $1 AND p.home_tree_id = $2`,
      [id, edit.tree.id])
    : { rows: [] };
  if (!row) throw new UserError('الزواج غير موجود', 404);
  return row;
}

// Marry two people who are both already in this tree
router.post('/', async (req, res, next) => {
  try {
    const { person_a_id, person_b_id, status } = req.body;
    if (!isUuid(person_a_id) || !isUuid(person_b_id)) throw new UserError('اختر شخصين من الشجرة');
    if (status && !STATUSES.includes(status)) throw new UserError('اختيار غير صحيح');
    res.status(201).json(await changeTree(req.params.treeId, req.user.id, 'add', async (edit) => {
      const row = await edit.addSpouse(await edit.person(person_a_id), await edit.person(person_b_id), { status });
      return { type: 'spouse', id: row.id };
    }));
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    if (!STATUSES.includes(req.body.status)) throw new UserError('اختيار غير صحيح');
    res.json(await changeTree(req.params.treeId, req.user.id, 'edit', async (edit) => {
      const row = await findMarriage(edit, req.params.id);
      await edit.editSpouse(row, { status: req.body.status });
      return { type: 'spouse', id: row.id };
    }));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    res.json(await changeTree(req.params.treeId, req.user.id, 'delete', async (edit) => {
      const row = await findMarriage(edit, req.params.id);
      await edit.removeSpouse(row);
      return { type: 'spouse', id: row.id };
    }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
