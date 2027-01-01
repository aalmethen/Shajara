import { toArabicDigits } from './arabic.js';

/** A3 on its side, in points the drawing uses; the picture is saved at twice this. */
export const PAGE = { width: 2300, height: 1626 };
const COLORS = { ink: '#12292c', main: '#0d5459', dark: '#094247', lamp: '#f4a261', line: '#0d5459', edge: '#748c8e', page: '#f8f5ee', peach: '#fde5cf', white: '#ffffff' };

/** The door, on a 100 by 100 box. Each piece is [path, fill]. */
const DOOR = [
  ['M5 97V33C5 12 28 4 50 4S95 12 95 33V97Z', COLORS.page],
  ['M48.3 4H51.7V97H48.3ZM5 34.5H95V37.5H5ZM50 64.5H95V67.5H50Z', COLORS.main],
  ['M14 97V70C14 60 20 57 27.5 57S41 60 41 70V97Z', COLORS.lamp],
];
const STUDS = [[16, 46], [27.5, 46], [39, 46], [61, 46], [72.5, 46], [84, 46], [61, 76], [72.5, 76], [84, 76]];
const HEAD = { height: 224, band: 42 };

const ROW = 30; // one name
const BOX_W = 96;
const GAP = 12;
const PAD = 3;
const INDENT = 22;
const LOOSE = (text, size) => text.length * size * 0.55;

/**
 * The family from one person down, packed to fit a page. Brothers and sisters with no children
 * of their own share a box, at most `stack` names high. From generation `listFrom` on, each branch
 * is written as a list, one under another, which is what lets a big family fit.
 * Everyone stays in the family's order. Like the full tree: wives aren't drawn, nor daughters' children.
 */
export function packTree(family, rootId, { stack = 6, listFrom = Infinity } = {}) {
  const root = family.get(rootId);
  if (!root) return null;
  const drawn = new Set([root.id]);

  const childrenOf = (person) => {
    if (person.gender !== 'male' && person !== root) return [];
    const homes = new Map(family.householdsOf(person).map((h, i) => [h.partner?.id, i]));
    const home = (c) => homes.get(person.gender === 'male' ? c.mother_id : c.father_id) ?? homes.size;
    return family.childrenOf(person)
      .filter((c) => !drawn.has(c.id) && drawn.add(c.id))
      .map((c, i) => ({ c, i }))
      .sort((a, b) => home(a.c) - home(b.c) || a.i - b.i)
      .map(({ c }) => c);
  };

  // A block knows how far it reaches on each row, so its neighbours can tuck in beside it.
  const leafBox = (people) => ({
    boxes: [{ people, x: 0, row: 0 }],
    links: [],
    elbows: [],
    reach: people.map(() => [-BOX_W / 2, BOX_W / 2]),
  });

  const list = (person) => {
    const self = leafBox([person]);
    let row = 1;
    for (const child of childrenOf(person)) {
      const block = list(child);
      const at = row;
      self.boxes.push(...block.boxes.map((b) => ({ ...b, x: b.x + INDENT, row: b.row + at })));
      self.elbows.push({ x: (INDENT - BOX_W) / 2, from: 0, to: at }, ...block.elbows.map((e) => ({ x: e.x + INDENT, from: e.from + at, to: e.to + at })));
      self.reach.push(...block.reach.map(([, right]) => [-BOX_W / 2, right + INDENT]));
      row += block.reach.length;
    }
    return self;
  };

  const build = (person, depth) => {
    if (depth >= listFrom) return list(person);
    const parts = [];
    let run = [];
    const endRun = () => {
      // Spread evenly: 7 names with room for 6 become 4 and 3.
      const boxes = Math.ceil(run.length / stack);
      for (let i = 0, from = 0; i < boxes; i++) {
        const size = Math.ceil((run.length - from) / (boxes - i));
        parts.push(leafBox(run.slice(from, from + size)));
        from += size;
      }
      run = [];
    };
    for (const child of childrenOf(person)) {
      const block = build(child, depth + 1);
      if (block.boxes.length === 1) run.push(child);
      else { endRun(); parts.push(block); }
    }
    endRun();

    const self = leafBox([person]);
    if (!parts.length) return self;

    const below = [];
    const centres = [];
    for (const part of parts) {
      let x = 0;
      part.reach.forEach(([left], row) => { if (below[row]) x = Math.max(x, below[row][1] + GAP - left); });
      // A short box must not slip back past the one before it.
      if (centres.length) x = Math.max(x, centres.at(-1) + BOX_W + GAP);
      centres.push(x);
      part.reach.forEach(([left, right], row) => {
        below[row] = below[row] ? [Math.min(below[row][0], left + x), Math.max(below[row][1], right + x)] : [left + x, right + x];
      });
    }
    const middle = (centres[0] + centres.at(-1)) / 2;
    const reach = [self.reach[0], [Math.min(centres[0] - middle, 0) - GAP / 2, Math.max(centres.at(-1) - middle, 0) + GAP / 2]];
    below.forEach(([left, right], row) => { reach[row + 2] = [left - middle, right - middle]; });

    return {
      boxes: [...self.boxes, ...parts.flatMap((part, i) => part.boxes.map((b) => ({ ...b, x: b.x + centres[i] - middle, row: b.row + 2 })))],
      links: [
        { from: 0, to: centres.map((c) => c - middle), row: 0 },
        ...parts.flatMap((part, i) => part.links.map((l) => ({ from: l.from + centres[i] - middle, to: l.to.map((x) => x + centres[i] - middle), row: l.row + 2 }))),
      ],
      elbows: parts.flatMap((part, i) => part.elbows.map((e) => ({ x: e.x + centres[i] - middle, from: e.from + 2, to: e.to + 2 }))),
      reach,
    };
  };

  const { boxes, links, elbows, reach } = build(root, 0);
  const left = Math.min(...reach.map((r) => r[0])), right = Math.max(...reach.map((r) => r[1]));
  // Mirrored, so the eldest is on the right.
  const flip = (x) => right - x;
  return {
    width: right - left,
    height: reach.length * ROW,
    boxes: boxes.map((b) => ({ ...b, x: flip(b.x) })),
    links: links.map((l) => ({ row: l.row, from: flip(l.from), to: l.to.map(flip) })),
    elbows: elbows.map((e) => ({ ...e, x: flip(e.x) })),
    count: drawn.size,
  };
}

function wrap(text, size, width, measure) {
  return text.split(/\n+/).map((t) => t.trim()).filter(Boolean).flatMap((paragraph) => {
    const lines = [];
    const words = paragraph.split(/\s+/).flatMap((word) => {
      const fit = Math.max(1, Math.floor(word.length * Math.min(1, width / Math.max(1, measure(word, size)))));
      return word.length > fit ? word.match(new RegExp(`.{1,${fit}}`, 'gsu')) : [word];
    });
    for (const word of words) {
      const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && measure(longer, size) <= width) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  });
}

/** The whole story, as large as leaves most of the page to the tree. */
function setStory(story, measure) {
  const text = (story || '').trim();
  if (!text) return { lines: [], size: 0 };
  for (let size = 28; size > 14; size -= 2) {
    const lines = wrap(text, size, 1800, measure);
    if (lines.length * size * 1.75 <= PAGE.height * 0.17) return { lines, size };
  }
  return { lines: wrap(text.replace(/\s*\n\s*/g, ' · '), 14, 2140, measure), size: 14 };
}

/**
 * Everything on the page, as plain shapes: the same list is drawn on screen and into the picture.
 * `measure(text, size)` gives a text's width in the page's font.
 */
export function drawPoster({ family, rootId, name, story, when = '', measure = LOOSE }) {
  const root = family.get(rootId);
  if (!root) return null;
  const items = [{ kind: 'rect', x: 0, y: 0, w: PAGE.width, h: PAGE.height, fill: COLORS.page }];
  const text = (x, y, value, size, more = {}) => items.push({ kind: 'text', x, y, text: value, size, fill: COLORS.ink, ...more });
  const middle = PAGE.width / 2;

  const dot = (x, y, radius, fill) => items.push({ kind: 'rect', x: x - radius, y: y - radius, w: radius * 2, h: radius * 2, r: radius, fill });
  const band = HEAD.height - HEAD.band;
  items.push({ kind: 'rect', x: 0, y: 0, w: PAGE.width, h: HEAD.height, fill: COLORS.main });
  items.push({ kind: 'rect', x: 0, y: band, w: PAGE.width, h: HEAD.band, fill: COLORS.dark });
  for (let x = 25; x < PAGE.width; x += 50) dot(x, band + HEAD.band / 2, 9, COLORS.lamp);
  const door = { x: PAGE.width - 80 - 140, y: 22, k: 1.4 };
  DOOR.forEach(([d, fill]) => items.push({ kind: 'path', d, fill, ...door }));
  STUDS.forEach(([x, y]) => dot(door.x + x * door.k, door.y + y * door.k, 3.4 * door.k, COLORS.main));
  text(middle, 124, name, Math.min(96, (96 * 1760) / Math.max(1, measure(name, 96))), { font: 'title', bold: true, fill: COLORS.white });
  const { lines, size } = setStory(story, measure);
  lines.forEach((line, i) => text(middle, HEAD.height + 20 + (i + 1) * size * 1.75 - size * 0.6, line, size));
  const top = HEAD.height + 30 + lines.length * size * 1.75;

  const area = { x: 70, y: top + 10, w: PAGE.width - 140, h: PAGE.height - 110 - top - 10 };
  let best = null;
  const tryOut = (shape, gain) => {
    const packed = packTree(family, rootId, shape);
    const scale = Math.min(area.w / packed.width, area.h / packed.height, 2.4);
    if (!best || scale > best.scale * gain) best = { ...packed, scale };
  };
  for (const stack of [1, 2, 3, 4, 6, 8, 12]) tryOut({ stack }, 1.001);
  // Lists are harder to follow than branches, so only for a clear gain in size.
  const branches = best.scale;
  for (const stack of [1, 2, 3, 4, 6, 8, 12]) {
    for (let listFrom = 1; listFrom <= 8; listFrom++) tryOut({ stack, listFrom }, best.scale === branches ? 1.2 : 1.001);
  }
  const k = best.scale;
  const px = (x) => middle + (x - best.width / 2) * k;
  const py = (row) => area.y + Math.max(0, (area.h - best.height * k) / 3) + row * ROW * k;

  for (const l of best.links) {
    const bottom = py(l.row + 1) - PAD * k, bar = py(l.row + 1.5), under = py(l.row + 2) + PAD * k;
    items.push({ kind: 'line', points: [[px(l.from), bottom], [px(l.from), bar]] });
    if (l.to.length > 1) items.push({ kind: 'line', points: [[px(Math.max(...l.to)), bar], [px(Math.min(...l.to)), bar]] });
    l.to.forEach((x) => items.push({ kind: 'line', points: [[px(x), bar], [px(x), under]] }));
  }
  for (const e of best.elbows) {
    const side = py(e.to + 0.5);
    items.push({ kind: 'line', points: [[px(e.x), py(e.from + 1) - PAD * k], [px(e.x), side], [px(e.x) - (INDENT / 2) * k, side]] });
  }
  for (const box of best.boxes) {
    const x = px(box.x) - (BOX_W * k) / 2, y = py(box.row) + PAD * k;
    const w = BOX_W * k, h = (box.people.length * ROW - PAD * 2) * k;
    const isRoot = box.people[0] === root;
    items.push({ kind: 'rect', x, y, w, h, r: 7 * k, fill: isRoot ? COLORS.main : COLORS.white });
    box.people.forEach((person, i) => {
      const middleOfRow = py(box.row + i) + (ROW / 2) * k;
      if (person.gender === 'female' && !isRoot) {
        items.push({ kind: 'rect', x: x + 3 * k, y: middleOfRow - 10 * k, w: w - 6 * k, h: 20 * k, r: 5 * k, fill: COLORS.peach });
      }
      const letter = 13.5 * k;
      // Those who have died are written in the same ink as everyone, with a small mark before the name.
      const gone = person.status === 'deceased' && !person.hidden;
      const mark = gone ? 11 * k : 0;
      const wide = measure(person.first_name, letter);
      const fits = Math.min(1, ((BOX_W - 12) * k - mark) / Math.max(1, wide));
      text(px(box.x) - mark / 2, middleOfRow + letter * fits * 0.36, person.first_name, letter * fits, { bold: true, fill: isRoot ? COLORS.white : COLORS.ink });
      if (gone) items.push({ kind: 'path', d: 'M50 0L100 50L50 100L0 50Z', fill: isRoot ? COLORS.lamp : COLORS.main, x: px(box.x) + (wide * fits) / 2 - 3 * k, y: middleOfRow - 3.5 * k, k: 0.07 * k });
    });
    items.push({ kind: 'rect', x, y, w, h, r: 7 * k, stroke: COLORS.edge, sw: 1.4 * k });
  }

  const note = (value, side) => text(side(measure(value, 20) / 2 + 80), PAGE.height - 58, value, 20, { fill: COLORS.main });
  note('الخانة الملونة: بنات العائلة. ◆ الله يرحمهم.', (inset) => PAGE.width - inset);
  note([`${toArabicDigits(best.count)} اسم، بدون الزوجات وعيال البنات`, when].filter(Boolean).join(' · '), (inset) => inset);
  return { ...PAGE, items, count: best.count, scale: k };
}

/** How big the names come out when the page is printed on A3, in millimetres. */
export const printedSize = ({ scale }) => (13.5 * scale * 420) / PAGE.width;

const FONTS = { title: "'El Messiri', sans-serif", plain: "'Alexandria', sans-serif" };
export const fontOf = (item) => `${item.bold ? 700 : 400} ${item.size}px ${FONTS[item.font] || FONTS.plain}`;

export function paint(ctx, poster) {
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  for (const it of poster.items) {
    if (it.kind === 'rect') {
      ctx.beginPath();
      if (it.r * 2 === it.w && it.w === it.h) ctx.arc(it.x + it.r, it.y + it.r, it.r, 0, Math.PI * 2); // a stud
      else if (ctx.roundRect) ctx.roundRect(it.x, it.y, it.w, it.h, it.r || 0);
      else ctx.rect(it.x, it.y, it.w, it.h); // phones from before 2022
      if (it.fill) { ctx.fillStyle = it.fill; ctx.fill(); }
      if (it.stroke) { ctx.strokeStyle = it.stroke; ctx.lineWidth = it.sw; ctx.stroke(); }
    } else if (it.kind === 'path') {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.scale(it.k, it.k);
      ctx.fillStyle = it.fill;
      ctx.fill(new Path2D(it.d));
      ctx.restore();
    } else if (it.kind === 'line') {
      ctx.beginPath();
      it.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = Math.max(1.5, 1.4 * poster.scale);
      ctx.stroke();
    } else {
      ctx.font = fontOf(it);
      ctx.fillStyle = it.fill;
      ctx.fillText(it.text, it.x, it.y);
    }
  }
}
