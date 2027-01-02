const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireTreeEditor, isUuid } = require('../middleware/treeAccess');
const { changeTree, undoChange, isBelow, UserError } = require('../utils/changes');
const { toLatinDigits } = require('../utils/digits');

const router = express.Router({ mergeParams: true });
router.use(requireAuth, requireTreeEditor);

const text = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null;

/** Cleans what the form sent. Fields that weren't sent stay undefined. */
function readPerson(body) {
  const data = {};
  if (body.first_name !== undefined) {
    data.first_name = text(body.first_name, 60);
    if (!data.first_name) throw new UserError('اكتب الاسم');
  }
  if (body.family_name !== undefined) data.family_name = text(body.family_name, 60);
  if (body.gender !== undefined) {
    if (!['male', 'female'].includes(body.gender)) throw new UserError('اختر ذكر أو أنثى');
    data.gender = body.gender;
  }
  if (body.status !== undefined) data.status = body.status === 'deceased' ? 'deceased' : 'alive';
  for (const field of ['birth_date', 'death_date']) {
    if (body[field] === undefined) continue;
    data[field] = text(toLatinDigits(body[field]), 20);
    if (data[field] && !/^\d{4}(-\d{2}){0,2}$/.test(data[field])) throw new UserError('اكتب السنة بأربع أرقام، مثل 1958');
  }
  if (data.status === 'alive') data.death_date = null;
  if (body.bio !== undefined) data.bio = String(body.bio ?? '').trim().slice(0, 2000) || null;
  return data;
}

const needId = (id) => { if (!isUuid(id)) throw new UserError('الشخص غير موجود في هذه الشجرة', 404); return id; };

/** Checks a chosen father or mother: in this tree, right gender, and not below the person. */
async function readParent(edit, id, gender, childId) {
  if (id === null || id === '') return null;
  const parent = await edit.person(needId(id));
  if (parent.gender !== gender) throw new UserError(gender === 'male' ? 'الأب لازم يكون رجل' : 'الأم لازم تكون امرأة');
  if (childId && await isBelow(edit.db, childId, parent.id)) throw new UserError('ما يصير الشخص يكون من أحفاد نفسه');
  return parent.id;
}

/**
 * Add someone. `relation` says how they belong to a person already in the tree:
 *   { type: 'child' | 'spouse' | 'father' | 'mother', of: personId, other_parent_id? }
 * Without it, this is the tree's first person.
 */
router.post('/', async (req, res, next) => {
  try {
    const { treeId } = req.params;
    const relation = req.body.relation || null;
    const data = readPerson({ first_name: '', gender: 'male', status: 'alive', ...req.body });

    const result = await changeTree(treeId, req.user.id, 'add', async (edit) => {
      if (!relation) {
        if (edit.tree.root_person_id) throw new UserError('اختر شخص من الشجرة وأضف له');
        const first = await edit.addPerson(data);
        await edit.setRoot(first.id);
        return { type: 'person', id: first.id };
      }

      const of = await edit.person(needId(relation.of));

      if (relation.type === 'child') {
        const mine = of.gender === 'male' ? 'father_id' : 'mother_id';
        const theirs = of.gender === 'male' ? 'mother_id' : 'father_id';
        data[mine] = of.id;
        data[theirs] = await readParent(edit, relation.other_parent_id || null, of.gender === 'male' ? 'female' : 'male');
        if (data.family_name === undefined) {
          const father = data.father_id && await edit.person(data.father_id);
          data.family_name = father ? father.family_name : null;
        }
        return { type: 'person', id: (await edit.addPerson(data)).id };
      }

      if (relation.type === 'spouse') {
        data.gender = of.gender === 'male' ? 'female' : 'male';
        const spouse = await edit.addPerson(data);
        await edit.addSpouse(of, spouse);
        return { type: 'person', id: spouse.id };
      }

      if (relation.type === 'father' || relation.type === 'mother') {
        const field = `${relation.type}_id`;
        if (await edit.live(of[field])) throw new UserError(relation.type === 'father' ? 'الأب مسجّل من قبل' : 'الأم مسجّلة من قبل');
        data.gender = relation.type === 'father' ? 'male' : 'female';
        if (relation.type === 'father' && data.family_name === undefined) data.family_name = of.family_name;
        const parent = await edit.addPerson(data);
        await edit.editPerson(of, { [field]: parent.id });
        const other = await edit.live(relation.type === 'father' ? of.mother_id : of.father_id);
        if (other) await edit.addSpouse(parent, other);
        await edit.raiseRoot();
        return { type: 'person', id: parent.id };
      }

      throw new UserError('نوع القرابة غير معروف');
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const data = readPerson(req.body);
    const result = await changeTree(req.params.treeId, req.user.id, 'edit', async (edit) => {
      const person = await edit.person(needId(req.params.id));
      if (data.gender && data.gender !== person.gender) {
        const { rows } = await edit.db.query(
          `SELECT 1 FROM persons WHERE father_id = $1 OR mother_id = $1
           UNION ALL SELECT 1 FROM spouses WHERE $1 IN (person_a_id, person_b_id)`, [person.id]
        );
        if (rows.length) throw new UserError('ما يتغيّر الجنس وهو مسجّل له زواج أو عيال');
      }
      if (req.body.father_id !== undefined) data.father_id = await readParent(edit, req.body.father_id, 'male', person.id);
      if (req.body.mother_id !== undefined) data.mother_id = await readParent(edit, req.body.mother_id, 'female', person.id);
      await edit.editPerson(person, data);
      await edit.raiseRoot();
      return { type: 'person', id: person.id };
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    res.json(await changeTree(req.params.treeId, req.user.id, 'delete', async (edit) => {
      const person = await edit.person(needId(req.params.id));
      await edit.removePerson(person);
      if (edit.tree.root_person_id === person.id) {
        // The tree now starts from their eldest child, or from whoever is left.
        const { rows: [heir] } = await edit.db.query(
          `SELECT id FROM persons WHERE home_tree_id = $1 AND deleted_at IS NULL
           ORDER BY (father_id = $2 OR mother_id = $2) DESC NULLS LAST, created_at LIMIT 1`, [edit.tree.id, person.id]
        );
        await edit.setRoot(heir?.id || null);
      }
      return { type: 'person', id: person.id };
    }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.undo = [requireAuth, requireTreeEditor, async (req, res, next) => {
  try {
    if (!isUuid(req.params.changeId)) throw new UserError('ما لقينا هذا التعديل', 404);
    await undoChange(req.params.treeId, req.user.id, req.params.changeId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}];
