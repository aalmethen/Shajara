/**
 * "How are we related?" in the words a Kuwaiti family uses.
 *
 * Every phrase is said to someone: "ولد عمك". With `owner` it is said about
 * them instead, for sending on: "ولد عم يوسف".
 */
const WORDS = {
  father: ['أبوك', 'أبو'], mother: ['أمك', 'أم'],
  grandfather: ['جدك', 'جد'], grandmother: ['جدتك', 'جدة'],
  brother: ['أخوك', 'أخو'], sister: ['أختك', 'أخت'],
  'paternal-uncle': ['عمك', 'عم'], 'paternal-aunt': ['عمتك', 'عمة'],
  'maternal-uncle': ['خالك', 'خال'], 'maternal-aunt': ['خالتك', 'خالة'],
  son: ['ولدك', 'ولد'], daughter: ['بنتك', 'بنت'],
  grandson: ['حفيدك', 'حفيد'], granddaughter: ['حفيدتك', 'حفيدة'],
  wife: ['زوجتك', 'زوجة'], husband: ['زوجك', 'زوج'],
  'ex-wife': ['طليقتك', 'طليقة'], 'ex-husband': ['طليقك', 'طليق'],
  ancestors: ['أجدادك', 'أجداد'], descendants: ['أحفادك', 'أحفاد'],
};
const say = (word, owner) => (owner ? `${WORDS[word][1]} ${owner}` : WORDS[word][0]);
const pick = (person, male, female) => (person.gender === 'male' ? male : female);

/** The shortest way up to each ancestor, fathers first. */
function ancestorsOf(family, person) {
  const paths = new Map([[person.id, [person]]]);
  let level = [person];
  while (level.length) {
    const next = [];
    for (const p of level) {
      for (const parent of [family.father(p), family.mother(p)]) {
        if (parent && !paths.has(parent.id)) {
          paths.set(parent.id, [...paths.get(p.id), parent]);
          next.push(parent);
        }
      }
    }
    level = next;
  }
  return paths;
}

/** up: me … common ancestor. down: common ancestor … other. */
function bloodPath(family, me, other) {
  const mine = ancestorsOf(family, me), theirs = ancestorsOf(family, other);
  let best = null;
  for (const [id, up] of mine) {
    if (!theirs.has(id)) continue;
    const down = [...theirs.get(id)].reverse();
    const length = up.length + down.length;
    const mothers = [...up.slice(1), ...down.slice(0, -1)].filter((p) => p.gender === 'female').length;
    if (!best || length < best.length || (length === best.length && mothers < best.mothers)) {
      best = { up, down, length, mothers };
    }
  }
  return best;
}

function ancestorPhrase(up, steps, owner) {
  if (steps === 1) return say(pick(up[1], 'father', 'mother'), owner);
  const grand = pick(up[steps], 'grandfather', 'grandmother');
  return say(grand, steps === 2 ? owner : ancestorPhrase(up, steps - 2, owner));
}

// "ولد" + "عمك" -> "ولد عمك"; further down, "من ذرية عمك"
function below(base, people) {
  if (people.length > 2) return `من ذرية ${base}`;
  return people.reduce((phrase, p) => `${pick(p, 'ولد', 'بنت')} ${phrase}`, base);
}

function bloodPhrase({ up, down }, owner) {
  const u = up.length - 1, d = down.length - 1;
  const other = down.at(-1);
  if (d === 0) return u > 5 ? `من ${say('ancestors', owner)}` : ancestorPhrase(up, u, owner);
  if (u === 0) {
    if (d === 1) return say(pick(other, 'son', 'daughter'), owner);
    const grand = say(pick(down[2], 'grandson', 'granddaughter'), owner);
    return d <= 4 ? below(grand, down.slice(3)) : `من ${say('descendants', owner)}`;
  }
  if (u === 1) return below(say(pick(down[1], 'brother', 'sister'), owner), down.slice(2));

  const side = pick(up[u - 1], 'paternal', 'maternal');
  const nephew = u === 2 ? owner : u > 6 ? null : ancestorPhrase(up, u - 2, owner);
  if (u > 6) return owner ? `من قرايب ${owner}` : 'من قرايبك';
  return below(say(`${side}-${pick(down[1], 'uncle', 'aunt')}`, nephew), down.slice(2));
}

/** What two siblings share: both parents, or one of them. */
function sharedParents(a, b) {
  const father = a.father_id && a.father_id === b.father_id;
  const mother = a.mother_id && a.mother_id === b.mother_id;
  if (father && mother) return 'من نفس الأب والأم';
  // "From the father only" is only certain when both mothers are recorded.
  if (father) return a.mother_id && b.mother_id ? 'من الأب' : '';
  return a.father_id && b.father_id ? 'من الأم' : '';
}

function explain({ up, down }) {
  const u = up.length - 1, d = down.length - 1;
  if (u === 0 || d === 0) return '';
  const mine = up[u - 1], theirs = down[1];
  const shared = sharedParents(mine, theirs);
  if (u === 1 && d === 1) return shared;
  const pair = mine.gender === 'female' && theirs.gender === 'female' ? 'خوات' : mine.gender === theirs.gender ? 'إخوان' : 'أخو وأخت';
  if (u === 2 && d === 2) {
    const other = down.at(-1);
    const their = pick(theirs, other.gender === 'male' ? 'أبوه' : 'أبوها', other.gender === 'male' ? 'أمه' : 'أمها');
    return `${pick(mine, 'أبوك', 'أمك')} ${mine.first_name} و${their} ${theirs.first_name} ${pair} ${shared}`.trim();
  }
  if (u === 1) return `عن طريق ${pick(theirs, 'أخوك', 'أختك')} ${theirs.first_name}`;
  return `تلتقون عند ${ancestorPhrase(up, u, null)} ${up[u].first_name}`;
}

const spouseWord = (marriage, spouse) =>
  (marriage.status === 'divorced' ? pick(spouse, 'ex-husband', 'ex-wife') : pick(spouse, 'husband', 'wife'));

/**
 * @returns {null | { phrase, about, detail, path?, steps? }}
 *   phrase: "ولد عمك"; about: "ولد عم يوسف بن أحمد"; path: a shared ancestor and both
 *   lines down; steps: the people in between when it is through marriage.
 */
export function findKinship(family, me, other) {
  if (!me || !other || me.id === other.id) return null;
  const meName = family.shortName(me);
  const blood = bloodPath(family, me, other);
  const bloodSteps = blood ? blood.length - 2 : Infinity;

  const marriage = family.marriagesOf(me).find((m) => m.spouse.id === other.id);
  if (marriage) {
    const word = spouseWord(marriage, other);
    return {
      phrase: say(word, null),
      about: say(word, meName),
      detail: blood ? `و${pick(other, 'هو', 'هي')} بعد ${bloodPhrase(blood, null)}` : '',
      ...(blood ? { path: blood } : { steps: [me, other] }),
    };
  }

  // Through one marriage: a relative's spouse, or a spouse's relative.
  let inLaw = null;
  const offer = (steps, make) => { if (!inLaw || steps < inLaw.steps) inLaw = { steps, make }; };
  for (const m of family.marriagesOf(other)) {
    const path = bloodPath(family, me, m.spouse);
    if (path) {
      offer(path.length - 1, (owner) => say(spouseWord(m, other), bloodPhrase(path, owner)));
      if (inLaw.steps === path.length - 1 && !inLaw.people) inLaw.people = [me, m.spouse, other];
    }
  }
  for (const m of family.marriagesOf(me)) {
    const path = bloodPath(family, m.spouse, other);
    if (path && (!inLaw || path.length - 1 < inLaw.steps)) {
      offer(path.length - 1, (owner) => bloodPhrase(path, say(spouseWord(m, m.spouse), owner)));
      inLaw.people = [me, m.spouse, other];
    }
  }

  if (blood && (!inLaw || bloodSteps <= inLaw.steps + 1)) {
    return { phrase: bloodPhrase(blood, null), about: bloodPhrase(blood, meName), detail: explain(blood), path: blood };
  }
  if (inLaw) {
    return { phrase: inLaw.make(null), about: inLaw.make(meName), detail: 'قرابة بالزواج', steps: inLaw.people };
  }

  // A relative's in-laws: "أخو زوجة أخوك"
  let far = null;
  for (const [, relative] of nearRelatives(family, me)) {
    for (const m of family.marriagesOf(relative.person)) {
      const path = bloodPath(family, m.spouse, other);
      if (!path || path.length > 5) continue;
      const steps = relative.path.length + path.length;
      if (!far || steps < far.steps) {
        const make = (owner) => bloodPhrase(path, say(spouseWord(m, m.spouse), bloodPhrase(relative.path, owner)));
        far = { steps, make, people: [me, relative.person, m.spouse, other] };
      }
    }
  }
  return far && { phrase: far.make(null), about: far.make(meName), detail: 'قرابة بالزواج', steps: far.people };
}

// Parents, siblings, children, uncles, aunts and cousins
function nearRelatives(family, me) {
  const found = new Map();
  for (const person of family.persons) {
    if (person.id === me.id || !family.marriagesOf(person).length) continue;
    const path = bloodPath(family, me, person);
    if (path && path.length <= 6) found.set(person.id, { person, path });
  }
  return found;
}
