import { hierarchy, tree } from 'd3';

export const BOX = { width: 136, height: 72 };
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * The family drawn from one person down, eldest on the right.
 * Wives are written inside the husband's box, so no line can pass over a name.
 * Daughters' children are left out unless `withDaughters`, or when the tree starts from a woman.
 */
export function layoutTree(family, rootId, { collapsed = new Set(), withDaughters = false } = {}) {
  const root = family.get(rootId);
  if (!root) return null;

  const below = new Set([root.id]);
  const collect = (p) => family.childrenOf(p).forEach((c) => { if (!below.has(c.id)) { below.add(c.id); collect(c); } });
  collect(root);

  const childrenOf = (p) => {
    const kids = family.childrenOf(p);
    if (p.gender === 'male' || p === root) return kids;
    // When cousins marry, the children are drawn once, under their father.
    return withDaughters ? kids.filter((c) => !below.has(c.father_id)) : [];
  };

  const drawn = new Set();
  const build = (person) => {
    drawn.add(person.id);
    const all = childrenOf(person).filter((c) => !drawn.has(c.id));
    const homes = new Map(family.householdsOf(person).map((h, i) => [h.partner?.id, i]));
    const home = (c) => homes.get(person.gender === 'male' ? c.mother_id : c.father_id) ?? homes.size;
    const sorted = all.map((c, i) => ({ c, i })).sort((a, b) => home(a.c) - home(b.c) || a.i - b.i).map(({ c }) => c);
    const manyWives = person.gender === 'male' && new Set(sorted.map((c) => c.mother_id)).size > 1;

    const spouses = family.marriagesOf(person).map((m) => m.spouse.first_name);
    const word = person.gender === 'male' ? (spouses.length > 1 ? 'زوجاته' : 'زوجته') : 'زوجها';
    return {
      person,
      spouseLine: spouses.length ? cut(`${word}: ${spouses.join('، ')}`, 24) : '',
      hiddenKids: collapsed.has(person.id) ? all.length : 0,
      hasKids: all.length > 0,
      children: collapsed.has(person.id) ? [] : sorted.map((c) => {
        const node = build(c);
        const mother = manyWives && family.mother(c);
        if (mother && !mother.hidden) node.motherLine = cut(`من ${mother.first_name}`, 24);
        return node;
      }),
    };
  };

  const laid = tree().nodeSize([BOX.width + 16, BOX.height + 52]).separation((a, b) => (a.parent === b.parent ? 1 : 1.15))(hierarchy(build(root)));
  const nodes = laid.descendants().map((n) => ({ ...n.data, x: -n.x, y: n.y }));
  const at = new Map(nodes.map((n) => [n.person.id, n]));
  const links = laid.links().map((l) => ({ from: at.get(l.source.data.person.id), to: at.get(l.target.data.person.id) }));
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
  const bounds = {
    left: Math.min(...xs) - BOX.width / 2, right: Math.max(...xs) + BOX.width / 2,
    top: Math.min(...ys), bottom: Math.max(...ys) + BOX.height,
  };
  return { nodes, links, at, bounds };
}

/** Where to open: everything if it stays readable, otherwise close up on one person. */
export function openingView({ at, bounds }, focusId, rootId, width, height) {
  const pad = 24;
  const whole = Math.min(width / (bounds.right - bounds.left + pad * 2), height / (bounds.bottom - bounds.top + pad * 2));
  if (whole >= 0.65) {
    const k = Math.min(whole, 1);
    return { k, x: width / 2 - k * (bounds.left + bounds.right) / 2, y: pad };
  }
  const k = 0.85;
  const focus = at.get(focusId) || at.get(rootId);
  return { k, x: width / 2 - k * focus.x, y: height * 0.38 - k * (focus.y + BOX.height / 2) };
}
