/** Look-ups over one family's people and marriages. `rootId` is the person the tree starts from. */
export function buildFamily(persons, spouses, rootId) {
  const byId = new Map(persons.map((p) => [p.id, p]));
  const children = new Map();
  const marriages = new Map();
  const push = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };

  for (const p of persons) {
    if (p.father_id) push(children, p.father_id, p);
    if (p.mother_id) push(children, p.mother_id, p);
  }
  for (const s of spouses) {
    const a = byId.get(s.person_a_id), b = byId.get(s.person_b_id);
    if (!a || !b) continue;
    push(marriages, a.id, { ...s, spouse: b });
    push(marriages, b.id, { ...s, spouse: a });
  }

  const family = {
    persons,
    byId,
    rootId: byId.has(rootId) ? rootId : persons[0]?.id,
    get: (id) => byId.get(id),
    father: (p) => byId.get(p.father_id),
    mother: (p) => byId.get(p.mother_id),
    childrenOf: (p) => children.get(p.id) || [],
    marriagesOf: (p) => marriages.get(p.id) || [],

    siblingsOf(p) {
      const seen = new Set([p.id]);
      return [family.father(p), family.mother(p)].filter(Boolean)
        .flatMap((parent) => family.childrenOf(parent))
        .filter((s) => !seen.has(s.id) && seen.add(s.id));
    },

    /** Children grouped by the other parent, in the order of the marriages. */
    householdsOf(p) {
      const otherId = (c) => (p.gender === 'male' ? c.mother_id : c.father_id);
      const kids = family.childrenOf(p);
      const homes = family.marriagesOf(p).map((m) => ({
        marriage: m, partner: m.spouse, children: kids.filter((c) => otherId(c) === m.spouse.id),
      }));
      const placed = new Set(homes.flatMap((h) => h.children.map((c) => c.id)));
      const rest = new Map();
      for (const c of kids) {
        if (placed.has(c.id)) continue;
        const key = byId.has(otherId(c)) ? otherId(c) : null;
        if (!rest.has(key)) rest.set(key, []);
        rest.get(key).push(c);
      }
      for (const [id, list] of rest) homes.push({ marriage: null, partner: byId.get(id) || null, children: list });
      return homes;
    },

    /** First names from the person up through their fathers. */
    lineOf(p) {
      const line = [];
      const seen = new Set();
      for (let at = p; at && !seen.has(at.id) && !(at.hidden && at !== p); at = family.father(at)) {
        seen.add(at.id);
        line.push(at.first_name);
      }
      return line;
    },

    familyNameOf(p) {
      if (p.hidden) return '';
      const seen = new Set();
      for (let at = p; at && !seen.has(at.id); at = family.father(at)) {
        if (at.family_name) return at.family_name;
        seen.add(at.id);
      }
      return '';
    },

    /** "أحمد بن حمد العلاني"; `depth` is how many fathers to name. */
    nameOf(p, depth = 1) {
      if (!p) return '';
      if (p.hidden) return p.first_name;
      const line = family.lineOf(p).slice(0, depth + 1);
      const name = line.map((n, i) => (i === 0 ? n : `${i === 1 && p.gender === 'female' ? 'بنت' : 'بن'} ${n}`)).join(' ');
      return [name, family.familyNameOf(p)].filter(Boolean).join(' ');
    },
    nasabOf: (p) => family.nameOf(p, 50),
    shortName(p) {
      if (p.hidden) return p.first_name;
      const line = family.lineOf(p);
      return line[1] ? `${line[0]} ${p.gender === 'female' ? 'بنت' : 'بن'} ${line[1]}` : family.nameOf(p, 0);
    },

    /** Everyone with no path of parents, children or marriages to the start of the tree. */
    unlinkedFrom(rootId) {
      const seen = new Set();
      const queue = [byId.get(rootId)].filter(Boolean);
      while (queue.length) {
        const p = queue.pop();
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        queue.push(...[family.father(p), family.mother(p), ...family.childrenOf(p), ...family.marriagesOf(p).map((m) => m.spouse)].filter(Boolean));
      }
      return persons.filter((p) => !seen.has(p.id));
    },

    /** How many generations the longest line in the tree has. */
    generations() {
      const depth = new Map();
      const walk = (p) => {
        if (!p) return 0;
        if (!depth.has(p.id)) {
          depth.set(p.id, 0); // a loop in bad data ends here
          depth.set(p.id, 1 + Math.max(walk(family.father(p)), walk(family.mother(p))));
        }
        return depth.get(p.id);
      };
      return Math.max(0, ...persons.map(walk));
    },

    descendantCount(p) {
      const seen = new Set();
      const walk = (x) => family.childrenOf(x).forEach((c) => { if (!seen.has(c.id)) { seen.add(c.id); walk(c); } });
      walk(p);
      return seen.size;
    },
  };
  return family;
}
