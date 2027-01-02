import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFamily } from './family.js';
import { findKinship } from './kinship.js';
import { searchPeople, normalize } from './arabic.js';
import { familyLink, groupCode, inviteIn, inviteLink, keyIn, linkHash, nameIn, readTreeLink } from './share.js';
import { connections, searchFamily } from './relations.js';
import { drawPoster, packTree } from './poster.js';

// An invented family. id: [name, gender, father, mother, family name]
const PEOPLE = {
  saad: ['سعد', 'm'], hamad: ['حمد', 'm', 'saad'], rashid: ['راشد', 'm', 'saad'],
  fatma: ['فاطمة', 'f', null, null, 'المثالي'], noura: ['نورة', 'f', null, null, 'التجريبي'],
  ahmad: ['أحمد', 'm', 'hamad', 'fatma'], sara: ['سارة', 'f', 'hamad', 'fatma'], khalid: ['خالد', 'm', 'hamad', 'fatma'],
  bader: ['بدر', 'm', 'hamad', 'noura'], munira: ['منيرة', 'f', 'hamad', 'noura'],
  haya: ['هيا', 'f', 'hayadad', null, 'الافتراضي'], hayadad: ['صالح', 'm', null, null, 'الافتراضي'], hayabro: ['طلال', 'm', 'hayadad', null, 'الافتراضي'],
  yousef: ['يوسف', 'm', 'ahmad', 'haya'], shaikha: ['شيخة', 'f', 'ahmad', 'haya'], fahad: ['فهد', 'm', 'ahmad', 'haya'],
  lulwa: ['لولوة', 'f', 'khalid', null], naser: ['ناصر', 'm', 'bader', null], reem: ['ريم', 'f', 'bader', null],
  saraboy: ['مشعل', 'm', null, 'sara', 'المثالي'],
  aisha: ['عائشة', 'f', null, null, 'الافتراضي'], hamad2: ['حمد', 'm', 'yousef', 'aisha'], noura2: ['نورة', 'f', 'yousef', 'aisha'],
  nasergirl: ['دانة', 'f', 'naser', null], hamad2boy: ['سالم', 'm', 'hamad2', null],
  rashidson: ['عبدالله', 'm', 'rashid', null], rashidgrand: ['مبارك', 'm', 'rashidson', null],
  stranger: ['غريب', 'm', null, null, 'البعيد'],
};
const MARRIAGES = [['hamad', 'fatma'], ['hamad', 'noura'], ['ahmad', 'haya'], ['yousef', 'aisha'], ['fahad', 'lulwa']];

const persons = Object.entries(PEOPLE).map(([id, [first_name, g, father_id, mother_id, family_name]]) => ({
  id, first_name, gender: g === 'm' ? 'male' : 'female', father_id, mother_id, family_name: family_name || (father_id ? null : 'العلاني'), status: 'alive',
}));
const family = buildFamily(persons, MARRIAGES.map(([a, b], i) => ({ id: `m${i}`, person_a_id: a, person_b_id: b, status: 'married' })));
const kin = (me, other) => findKinship(family, family.get(me), family.get(other));

test('kinship in the words the family uses', () => {
  const expected = [
    ['yousef', 'ahmad', 'أبوك'], ['yousef', 'haya', 'أمك'], ['yousef', 'hamad', 'جدك'], ['yousef', 'fatma', 'جدتك'],
    ['yousef', 'saad', 'جد أبوك'], ['hamad2', 'saad', 'جد جدك'], ['yousef', 'hayadad', 'جدك'],
    ['ahmad', 'yousef', 'ولدك'], ['ahmad', 'shaikha', 'بنتك'], ['hamad', 'yousef', 'حفيدك'], ['hamad', 'noura2', 'بنت حفيدك'],
    ['yousef', 'fahad', 'أخوك'], ['fahad', 'shaikha', 'أختك'], ['ahmad', 'bader', 'أخوك'],
    ['fahad', 'hamad2', 'ولد أخوك'], ['fahad', 'hamad2boy', 'ولد ولد أخوك'], ['ahmad', 'saraboy', 'ولد أختك'],
    ['yousef', 'bader', 'عمك'], ['yousef', 'munira', 'عمتك'], ['yousef', 'hayabro', 'خالك'], ['saraboy', 'ahmad', 'خالك'], ['saraboy', 'munira', 'خالتك'],
    ['yousef', 'naser', 'ولد عمك'], ['yousef', 'reem', 'بنت عمك'], ['yousef', 'saraboy', 'ولد عمتك'], ['saraboy', 'yousef', 'ولد خالك'],
    ['hamad2', 'naser', 'ولد عم أبوك'], ['yousef', 'nasergirl', 'بنت ولد عمك'], ['hamad2', 'nasergirl', 'بنت ولد عم أبوك'],
    ['yousef', 'rashid', 'عم أبوك'], ['yousef', 'rashidson', 'ولد عم أبوك'], ['yousef', 'rashidgrand', 'ولد ولد عم أبوك'],
    ['hamad2', 'rashid', 'عم جدك'], ['hamad2boy', 'rashidgrand', 'ولد ولد عم جد أبوك'],
  ];
  for (const [me, other, phrase] of expected) assert.equal(kin(me, other).phrase, phrase, `${me} -> ${other}`);
});

test('kinship through marriage', () => {
  assert.equal(kin('yousef', 'aisha').phrase, 'زوجتك');
  assert.equal(kin('aisha', 'yousef').phrase, 'زوجك');
  assert.equal(kin('fahad', 'lulwa').phrase, 'زوجتك');
  assert.equal(kin('fahad', 'lulwa').detail, 'وهي بعد بنت عمك');
  assert.equal(kin('yousef', 'noura').phrase, 'زوجة جدك');
  assert.equal(kin('ahmad', 'hayabro').phrase, 'أخو زوجتك');
  assert.equal(kin('ahmad', 'hayadad').phrase, 'أبو زوجتك');
  assert.equal(kin('aisha', 'fahad').phrase, 'أخو زوجك');
  assert.equal(kin('fahad', 'aisha').phrase, 'زوجة أخوك');
  assert.equal(kin('khalid', 'hayabro').phrase, 'أخو زوجة أخوك');
  assert.equal(kin('yousef', 'stranger'), null);
});

test('the sentence to send on names both people', () => {
  assert.equal(kin('yousef', 'naser').about, 'ولد عم يوسف بن أحمد');
  assert.equal(kin('ahmad', 'hayabro').about, 'أخو زوجة أحمد بن حمد');
  assert.equal(kin('hamad2', 'naser').about, 'ولد عم أبو حمد بن يوسف');
});

test('the explanation says which parent is shared', () => {
  assert.equal(kin('yousef', 'naser').detail, 'أبوك أحمد وأبوه بدر إخوان من الأب');
  assert.equal(kin('yousef', 'lulwa').detail, 'أبوك أحمد وأبوها خالد إخوان من نفس الأب والأم');
  assert.equal(kin('yousef', 'saraboy').detail, 'أبوك أحمد وأمه سارة أخو وأخت من نفس الأب والأم');
  assert.equal(kin('ahmad', 'bader').detail, 'من الأب');
  assert.equal(kin('hamad2', 'naser').detail, 'تلتقون عند جد أبوك حمد'.replace('جد أبوك', 'جد أبوك'));
});

test('everyone in the tree gets an answer without a loop', () => {
  for (const a of persons) for (const b of persons) if (a !== b) {
    const k = findKinship(family, a, b);
    if (k) assert.ok(k.phrase && k.about && (k.path || k.steps), `${a.id} -> ${b.id}`);
  }
});

test('search accepts the way people type', () => {
  const find = (q) => searchPeople(persons, q, family.lineOf).map((p) => p.id);
  assert.deepEqual(find('احمد'), ['ahmad']);
  assert.deepEqual(find('أَحْمَد'), ['ahmad']);
  assert.deepEqual(find('عبد الله'), ['rashidson']);
  assert.deepEqual(find('عبد الله راشد'), ['rashidson']);
  assert.deepEqual(find('حمد بن يوسف'), ['hamad2']);
  assert.deepEqual(find('حمد يوسف'), ['hamad2']);
  assert.deepEqual(find('نوره بنت يوسف'), ['noura2']);
  assert.deepEqual(find('ناصر حمد'), ['naser'], 'skipping the father');
  assert.deepEqual(find('هيا افتراضي'), ['haya']);
  assert.ok(find('نو').includes('noura') && find('نو').includes('noura2'));
  assert.ok(find('المثالي').includes('fatma'));
  assert.deepEqual(find('  '), []);
  assert.deepEqual(find('زززز'), []);
  assert.equal(normalize('فاطمة'), normalize('فاطمه'));
});

test('hidden people are never found or named', () => {
  const f = buildFamily([
    { id: 'a', first_name: 'أحمد', gender: 'male' },
    { id: 'b', first_name: 'بنت أحمد', gender: 'female', father_id: 'a', hidden: true },
  ], []);
  assert.deepEqual(searchPeople(f.persons, 'بنت أحمد', f.lineOf).map((p) => p.id), ['a']);
  assert.equal(f.nasabOf(f.get('b')), 'بنت أحمد');
});

test('names and households', () => {
  assert.equal(family.nasabOf(family.get('noura2')), 'نورة بنت يوسف بن أحمد بن حمد بن سعد العلاني');
  assert.equal(family.shortName(family.get('naser')), 'ناصر بن بدر');
  assert.deepEqual(family.householdsOf(family.get('hamad')).map((h) => [h.partner.id, h.children.length]), [['fatma', 3], ['noura', 2]]);
  assert.deepEqual(family.unlinkedFrom('saad').map((p) => p.id), ['stranger']);
  assert.equal(family.siblingsOf(family.get('ahmad')).length, 4);
});

test('links pasted from WhatsApp open', () => {
  assert.equal(readTreeLink('https://example.com/tree/abc23?x=1'), 'abc23');
  assert.equal(readTreeLink(' example.com/tree/%D8%B9%D8%A7 '), 'عا');
  assert.equal(readTreeLink('abc23'), 'abc23');
  assert.equal(readTreeLink('https://example.com/'), '');
  assert.equal(groupCode('12345678'), '1234 5678');
});

test('the full tree draws everyone once, without boxes on top of each other', async () => {
  const { layoutTree, BOX } = await import('./treeLayout.js');
  for (const withDaughters of [false, true]) {
    const { nodes } = layoutTree(family, 'saad', { withDaughters });
    assert.equal(new Set(nodes.map((n) => n.person.id)).size, nodes.length);
    assert.equal(nodes.some((n) => n.person.id === 'saraboy'), withDaughters);
    for (const a of nodes) for (const b of nodes) {
      assert.ok(a === b || a.y !== b.y || Math.abs(a.x - b.x) >= BOX.width, `${a.person.id} over ${b.person.id}`);
    }
    const x = (id) => nodes.find((n) => n.person.id === id).x;
    assert.ok(x('ahmad') > x('sara') && x('khalid') > x('bader'), 'eldest on the right, each wife\'s children together');
  }
  const closed = layoutTree(family, 'saad', { collapsed: new Set(['ahmad']) });
  assert.equal(closed.at.get('ahmad').hiddenKids, 3);
  assert.ok(!closed.at.has('yousef'));
});

test('a spreadsheet is read the way Excel writes it', async () => {
  const { parseCSV, generateTemplate } = await import('./importParser.js');
  const { persons: [p], errors } = parseCSV('\uFEFFالاسم;الجنس;الحالة;نبذة\r\n"هيا";أنثى;متوفية;"سطر, أول\nسطر ""ثاني"""\r\n');
  assert.deepEqual(errors, []);
  assert.deepEqual(p, { first_name: 'هيا', gender: 'female', status: 'deceased', bio: 'سطر, أول\nسطر "ثاني"' });
  assert.equal(parseCSV(generateTemplate()).persons.length, 1);
  assert.equal(parseCSV('الاسم,الجنس\nأحمد,ذكر\n,ذكر').errors.length, 1);
});

test('the one-tap link carries a key that a plain link does not', () => {
  assert.equal(keyIn('https://example.com/tree/abc23#k=Ab_9-x'), 'Ab_9-x');
  assert.equal(keyIn('https://example.com/tree/abc23'), '');
  assert.equal(readTreeLink('https://example.com/tree/abc23#k=Ab_9-x'), 'abc23');
});

test('everyone in a search says how they connect', () => {
  const say = connections(family, 'saad');
  const of = (id) => say(family.get(id));
  assert.equal(of('saad'), 'أول الشجرة');
  assert.equal(of('ahmad'), 'حفيد سعد العلاني');
  assert.equal(of('hamad2'), 'حفيد أحمد بن حمد');
  assert.equal(of('haya'), 'زوجة أحمد بن حمد');
  assert.equal(of('hayadad'), 'أبو زوجة أحمد بن حمد');
  assert.equal(of('hayabro'), 'أخو زوجة أحمد بن حمد');
  assert.equal(of('saraboy'), 'ولد سارة بنت حمد');
  assert.equal(of('stranger'), 'غير مربوط بالشجرة');
  for (const p of family.persons) assert.ok(say(p), p.id);
});

test('search by relation', () => {
  const find = (q, pool = family.persons) => searchFamily(family, pool, q).map((p) => p.id);
  assert.deepEqual(find('زوجة أحمد'), ['haya']);
  assert.deepEqual(find('زوج هيا'), ['ahmad']);
  assert.deepEqual(find('زوجة حمد بن سعد'), ['fatma', 'noura']);
  assert.deepEqual(find('ولد سارة').slice(0, 1), ['saraboy']);
  assert.ok(find('ولد سارة').includes('sara'), 'the plain name still comes up');
  assert.deepEqual(find('بنت أحمد').slice(0, 1), ['shaikha']);
  assert.deepEqual(find('أم يوسف'), ['haya']);
  assert.deepEqual(find('حفيدة بدر'), ['nasergirl']);
  assert.deepEqual(find('أخت مشعل'), []);
  assert.deepEqual(find('زوجة'), []);
  assert.deepEqual(find('ابنة أحمد').slice(0, 1), ['shaikha']);
  assert.deepEqual(find('بو يوسف'), ['ahmad']);
  assert.deepEqual(find('عيال بدر'), ['naser', 'reem']);
  assert.deepEqual(find('عم يوسف'), ['khalid', 'bader']);
  assert.deepEqual(find('خال يوسف'), ['hayabro']);
  assert.deepEqual(find('جدة لولوة'), ['fatma']);
  const crowd = buildFamily([...Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, first_name: 'محمد', gender: 'male' })), { id: 'w', first_name: 'منى', gender: 'female' }],
    [{ id: 'x', person_a_id: 'm29', person_b_id: 'w', status: 'married' }, { id: 'y', person_a_id: 'm3', person_b_id: 'w', status: 'divorced' }]);
  assert.deepEqual(searchFamily(crowd, crowd.persons, 'زوجة محمد').map((p) => p.id), ['w'], 'a common name hides nobody');
  assert.deepEqual(searchFamily(crowd, crowd.persons, 'زوج منى').map((p) => p.id), ['m29']);
  assert.deepEqual(find('زوجة أحمد', family.persons.filter((p) => p.gender === 'male')), [], 'only people who may be chosen');
  assert.deepEqual(find('constructor أحمد'), []);

  const outside = buildFamily([
    { id: 'a', first_name: 'أحمد', gender: 'male' }, { id: 'c', first_name: 'زيد', gender: 'male', mother_id: 'b' },
    { id: 'b', first_name: 'زوجة أحمد', gender: 'female', hidden: true },
  ], [{ id: 'm', person_a_id: 'a', person_b_id: 'b' }], 'a');
  assert.deepEqual(searchFamily(outside, outside.persons, 'زوجة أحمد'), [], 'hidden people stay hidden');
  assert.equal(connections(outside, 'a')(outside.get('b')), '');
  assert.equal(connections(outside, 'a')(outside.get('c')), 'ولد زوجة أحمد');
});

test('the picture shows each person once, with no box over another, in every shape', () => {
  const inTree = ['saad', 'hamad', 'rashid', 'ahmad', 'sara', 'khalid', 'bader', 'munira', 'yousef', 'shaikha', 'fahad', 'lulwa', 'naser', 'reem', 'hamad2', 'noura2', 'nasergirl', 'hamad2boy', 'rashidson', 'rashidgrand'];
  for (const stack of [1, 2, 5]) for (const listFrom of [0, 1, 2, 3, Infinity]) {
    const { boxes, count } = packTree(family, 'saad', { stack, listFrom });
    assert.deepEqual(boxes.flatMap((b) => b.people.map((p) => p.id)).sort(), [...inTree].sort());
    assert.equal(count, inTree.length);
    for (const a of boxes) for (const b of boxes) {
      const apart = a === b || Math.abs(a.x - b.x) >= 96 || a.row + a.people.length <= b.row || b.row + b.people.length <= a.row;
      assert.ok(apart, `${a.people[0].id} over ${b.people[0].id}`);
    }
  }
  const story = Array.from({ length: 300 }, () => 'كلمة').join(' ');
  const poster = drawPoster({ family, rootId: 'saad', name: 'عائلة العلاني', story });
  for (const it of poster.items) {
    const ys = it.kind === 'line' ? it.points.map((p) => p[1]) : [it.y, it.y + (it.h || 0)];
    assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= poster.height);
  }
  assert.equal(poster.items.filter((i) => i.text?.includes('كلمة')).map((i) => i.text).join(' '), story, 'the whole story is there');
  assert.ok(!drawPoster({ family, rootId: 'saad', name: 'س' }).items.some((i) => i.text?.includes('undefined')));
  assert.equal(drawPoster({ family: buildFamily([], []), rootId: null, name: 'س' }), null);
});

test('the one-tap link carries the name, and older links still open', () => {
  globalThis.window = { location: { origin: 'https://example.test' } };
  const key = '0123456789abcdef01234567';
  for (const name of ['عائلة العلاني', 'عائلة چراغ گمر', 'A & B #k=ffff &n=zz / ?', '؟؟؟', 'x', '>>>???~~~', '<b onclick=1>سعد</b>']) {
    const link = familyLink('k7mq2xw9pd', key, name);
    assert.match(link, /^https:\/\/example\.test\/tree\/k7mq2xw9pd#k=[0-9a-f]{24}&n=[\w-]+$/);
    assert.ok(!/[-_]$/.test(link), 'a chat app can drop a dash at the end');
    assert.equal(nameIn(link), name);
    assert.equal(keyIn(link), key);
    assert.equal(readTreeLink(link), 'k7mq2xw9pd');
  }
  const old = `https://example.test/tree/k7mq2xw9pd#k=${key}`;
  assert.deepEqual([keyIn(old), nameIn(old), readTreeLink(old)], [key, '', 'k7mq2xw9pd']);
  assert.equal(familyLink('k7mq2xw9pd', key), old);
  delete globalThis.window;
});

test('a name in a link is only ever a short plain text', () => {
  const link = (bytes) => `#k=ab&n=${btoa(String.fromCharCode(...(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  assert.equal(nameIn(link('سعد\u202e\u0000\n\u200fبدر')), 'سعدبدر');
  assert.equal(nameIn(link('س'.repeat(500))).length, 60);
  assert.equal(nameIn(linkHash('ab', 'س'.repeat(500))).length, 60);
  assert.equal(nameIn(link([0xff, 0xfe, 0x80])), '');
  for (const broken of ['#k=ab&n=', '#k=ab&n=a', '#k=ab&n=%D8', '#n=c2Fk', '', null, undefined]) assert.equal(nameIn(broken), '');
});

test('an invite\'s link carries its secret after the #, and nothing else passes for one', () => {
  globalThis.window ??= { location: { origin: 'https://example.com' } };
  const token = '0123456789abcdef'.repeat(2);
  const link = inviteLink(token);
  assert.equal(new URL(link).pathname, '/invite');
  assert.equal(new URL(link).search, '');
  assert.equal(inviteIn(new URL(link).hash), token);
  for (const odd of ['', undefined, '#t=', `#t=${token}a`, `#t=${token.slice(1)}`, `?t=${token}`, '#k=abc']) assert.equal(inviteIn(odd), '');
});
