const pool = require('../db/pool');
const { birthYear } = require('./privacy');

/** Everyone in one family's tree, eldest first. Nobody from another tree is ever included. */
async function getTreeData(treeId, db = pool) {
  const { rows: persons } = await db.query(
    `SELECT id, first_name, family_name, gender, father_id, mother_id, birth_date, death_date, status, bio
     FROM persons
     WHERE home_tree_id = $1 AND deleted_at IS NULL
     ORDER BY created_at, id`,
    [treeId]
  );
  // People with a known birth year come first, eldest to youngest; the rest keep the order they were added in.
  const order = new Map(persons.map((p, i) => [p.id, i]));
  const year = new Map(persons.map((p) => [p.id, birthYear(p) || Infinity]));
  persons.sort((a, b) => {
    const ya = year.get(a.id), yb = year.get(b.id);
    return ya === yb ? order.get(a.id) - order.get(b.id) : ya - yb;
  });

  const { rows: spouses } = await db.query(
    `SELECT s.id, s.person_a_id, s.person_b_id, s.marriage_date, s.divorce_date, s.marriage_order, s.status
     FROM spouses s
     JOIN persons a ON a.id = s.person_a_id AND a.home_tree_id = $1 AND a.deleted_at IS NULL
     JOIN persons b ON b.id = s.person_b_id AND b.home_tree_id = $1 AND b.deleted_at IS NULL
     ORDER BY s.marriage_order, s.created_at`,
    [treeId]
  );
  return { persons, spouses };
}

module.exports = { getTreeData };
