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

  const from = (person, other) => findKinship(family, other, person)?.about || 'قرابة بالزواج';
  return (person) => {
    if (!person || person.hidden) return '';
    if (person.id === rootId) return 'أول الشجرة';
    if (!nearest.has(person.id)) return 'غير مربوط بالشجرة';
    if (!line.has(person.id)) return from(person, family.get(nearest.get(person.id)));
    const father = family.father(person), grandfather = father && family.father(father);
    return from(person, grandfather || father || family.mother(person));
  };
}

// What people type before a name, and who it leads to.
const any = () => true;
const men = (p) => p.gender === 'male', women = (p) => p.gender === 'female';
const married = (who, ended = false) => (family, p) =>
  family.marriagesOf(p).filter((m) => (m.status === 'divorced') === ended).map((m) => m.spouse).filter(who);
const children = (who) => (family, p) => family.childrenOf(p).filter(who);
const grandchildren = (who) => (family, p) => family.childrenOf(p).flatMap(family.childrenOf).filter(who);
const siblings = (who) => (family, p) => family.siblingsOf(p).filter(who);
const father = (family, p) => [family.father(p)].filter(Boolean);
const mother = (family, p) => [family.mother(p)].filter(Boolean);
const of = (parents, next) => (family, p) => parents(family, p).flatMap((x) => next(family, x));
const parents = (family, p) => [...father(family, p), ...mother(family, p)];

const RELATIONS = {
  'زوجه حرم زوجات': married(women), زوج: married(men), طليقه: married(women, true), طليق: married(men, true),
  'ولد ابن': children(men), 'بنت ابنه بنات': children(women), 'عيال اولاد': children(any),
  حفيد: grandchildren(men), حفيده: grandchildren(women), احفاد: grandchildren(any),
  'اخو اخ': siblings(men), اخت: siblings(women), اخوان: siblings(any),
  'ابو بو والد': father, 'ام والده': mother, جد: of(parents, father), جده: of(parents, mother),
  عم: of(father, siblings(men)), عمه: of(father, siblings(women)), خال: of(mother, siblings(men)), خاله: of(mother, siblings(women)),
};
const LEADS_TO = new Map(Object.entries(RELATIONS).flatMap(([words, find]) => words.split(' ').map((word) => [word, find])));
// These also stand between names ("أحمد ولد حمد"), so a plain name search ignores them.
const CHILD_WORDS = new Set(['ولد', 'ابن', 'بنت', 'ابنه']);

/** Finds people by name, or by relation: "زوجة أحمد", "ولد نورة", "أم يوسف", "حفيد حمد". */
export function searchFamily(family, pool, query, limit = 20) {
  const byName = searchPeople(pool, query, family.lineOf, limit);
  const [first, ...rest] = normalize(query).split(' ');
  const relation = LEADS_TO.get(first);
  if (!relation || !rest.length) return byName;

  const allowed = new Set(pool.map((p) => p.id));
  const related = searchPeople(family.persons, rest.join(' '), family.lineOf, Infinity)
    .flatMap((p) => relation(family, p))
    .filter((p) => !p.hidden && allowed.has(p.id));
  const found = CHILD_WORDS.has(first) ? [...related, ...byName] : [...byName, ...related];
  return [...new Set(found)].slice(0, limit);
}
