const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireTreeAdmin } = require('../middleware/treeAccess');
const { changeTree, UserError } = require('../utils/changes');
const { getTreeData } = require('../utils/treeData');
const { birthYear } = require('../utils/privacy');
const { toLatinDigits } = require('../utils/digits');

const router = express.Router({ mergeParams: true });

const MAX_PEOPLE = 5000;
const text = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null;
const date = (value) => text(toLatinDigits(value), 20)?.match(/^\d{4}(-\d{2}){0,2}/)?.[0] || null;
const key = (name) => String(name ?? '').replace(/[\u064B-\u065F\u0640\s]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

/**
 * Links that can't be right: a parent no older than the child, or a loop.
 * Grandsons carry their great-grandfather's name, so a founder whose own father isn't in the file
 * can match his descendant. In a loop, the link that points down the file is the wrong one. When
 * that doesn't settle it, every link in the loop that came from a name is left out.
 */
function wrongLinks(links, added) {
  const wrong = [];
  const kept = new Set(links);
  const drop = (link, sure) => { kept.delete(link); wrong.push({ link, sure }); };

  for (const link of links) {
    const child = birthYear(link.child, { latest: true }), parent = birthYear(link.parent);
    if (link.parent.id === link.child.id || (link.byName && child && parent && parent >= child)) drop(link, true);
  }

  const lineOf = new Map(added.map(({ row }, i) => [row.id, i]));
  for (;;) {
    const up = new Map();
    for (const link of kept) up.set(link.child.id, [...(up.get(link.child.id) || []), link]);
    const loop = findLoop(up);
    if (!loop) return wrong;
    const guesses = loop.filter((l) => l.byName);
    const down = guesses.filter((l) => lineOf.get(l.parent.id) > lineOf.get(l.child.id));
    if (down.length === 1) drop(down[0], true);
    else for (const link of guesses.length ? guesses : loop) drop(link, false);
  }
}

/** Follows parents upwards until someone comes up twice. Returns the links in that loop. */
function findLoop(up) {
  const finished = new Set();
  for (const start of up.keys()) {
    const path = [];
    const onPath = new Set();
    const walk = (id) => {
      if (finished.has(id)) return null;
      onPath.add(id);
      for (const link of up.get(id) || []) {
        path.push(link);
        if (onPath.has(link.parent.id)) return path.slice(path.findIndex((l) => l.child.id === link.parent.id));
        const loop = walk(link.parent.id);
        if (loop) return loop;
        path.pop();
      }
      onPath.delete(id);
      finished.add(id);
      return null;
    };
    const loop = walk(start);
    if (loop) return loop;
  }
  return null;
}

/**
 * Add many people at once, as one change that can be undone.
 * Parents and spouses are found by the ids inside the file (a backup of a tree), or by name
 * (a spreadsheet). A name that fits two people is never guessed: it is left out and reported.
 */
router.post('/', requireAuth, requireTreeAdmin, async (req, res, next) => {
  try {
    const { persons, spouses = [] } = req.body;
    if (!Array.isArray(persons) || !persons.length || !Array.isArray(spouses)) throw new UserError('الملف ما فيه أشخاص');
    if (persons.length > MAX_PEOPLE) throw new UserError('الملف كبير. قسّمه على أكثر من ملف');

    const warnings = [];
    let count = 0;
    const result = await changeTree(req.params.treeId, req.user.id, 'add', async (edit) => {
      const { persons: existing } = await getTreeData(edit.tree.id, edit.db);
      const here = new Set(existing.map((p) => p.id));
      if (persons.some((p) => here.has(p?.id))) throw new UserError('هذا الملف نسخة من نفس الشجرة، وأشخاصها موجودين. افتح شجرة جديدة وأضفه فيها');
      const byFileId = new Map();
      const byName = new Map();
      const index = (row) => {
        for (const name of new Set([key(row.first_name), key(`${row.first_name}${row.family_name || ''}`)])) {
          if (!byName.has(name)) byName.set(name, []);
          byName.get(name).push(row);
        }
      };
      existing.forEach(index);

      const added = [];
      for (const p of persons) {
        const first_name = text(p?.first_name, 60);
        const gender = { male: 'male', ذكر: 'male', female: 'female', أنثى: 'female' }[p?.gender];
        if (!first_name || !gender) { warnings.push(`${first_name || 'سطر بدون اسم'}: ناقص الاسم أو الجنس، فما انضاف`); continue; }
        const deceased = /^(deceased|متوف)/.test(String(p.status ?? '').trim()) || !!date(p.death_date);
        const row = await edit.addPerson({
          first_name, gender, family_name: text(p.family_name, 60), status: deceased ? 'deceased' : 'alive',
          birth_date: date(p.birth_date), death_date: date(p.death_date), bio: String(p.bio ?? '').trim().slice(0, 2000) || null,
        });
        if (p.id) byFileId.set(p.id, row);
        index(row);
        added.push({ from: p, row });
      }
      if (!added.length) throw new UserError('ما فيه ولا شخص ينضاف من الملف');
      count = added.length;

      const find = (id, name, gender, who) => {
        if (id && byFileId.has(id)) return { row: byFileId.get(id) };
        if (!text(name, 200)) {
          if (id) warnings.push(`${who || 'زواج'}: مربوط بشخص مو موجود في الملف`);
          return null;
        }
        const matches = (byName.get(key(name)) || []).filter((m) => !gender || m.gender === gender);
        if (matches.length === 1) return { row: matches[0], byName: true };
        warnings.push(matches.length
          ? `${who || 'زواج'}: فيه أكثر من ${name}، فما ربطناه. اربطه من صفحته`
          : `${who || 'زواج'}: ما لقينا ${name}`);
        return null;
      };

      const links = [];
      added.forEach(({ from, row }, line) => {
        for (const [field, gender] of [['father', 'male'], ['mother', 'female']]) {
          const found = find(from[`${field}_id`], from[`${field}_name`], gender, row.first_name);
          if (found) links.push({ field: `${field}_id`, child: row, parent: found.row, byName: found.byName, line });
        }
      });
      for (const { link, sure } of wrongLinks(links, added)) {
        links.splice(links.indexOf(link), 1);
        warnings.push(`${link.child.first_name}: ${sure ? 'ما ربطناه' : 'ما قدرنا نتأكد من ربطه'} مع ${link.parent.first_name}. راجعه من صفحته`);
      }
      for (const { row } of added) {
        const mine = links.filter((l) => l.child === row);
        if (mine.length) await edit.editPerson(row, Object.fromEntries(mine.map((l) => [l.field, l.parent.id])));
      }

      const married = new Set();
      for (const s of spouses) {
        const a = find(s?.person_a_id, s?.person_a_name)?.row;
        const b = find(s?.person_b_id, s?.person_b_name)?.row;
        const pair = a && b && [a.id, b.id].sort().join();
        if (!pair || a.gender === b.gender || married.has(pair)) { warnings.push('زواج ما انضاف لأنه مكرر أو أحد الزوجين غير واضح'); continue; }
        married.add(pair);
        await edit.addSpouse(a, b, {
          status: ['married', 'divorced', 'widowed'].includes(s.status) ? s.status : 'married',
          marriage_order: Number.isInteger(s.marriage_order) ? s.marriage_order : undefined,
          marriage_date: date(s.marriage_date), divorce_date: date(s.divorce_date),
        });
      }

      if (!edit.tree.root_person_id) {
        const oldRoot = byFileId.get(req.body.root_person_id);
        const top = oldRoot || added.find(({ row }) => row.gender === 'male' && !links.some((l) => l.child === row))?.row || added[0].row;
        await edit.setRoot(top.id);
      }
      await edit.raiseRoot();
      return { type: 'person', id: added[0].row.id };
    });
    res.json({ persons: count, warnings, changeId: result.changeId });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
