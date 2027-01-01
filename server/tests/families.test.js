// Runs against a throwaway database: TEST_DATABASE_URL=postgresql://... npm test
const test = require('node:test');
const assert = require('node:assert/strict');

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test('families', { skip: 'set TEST_DATABASE_URL to run these' }, () => {});
} else {
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'only-for-tests';
  process.env.SIGNUP_CODE = 'letmein';
  process.env.NODE_ENV = 'test';
  const app = require('../index');
  const pool = require('../db/pool');

  let server, base;
  const call = async (method, path, { body, user, pass } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
        ...(pass ? { 'X-Family-Pass': pass } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, ...(await res.json().catch(() => ({}))) };
  };

  let n = 0;
  const signUp = async () => {
    const r = await call('POST', '/auth/register', {
      body: { name: 'تجربة', email: `t${process.pid}-${Date.now()}-${n++}@example.com`, password: 'test-password', signup_code: 'letmein' },
    });
    assert.equal(r.status, 201);
    return r.token;
  };
  const family = async () => {
    const user = await signUp();
    const { tree } = await call('POST', '/trees', { user, body: { name: 'عائلة الفلاني' } });
    const add = async (first_name, relation, extra = {}) => {
      const r = await call('POST', `/trees/${tree.id}/persons`, { user, body: { first_name, relation, ...extra } });
      assert.equal(r.status, 201, r.error);
      return r;
    };
    const open = (opts = { user }) => call('GET', `/trees/${tree.slug}`, opts);
    return { user, tree, add, open };
  };

  test.before(async () => {
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://localhost:${server.address().port}/api`;
  });
  test.after(async () => { server.close(); await pool.end(); });

  test('a tree is closed until the family code is typed', async () => {
    const f = await family();
    await f.add('حمد', null);
    const closed = await f.open({});
    assert.equal(closed.status, 403);
    assert.equal(closed.locked, true);
    assert.equal(closed.persons, undefined);

    const { familyCode } = await f.open();
    assert.match(familyCode, /^\d{8}$/);
    const wrong = await call('POST', `/trees/${f.tree.slug}/enter`, { body: { code: familyCode === '00000000' ? '1' : '00000000' } });
    assert.equal(wrong.status, 403);

    const arabic = familyCode.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]).replace(/(.{4})/, '$1 ');
    const { pass } = await call('POST', `/trees/${f.tree.slug}/enter`, { body: { code: arabic } });
    const inside = await f.open({ pass });
    assert.equal(inside.role, 'family');
    assert.equal(inside.persons.length, 1);
    assert.equal(inside.familyCode, undefined, 'only the admin sees the code');

    await call('POST', `/trees/${f.tree.id}/new-code`, { user: f.user });
    assert.equal((await f.open({ pass })).status, 403, 'a new code ends old passes');
  });

  test('the one-tap link opens the tree until the code changes', async () => {
    const f = await family(), other = await family();
    await f.add('حمد', null);
    const { familyCode, familyKey } = await f.open();
    assert.match(familyKey, /^[0-9a-f]{24}$/);
    assert.ok(!familyKey.includes(familyCode));
    const enter = (key, slug = f.tree.slug) => call('POST', `/trees/${slug}/enter`, { body: { key } });

    const { pass } = await enter(familyKey);
    const inside = await f.open({ pass });
    assert.equal(inside.role, 'family');
    assert.equal(inside.familyKey, undefined, 'a relative never receives the link\'s key');
    assert.equal((await f.open({ user: f.user })).role, 'admin');
    assert.equal((await call('GET', `/trees/${f.tree.slug}?as=guest`, { user: f.user })).role, 'guest');
    assert.equal((await enter(familyKey, other.tree.slug)).status, 403, 'it opens this family only');
    for (const odd of ['', null, 5, {}, ['x'], familyKey.slice(1), 'ع'.repeat(24)]) assert.equal((await enter(odd)).status, 403);

    const changed = await call('POST', `/trees/${f.tree.id}/new-code`, { user: f.user });
    assert.equal((await f.open({ pass })).status, 403);
    // An old link that a whole family keeps tapping must not lock the new code out.
    for (let i = 0; i < 70; i++) assert.equal((await enter(familyKey)).status, 403);
    assert.ok((await call('POST', `/trees/${f.tree.slug}/enter`, { body: { code: changed.familyCode } })).pass);
    const fresh = (await f.open()).familyKey;
    assert.notEqual(fresh, familyKey);
    assert.equal(changed.familyKey, fresh);
    assert.ok((await enter(fresh)).pass);
  });

  test('the family\'s story is the admin\'s to write and the family\'s to read', async () => {
    const f = await family(), stranger = await family();
    await f.add('حمد', null);
    assert.equal((await f.open()).tree.story, '', 'nothing is made up');
    const put = (body, user = f.user) => call('PUT', `/trees/${f.tree.id}`, { user, body });
    assert.equal((await put({ story: '  قصة للتجربة\nسطر ثاني ' })).status, 200);
    assert.equal((await put({ story: 'غريب' }, stranger.user)).status, 403);
    assert.equal((await put({ story: 'س'.repeat(2001) })).status, 400);
    assert.equal((await put({ story: 5 })).status, 400);
    await put({ visibility: 'link' });
    assert.equal((await f.open()).tree.story, 'قصة للتجربة\nسطر ثاني', 'changing something else keeps it');

    const { familyKey } = await f.open();
    const { pass } = await call('POST', `/trees/${f.tree.slug}/enter`, { body: { key: familyKey } });
    assert.match((await f.open({ pass })).tree.story, /^قصة/);
    const outsider = await f.open({});
    assert.equal(outsider.role, 'guest');
    assert.equal(outsider.tree.story, undefined);
    assert.equal((await call('GET', `/trees/${f.tree.slug}?as=guest`, { user: f.user })).tree.story, undefined);
    await put({ story: ' ' });
    assert.equal((await f.open()).tree.story, '');
  });

  test('a pass or an account opens one family only', async () => {
    const a = await family(), b = await family();
    await a.add('حمد', null);
    const { familyCode } = await a.open();
    const { pass } = await call('POST', `/trees/${a.tree.slug}/enter`, { body: { code: familyCode } });
    assert.equal((await b.open({ pass })).status, 403);
    assert.equal((await b.open({ user: a.user })).status, 403);
    assert.equal((await call('GET', '/auth/me', { user: pass })).status, 401, 'a pass is not a login');
    assert.equal((await call('POST', `/trees/${a.tree.id}/persons`, { user: pass, pass, body: { first_name: 'س' } })).status, 401);
  });

  test('one family cannot touch or link to another', async () => {
    const a = await family(), b = await family();
    const hers = await a.add('حمد', null);
    const wife = await a.add('فاطمة', { type: 'spouse', of: hers.id });
    const mine = await b.add('سالم', null);

    const tries = [
      call('PUT', `/trees/${a.tree.id}/persons/${wife.id}`, { user: b.user, body: { bio: 'x' } }),
      call('PUT', `/trees/${b.tree.id}/persons/${wife.id}`, { user: b.user, body: { bio: 'x' } }),
      call('DELETE', `/trees/${b.tree.id}/persons/${wife.id}`, { user: b.user }),
      call('POST', `/trees/${b.tree.id}/spouses`, { user: b.user, body: { person_a_id: mine.id, person_b_id: wife.id } }),
      call('POST', `/trees/${b.tree.id}/persons`, { user: b.user, body: { first_name: 'ولد', relation: { type: 'child', of: mine.id, other_parent_id: wife.id } } }),
      call('POST', `/trees/${b.tree.id}/undo/${wife.changeId}`, { user: b.user }),
      call('POST', `/trees/${a.tree.id}/import`, { user: b.user, body: { persons: [{ first_name: 'ولد', gender: 'male' }] } }),
      call('GET', `/trees/${a.tree.id}/export?format=json`, { user: b.user }),
      call('POST', `/trees/${a.tree.id}/new-code`, { user: b.user }),
      call('GET', `/trees/${a.tree.id}/members`, { user: b.user }),
      call('GET', `/persons/search?q=ا`, { user: b.user }),
      call('GET', `/trees/${a.tree.id}/persons/${wife.id}`, {}),
    ];
    for (const r of await Promise.all(tries)) assert.ok(r.status >= 400 && r.status < 500, `got ${r.status}`);
    assert.equal((await a.open()).persons.find((p) => p.id === wife.id).bio, null);

    // A file that points at someone in another family adds the person without the link.
    const sneaky = await call('POST', `/trees/${b.tree.id}/import`, { user: b.user, body: { persons: [{ id: 'x', first_name: 'ولد', gender: 'male', father_id: hers.id }], spouses: [{ person_a_id: 'x', person_b_id: wife.id }] } });
    assert.equal(sneaky.warnings.length, 3);
    const theirs = await b.open();
    assert.ok(theirs.persons.every((p) => !p.father_id) && theirs.spouses.length === 0);

    // Even a direct write is refused by the database.
    await assert.rejects(pool.query('UPDATE persons SET father_id = $1 WHERE id = $2', [hers.id, mine.id]), { code: '23514' });
  });

  test('an outsider never receives living women, children or birth dates', async () => {
    const f = await family();
    const year = new Date().getFullYear();
    const dad = await f.add('أحمد', null, { birth_date: '1958', bio: 'سر' });
    const mum = await f.add('هيا', { type: 'spouse', of: dad.id });
    await f.add('شيخة', { type: 'child', of: dad.id, other_parent_id: mum.id }, { gender: 'female', birth_date: '1988' });
    await f.add('يوسف', { type: 'child', of: dad.id, other_parent_id: mum.id }, { birth_date: '1985' });
    await f.add('طفل', { type: 'child', of: dad.id }, { birth_date: String(year - 18) });
    await f.add('هجري', { type: 'child', of: dad.id }, { birth_date: '1440' });
    await f.add('مجهول', { type: 'child', of: dad.id });
    await f.add('نورة', { type: 'child', of: dad.id }, { gender: 'female', status: 'deceased', birth_date: '1970', death_date: '٢٠٠١' });
    await call('PUT', `/trees/${f.tree.id}`, { user: f.user, body: { visibility: 'link' } });

    const guest = await f.open({});
    assert.equal(guest.role, 'guest');
    const raw = JSON.stringify(guest);
    for (const secret of ['هيا', 'شيخة', 'طفل', 'هجري', 'مجهول', 'سر', '1958', '1985', '1988', '1440', String(year - 18), 'married', 'familyCode']) {
      assert.ok(!raw.includes(secret), `outsider received ${secret}`);
    }
    const names = guest.persons.map((p) => p.first_name);
    assert.ok(names.includes('أحمد') && names.includes('يوسف') && names.includes('نورة'));
    assert.ok(names.includes('بنت أحمد') && names.includes('زوجة أحمد') && names.includes('ولد أحمد'));
    assert.equal(guest.persons.find((p) => p.first_name === 'نورة').death_date, '2001');

    const preview = await call('GET', `/trees/${f.tree.slug}?as=guest`, { user: f.user });
    assert.deepEqual(preview.persons, guest.persons, 'the preview is what outsiders get');
  });

  test('adding relatives, and taking each one back', async () => {
    const f = await family();
    const ahmad = await f.add('أحمد', null, { family_name: 'الفلاني' });
    const haya = await f.add('هيا', { type: 'spouse', of: ahmad.id });
    const noura = await f.add('نورة', { type: 'spouse', of: ahmad.id });
    const son = await f.add('يوسف', { type: 'child', of: ahmad.id, other_parent_id: haya.id });
    const father = await f.add('حمد', { type: 'father', of: ahmad.id });
    const mother = await f.add('فاطمة', { type: 'mother', of: ahmad.id });

    let t = await f.open();
    const by = (id) => t.persons.find((p) => p.id === id);
    assert.equal(t.persons.length, 6, 'nobody is lost');
    assert.equal(by(haya.id).gender, 'female');
    assert.deepEqual(t.spouses.filter((s) => s.person_a_id === ahmad.id).map((s) => s.marriage_order), [1, 2]);
    assert.equal(by(son.id).family_name, 'الفلاني');
    assert.equal(by(son.id).mother_id, haya.id);
    assert.equal(by(ahmad.id).father_id, father.id);
    assert.equal(t.tree.root_person_id, father.id);
    assert.ok(t.spouses.some((s) => s.person_a_id === father.id && s.person_b_id === mother.id));

    const undo = (c) => call('POST', `/trees/${f.tree.id}/undo/${c.changeId}`, { user: f.user });
    assert.equal((await undo(ahmad)).status, 409, 'others depend on him now');
    assert.equal((await undo(mother)).status, 200);
    assert.equal((await undo(mother)).status, 409);
    assert.equal((await undo(father)).status, 200);
    assert.equal((await undo(son)).status, 200);
    assert.equal((await undo(noura)).status, 200);
    t = await f.open();
    assert.equal(t.persons.length, 2);
    assert.equal(by(ahmad.id).father_id, null);
    assert.equal(t.tree.root_person_id, ahmad.id);
  });

  test('deleting someone hides nobody else and can be undone', async () => {
    const f = await family();
    const ids = [];
    for (const name of ['أ', 'ب', 'ج', 'د', 'ه']) {
      ids.push((await f.add(name, ids.length ? { type: 'child', of: ids.at(-1) } : null)).id);
    }
    const before = await f.open();
    for (const victim of [ids[1], ids[0]]) {
      const gone = await call('DELETE', `/trees/${f.tree.id}/persons/${victim}`, { user: f.user });
      assert.equal(gone.status, 200);
      const after = await f.open();
      assert.equal(after.persons.length, 4);
      assert.ok(after.persons.some((p) => p.id === after.tree.root_person_id));
      assert.equal((await call('POST', `/trees/${f.tree.id}/undo/${gone.changeId}`, { user: f.user })).status, 200);
      const back = await f.open();
      assert.deepEqual(back.persons, before.persons);
      assert.equal(back.tree.root_person_id, before.tree.root_person_id);
    }
  });

  test('edits are checked, and an old edit cannot undo a newer one', async () => {
    const f = await family();
    const a = await f.add('حمد', null);
    const b = await f.add('أحمد', { type: 'child', of: a.id });
    const edit = (id, body) => call('PUT', `/trees/${f.tree.id}/persons/${id}`, { user: f.user, body });
    assert.equal((await edit(a.id, { father_id: b.id })).status, 400, 'no loops');
    assert.equal((await edit(a.id, { gender: 'female' })).status, 400);
    assert.equal((await edit(a.id, { first_name: '  ' })).status, 400);
    assert.equal((await edit(a.id, { birth_date: 'abc' })).status, 400);
    const first = await edit(a.id, { birth_date: '١٩٣٠' });
    await edit(a.id, { birth_date: '1931' });
    const undo = await call('POST', `/trees/${f.tree.id}/undo/${first.changeId}`, { user: f.user });
    assert.equal(undo.status, 409);
    assert.equal((await f.open()).persons.find((p) => p.id === a.id).birth_date, '1931');
  });

  test('cousins already in the tree can marry once', async () => {
    const f = await family();
    const a = await f.add('حمد', null);
    const x = await f.add('فهد', { type: 'child', of: a.id });
    const y = await f.add('لولوة', { type: 'child', of: a.id }, { gender: 'female' });
    const marry = () => call('POST', `/trees/${f.tree.id}/spouses`, { user: f.user, body: { person_a_id: y.id, person_b_id: x.id } });
    const m = await marry();
    assert.equal(m.status, 201);
    assert.equal((await marry()).status, 400);
    assert.equal((await call('POST', `/trees/${f.tree.id}/undo/${m.changeId}`, { user: f.user })).status, 200);
    assert.equal((await f.open()).spouses.length, 0);
  });

  test('a file adds many people, never guesses between two names, and can be undone', async () => {
    const f = await family();
    const send = (body, to = f) => call('POST', `/trees/${to.tree.id}/import`, { user: to.user, body });
    const r = await send({ persons: [
      { first_name: 'يوسف', gender: 'male', father_name: 'أحمد الفلاني' }, // before his father
      { first_name: 'أحمد', family_name: 'الفلاني', gender: 'male', father_name: 'حمد', birth_date: '١٩٥٨/١/٢' },
      { first_name: 'حمد', gender: 'male', status: 'deceased' },
      { first_name: 'سالم', gender: 'male' }, { first_name: 'سالم', gender: 'male' },
      { first_name: 'ريم', gender: 'female', father_name: 'سالم' },
      { first_name: '', gender: 'male' },
    ] });
    assert.equal(r.status, 200, r.error);
    assert.equal(r.persons, 6);
    assert.equal(r.warnings.length, 2);
    const t = await f.open();
    const by = (name) => t.persons.find((p) => p.first_name === name);
    assert.equal(by('يوسف').father_id, by('أحمد').id);
    assert.equal(by('أحمد').father_id, by('حمد').id);
    assert.equal(by('أحمد').birth_date, '1958');
    assert.equal(by('ريم').father_id, null, 'two people are called سالم');
    assert.equal(t.tree.root_person_id, by('حمد').id);

    // A backup goes into a new tree whole, and is refused on top of itself.
    await f.add('هيا', { type: 'spouse', of: by('أحمد').id });
    const copy = await call('GET', `/trees/${f.tree.id}/export?format=json`, { user: f.user });
    const body = { persons: copy.persons, spouses: copy.spouses, root_person_id: copy.tree.root_person_id };
    assert.equal((await send(body)).status, 400);
    const g = await family();
    const restored = await send(body, g);
    assert.deepEqual(restored.warnings, []);
    const t2 = await g.open();
    assert.deepEqual([t2.persons.length, t2.spouses.length], [7, 1]);
    assert.equal(t2.persons.find((p) => p.id === t2.tree.root_person_id).first_name, 'حمد');

    assert.equal((await call('POST', `/trees/${g.tree.id}/undo/${restored.changeId}`, { user: g.user })).status, 200);
    assert.equal((await g.open()).persons.length, 0);
  });

  test('an outsider cannot work out hidden birth years', async () => {
    const f = await family();
    const year = new Date().getFullYear();
    const dad = await f.add('أحمد', null, { birth_date: '1930' });
    for (let y = 1950; y < 1960; y++) await f.add(`س${y}`, { type: 'child', of: dad.id }, { birth_date: String(y) });
    // A Hijri year that ran into the Gregorian year he would be 18 or younger from.
    let hijri = 1400;
    while (Math.floor((hijri + 1) * 0.970229 + 621.57) < year - 18) hijri++;
    await f.add('صغير', { type: 'child', of: dad.id }, { birth_date: String(hijri) });
    await call('PUT', `/trees/${f.tree.id}`, { user: f.user, body: { visibility: 'link' } });
    const guest = (await f.open({})).persons;
    assert.ok(!guest.some((p) => p.first_name === 'صغير'));
    const ids = guest.map((p) => p.id);
    assert.deepEqual(ids, [...ids].sort());
  });

  test('a grandson with his great-grandfather\'s name does not turn the family upside down', async () => {
    const f = await family();
    const m = (first_name, father_name, extra) => ({ first_name, father_name, gender: 'male', ...extra });
    const persons = [m('أحمد', 'محمد'), m('خالد', 'أحمد'), m('محمد', 'خالد'), m('فهد', 'سعد', { birth_date: '1950' }), m('سعد', null, { birth_date: '1980' })];
    const r = await call('POST', `/trees/${f.tree.id}/import`, { user: f.user, body: { persons } });
    assert.equal(r.warnings.length, 2, r.warnings?.join());
    const t = await f.open();
    const by = (name) => t.persons.find((p) => p.first_name === name);
    assert.equal(by('أحمد').father_id, null);
    assert.equal(by('خالد').father_id, by('أحمد').id);
    assert.equal(by('محمد').father_id, by('خالد').id);
    assert.equal(by('فهد').father_id, null, 'a father is older than his son');
    assert.equal(t.tree.root_person_id, by('أحمد').id);
  });

  test('parents can be replaced after a delete, and the tree starts from the top', async () => {
    const f = await family();
    const root = async () => (await f.open()).tree.root_person_id;
    const a = await f.add('أحمد', null);
    const dad = await f.add('حمد', { type: 'father', of: a.id });
    await call('DELETE', `/trees/${f.tree.id}/persons/${dad.id}`, { user: f.user });
    await f.add('فاطمة', { type: 'mother', of: a.id });
    assert.equal(await root(), a.id);
    const again = await f.add('حمد', { type: 'father', of: a.id });
    assert.equal(await root(), again.id);

    // Choosing someone who is already in the tree moves the start too.
    const other = await f.add('سعد', { type: 'child', of: a.id });
    await call('PUT', `/trees/${f.tree.id}/persons/${other.id}`, { user: f.user, body: { father_id: null } });
    const linked = await call('PUT', `/trees/${f.tree.id}/persons/${again.id}`, { user: f.user, body: { father_id: other.id } });
    assert.equal(linked.status, 200);
    assert.equal(await root(), other.id);
  });

  test('undo never makes a loop or a second marriage', async () => {
    const f = await family();
    const a = await f.add('أ', null);
    const b = await f.add('ب', { type: 'child', of: a.id });
    const put = (id, body) => call('PUT', `/trees/${f.tree.id}/persons/${id}`, { user: f.user, body });
    const undo = (c) => call('POST', `/trees/${f.tree.id}/undo/${c.changeId}`, { user: f.user });
    const cut = await put(b.id, { father_id: null });
    assert.equal((await put(a.id, { father_id: b.id })).status, 200);
    assert.equal((await undo(cut)).status, 409);

    const wife = await f.add('ه', { type: 'spouse', of: a.id });
    const { spouses: [s] } = await f.open();
    const gone = await call('DELETE', `/trees/${f.tree.id}/spouses/${s.id}`, { user: f.user });
    await call('POST', `/trees/${f.tree.id}/spouses`, { user: f.user, body: { person_a_id: a.id, person_b_id: wife.id } });
    assert.equal((await undo(gone)).status, 409);
    assert.equal((await f.open()).spouses.length, 1);
  });

  test('the upgrade gives each tree its own copy of relatives it shared with another', async () => {
    const his = await family(), hers = await family();
    const husband = await his.add('حمد', null, { gender: 'male' });
    const son = await his.add('سالم', { type: 'child', of: husband.id }, { gender: 'male' });
    const herFather = await hers.add('خالد', null, { gender: 'male' });
    const wife = await hers.add('نورة', { type: 'child', of: herFather.id }, { gender: 'female' });
    // Links between trees, as the old version allowed.
    await pool.query('ALTER TABLE persons DISABLE TRIGGER USER; ALTER TABLE spouses DISABLE TRIGGER USER');
    await pool.query('UPDATE persons SET mother_id = $1 WHERE id = $2', [wife.id, son.id]);
    await pool.query('INSERT INTO spouses (person_a_id, person_b_id) VALUES ($1, $2)', [wife.id, husband.id]);
    const sql = require('fs').readFileSync(require('path').join(__dirname, '../db/migrations/011_private_families.sql'), 'utf8');
    await pool.query(sql);
    await pool.query('ALTER TABLE persons ENABLE TRIGGER USER; ALTER TABLE spouses ENABLE TRIGGER USER');

    const a = await his.open(), b = await hers.open();
    const hisWife = a.persons.find((p) => p.first_name === 'نورة');
    assert.ok(hisWife && hisWife.id !== wife.id);
    assert.equal(a.persons.find((p) => p.id === son.id).mother_id, hisWife.id);
    assert.equal(a.spouses.length, 1);
    assert.deepEqual(b.persons.map((p) => p.first_name).sort(), ['حمد', 'خالد', 'سالم', 'نورة'].sort());
    const herSon = b.persons.find((p) => p.first_name === 'سالم');
    assert.equal(herSon.mother_id, wife.id, 'her father still sees his grandson');
    assert.ok(b.persons.some((p) => p.id === herSon.father_id));
    assert.equal(b.spouses.length, 1);
    assert.ok(!b.persons.some((p) => p.id === husband.id));

    // The copy is an ordinary relative: editing it changes this family only.
    const edit = await call('PUT', `/trees/${his.tree.id}/persons/${hisWife.id}`, { user: his.user, body: { first_name: 'منيرة' } });
    assert.equal(edit.status, 200, edit.error);
    assert.ok((await hers.open()).persons.some((p) => p.first_name === 'نورة'));
  });

  test('a new code also ends the old version\'s viewer accounts', async () => {
    const f = await family(), g = await family();
    await pool.query(`INSERT INTO tree_members (user_id, family_tree_id, role) SELECT user_id, $1, 'viewer' FROM tree_members WHERE family_tree_id = $2`, [f.tree.id, g.tree.id]);
    assert.equal((await f.open({ user: g.user })).role, 'family');
    await call('POST', `/trees/${f.tree.id}/new-code`, { user: f.user });
    assert.equal((await f.open({ user: g.user })).status, 403);
    assert.equal((await f.open()).role, 'admin');
  });

  test('sign-up needs the code, and the published password never works', async () => {
    const body = { name: 'س', email: `no${Date.now()}@example.com`, password: 'test-password' };
    assert.equal((await call('POST', '/auth/register', { body })).status, 403);
    const email = `old${Date.now()}@example.com`;
    require('../config').publishedPasswords.add(require('crypto').createHash('sha256').update('sample-password').digest('hex'));
    const hash = await require('bcryptjs').hash('sample-password', 4);
    await pool.query('INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)', [email, hash, 'قديم']);
    assert.equal((await call('POST', '/auth/login', { body: { email, password: 'sample-password' } })).status, 403);
  });

  test('odd input gets an answer and never stops the server', async () => {
    for (const body of [{ email: ['a@b.com'], password: 'x' }, { email: 'a@b.com', password: { a: 1 } }, {}]) {
      assert.equal((await call('POST', '/auth/login', { body })).status, 400);
    }
    const odd = { toString: 1 };
    assert.equal((await call('POST', '/auth/register', { body: { signup_code: odd } })).status, 403);
    assert.equal((await call('POST', '/trees', { user: await signUp(), body: { name: odd } })).status, 400);
    assert.equal((await call('GET', '/health')).status, 'ok');
  });

  test('guessing the code or a password is stopped', async () => {
    const f = await family();
    let last;
    for (let i = 0; i < 61; i++) last = await call('POST', `/trees/${f.tree.slug}/enter`, { body: { code: '1' } });
    assert.equal(last.status, 429);
    for (let i = 0; i < 11; i++) last = await call('POST', '/auth/login', { body: { email: 'a@example.com', password: 'x' } });
    assert.equal(last.status, 429);
  });
}
