import { normalize, searchPeople } from './arabic.js';
import { findKinship } from './kinship.js';

/** The people the full tree is drawn from: the first ancestor, and everyone who comes down through the men. */
function mainLine(family, rootId) {
  const line = new Set();
  const walk = (p) => {
    if (!p || line.has(p.id)) return;
    line.add(p.id);
    if (p.gender === 'male' || p.id === rootId) family.childrenOf(p).forEach(walk);
  };
  walk(family.get(rootId));
  return line;
}

/**
 * Returns a function that says in a few words how anyone connects to the family:
 * "حفيد حمد بن ناصر", "زوجة أحمد بن حمد", "ولد نورة بنت أحمد", "أبو زوجة أحمد بن حمد".
 */
export function connections(family, rootId) {
  const line = mainLine(family, rootId);
  // For everyone else, the nearest person who is in the line.
  const nearest = new Map([...line].map((id) => [id, id]));
  let level = [...line].map(family.get);
  while (level.length) {
    const next = [];
    for (const p of level) {
      const around = [...family.marriagesOf(p).map((m) => m.spouse), ...family.childrenOf(p), family.father(p), family.mother(p)];
      for (const q of around) {
        if (q && !nearest.has(q.id)) { nearest.set(q.id, nearest.get(p.id)); next.push(q); }
      }
    }
    level = next;
  }

  const from = (person, other) => findKinship(family, other, person)?.about || '';
  return (person) => {
    if (!person || person.hidden) return '';
    if (person.id === rootId) return 'أول الشجرة';
    if (!line.has(person.id)) return from(person, family.get(nearest.get(person.id)));
    const father = family.father(person), grandfather = father && family.father(father);
    return from(person, grandfather || father || family.mother(person));
  };
}

// What people type before a name, and who it leads to.
const spousesOf = (gender) => (family, p) => family.marriagesOf(p).map((m) => m.spouse).filter((s) => s.gender === gender);
const childrenOf = (gender) => (family, p) => family.childrenOf(p).filter((c) => c.gender === gender);
const grandchildrenOf = (gender) => (family, p) => family.childrenOf(p).flatMap((c) => family.childrenOf(c)).filter((c) => c.gender === gender);
const siblingsOf = (gender) => (family, p) => family.siblingsOf(p).filter((s) => s.gender === gender);
const RELATIONS = {
  زوجه: spousesOf('female'), حرم: spousesOf('female'), زوج: spousesOf('male'),
  ولد: childrenOf('male'), ابن: childrenOf('male'), بنت: childrenOf('female'),
  حفيد: grandchildrenOf('male'), حفيده: grandchildrenOf('female'),
  اخو: siblingsOf('male'), اخت: siblingsOf('female'),
  ابو: (family, p) => [family.father(p)], ام: (family, p) => [family.mother(p)],
};
// These also stand between names ("أحمد ولد حمد"), so a plain name search ignores them.
const CHILD_WORDS = new Set(['ولد', 'ابن', 'بنت']);

/** Finds people by name, or by relation: "زوجة أحمد", "ولد نورة", "أم يوسف", "حفيد حمد". */
export function searchFamily(family, pool, query, limit = 20) {
  const byName = searchPeople(pool, query, family.lineOf, limit);
  const [first, ...rest] = normalize(query).split(' ');
  const relation = Object.hasOwn(RELATIONS, first) && RELATIONS[first];
  if (!relation || !rest.length) return byName;

  const allowed = new Set(pool.map((p) => p.id));
  const related = searchPeople(family.persons, rest.join(' '), family.lineOf, limit)
    .flatMap((p) => relation(family, p))
    .filter((p) => p && !p.hidden && allowed.has(p.id));
  const found = CHILD_WORDS.has(first) ? [...related, ...byName] : [...byName, ...related];
  return [...new Set(found)].slice(0, limit);
}
