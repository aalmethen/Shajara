// Runs against a throwaway database: TEST_DATABASE_URL=postgresql://... npm test
const test = require('node:test');
const assert = require('node:assert/strict');

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  test('invites', { skip: 'set TEST_DATABASE_URL to run these' }, () => {});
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
  const someone = (extra) => ({ name: 'تجربة', email: `i${process.pid}-${Date.now()}-${n++}@example.com`, password: 'test-password', ...extra });
  const signUp = async (who = someone()) => {
    const r = await call('POST', '/auth/register', { body: { ...who, signup_code: 'letmein' } });
    assert.equal(r.status, 201, r.error);
    return r.token;
  };
  const family = async () => {
    const user = await signUp();
    const { tree } = await call('POST', '/trees', { user, body: { name: 'عائلة الفلاني' } });
    const first = await call('POST', `/trees/${tree.id}/persons`, { user, body: { first_name: 'حمد' } });
    const at = `/trees/${tree.id}`;
    return {
      user, tree, first, at,
      invite: (by = user) => call('POST', `${at}/invites`, { user: by, body: { label: 'أبو محمد' } }),
      members: (by = user) => call('GET', `${at}/members`, { user: by }),
      open: (opts = { user }) => call('GET', `/trees/${tree.slug}`, opts),
    };
  };
  const register = (token, who = someone()) => call('POST', '/invites/register', { body: { token, ...who } });
  const join = (token, user) => call('POST', '/invites/join', { user, body: { token } });
  const look = (token, user) => call('POST', '/invites/look', { user, body: { token } });
  /** A tree with someone who came in by an invite. */
  const withEditor = async () => {
    const f = await family();
    const { token } = await f.invite();
    const who = someone();
    const r = await register(token, who);
    assert.equal(r.status, 201, r.error);
    return { ...f, inviteToken: token, editor: r.token, who, slug: r.slug };
  };

  test.before(async () => {
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://localhost:${server.address().port}/api`;
  });
  test.after(async () => { server.close(); await pool.end(); });

  test('an invited person makes their own login and edits people and marriages', async () => {
    const f = await withEditor();
    assert.equal(f.slug, f.tree.slug);
    const again = await call('POST', '/auth/login', { body: { email: f.who.email, password: f.who.password } });
    assert.equal(again.status, 200, 'their own password works from then on');

    const user = f.editor;
    assert.equal((await f.open({ user })).role, 'editor');
    const wife = await call('POST', `${f.at}/persons`, { user, body: { first_name: 'هيا', relation: { type: 'spouse', of: f.first.id } } });
    assert.equal(wife.status, 201, wife.error);
    assert.equal((await call('PUT', `${f.at}/persons/${wife.id}`, { user, body: { birth_date: '1960' } })).status, 200);
    const marriage = (await f.open({ user })).spouses[0];
    assert.equal((await call('PUT', `${f.at}/spouses/${marriage.id}`, { user, body: { status: 'divorced' } })).status, 200);
    const gone = await call('DELETE', `${f.at}/persons/${wife.id}`, { user });
    assert.equal(gone.status, 200);
    assert.equal((await call('POST', `${f.at}/undo/${gone.changeId}`, { user })).status, 200);
    assert.equal((await f.open()).persons.length, 2);

    const { rows } = await pool.query(
      'SELECT DISTINCT u.email FROM audit_log a JOIN users u ON u.id = a.changed_by WHERE a.entity_id = $1', [wife.id]);
    assert.deepEqual(rows.map((r) => r.email), [f.who.email.toLowerCase()], 'the record says who did it');
  });

  test('an editor decides nothing about the tree itself', async () => {
    const f = await withEditor();
    const user = f.editor;
    const seen = await f.open({ user });
    assert.equal(seen.familyCode, undefined);
    assert.equal(seen.familyKey, undefined);
    assert.notEqual((await call('GET', `/trees/${f.tree.slug}?as=guest`, { user })).preview, true);
    const { members } = await f.members();
    const owner = members.find((m) => m.you);
    const { invite } = await f.invite();
    const tries = [
      call('PUT', f.at, { user, body: { visibility: 'link' } }),
      call('PUT', f.at, { user, body: { name: 'غيره', story: 'غيره' } }),
      call('POST', `${f.at}/new-code`, { user }),
      f.members(user),
      call('DELETE', `${f.at}/members/${owner.id}`, { user }),
      call('DELETE', `${f.at}/members/${members.find((m) => !m.you).id}`, { user }),
      f.invite(user),
      call('DELETE', `${f.at}/invites/${invite.id}`, { user }),
      call('GET', `${f.at}/export?format=csv`, { user }),
      call('POST', `${f.at}/import`, { user, body: { persons: [{ first_name: 'ولد', gender: 'male' }] } }),
      call('POST', '/trees', { user, body: { name: 'شجرة ثانية' } }),
    ];
    for (const [i, r] of (await Promise.all(tries)).entries()) assert.equal(r.status, 403, `try ${i} got ${r.status}`);
    const after = await f.open();
    assert.equal(after.tree.visibility, 'family');
    assert.equal(after.tree.name, f.tree.name);
    assert.equal((await call('GET', '/trees', { user })).canStart, false);
    assert.equal((await call('GET', '/trees', { user: f.user })).canStart, true);
  });

  test('an invited person reaches no other tree, not even another of the same admin', async () => {
    const f = await withEditor(), stranger = await family();
    const { tree: second } = await call('POST', '/trees', { user: f.user, body: { name: 'عائلة الفلاني الثانية' } });
    const person = await call('POST', `/trees/${second.id}/persons`, { user: f.user, body: { first_name: 'سالم' } });
    const user = f.editor;
    assert.deepEqual((await call('GET', '/trees', { user })).trees.map((t) => t.id), [f.tree.id]);
    for (const [tree, who] of [[second, person], [stranger.tree, stranger.first]]) {
      const at = `/trees/${tree.id}`;
      const locked = await call('GET', `/trees/${tree.slug}`, { user });
      assert.equal(locked.status, 403);
      assert.equal(locked.persons, undefined);
      for (const r of await Promise.all([
        call('POST', `${at}/persons`, { user, body: { first_name: 'س', relation: { type: 'child', of: who.id } } }),
        call('PUT', `${at}/persons/${who.id}`, { user, body: { bio: 'x' } }),
        call('DELETE', `${at}/persons/${who.id}`, { user }),
        call('POST', `${at}/undo/${who.changeId}`, { user }),
        call('POST', `${at}/spouses`, { user, body: { person_a_id: who.id, person_b_id: f.first.id } }),
        call('GET', `${at}/members`, { user }),
        call('GET', `${at}/export`, { user }),
      ])) assert.equal(r.status, 403);
      // Through their own tree's address either.
      for (const r of await Promise.all([
        call('PUT', `${f.at}/persons/${who.id}`, { user, body: { bio: 'x' } }),
        call('DELETE', `${f.at}/persons/${who.id}`, { user }),
        call('POST', `${f.at}/undo/${who.changeId}`, { user }),
      ])) assert.equal(r.status, 404);
    }
  });

  test('an invite works once, also when two people open it together', async () => {
    const f = await withEditor();
    assert.equal((await register(f.inviteToken)).status, 410, 'forwarded after it was used');
    assert.equal((await join(f.inviteToken, await signUp())).status, 410);
    const late = await look(f.inviteToken);
    assert.equal(late.state, 'used');
    assert.equal(late.tree, undefined);
    assert.equal((await look(f.inviteToken, f.editor)).state, 'member', 'the person it let in goes straight to the tree');

    const { token } = await f.invite();
    const others = await Promise.all(Array.from({ length: 5 }, () => signUp()));
    const newcomers = [someone(), someone()];
    const all = await Promise.all([...others.map((u) => join(token, u)), ...newcomers.map((who) => register(token, who))]);
    assert.equal(all.filter((r) => r.status < 300).length, 1, all.map((r) => r.status).join());
    assert.equal((await f.members()).members.length, 3);
    const { rows } = await pool.query(
      'SELECT 1 FROM users u WHERE lower(u.email) = ANY($1) AND NOT EXISTS (SELECT 1 FROM tree_members m WHERE m.user_id = u.id)',
      [newcomers.map((who) => who.email.toLowerCase())]);
    assert.equal(rows.length, 0, 'whoever lost the race has no half-made account');
  });

  test('an invite ends after seven days, when withdrawn, and with the admin who made it', async () => {
    const f = await family();
    const refused = async (token) => {
      assert.equal((await look(token)).status, 410);
      assert.equal((await register(token)).status, 410);
      assert.equal((await join(token, await signUp())).status, 410);
    };
    const old = await f.invite();
    const left = new Date(old.invite.expires_at) - Date.now();
    assert.ok(left > 6.9 * 864e5 && left <= 7 * 864e5 + 5000);
    assert.equal((await look(old.token)).state, 'open');
    await pool.query(`UPDATE tree_invites SET expires_at = NOW() - interval '1 second' WHERE id = $1`, [old.invite.id]);
    await refused(old.token);

    const taken = await f.invite();
    assert.deepEqual((await f.members()).invites.map((i) => i.label), ['أبو محمد']);
    assert.equal((await call('DELETE', `${f.at}/invites/${taken.invite.id}`, { user: f.user })).status, 200);
    await refused(taken.token);
    assert.deepEqual((await f.members()).invites, []);

    // A second admin, as there are on the older trees.
    const second = await signUp();
    await join((await f.invite()).token, second);
    await pool.query(`UPDATE tree_members SET role = 'admin' WHERE family_tree_id = $1`, [f.tree.id]);
    const { token } = await f.invite(second);
    assert.equal((await look(token)).state, 'open');
    const row = (await f.members()).members.find((m) => !m.you);
    assert.equal((await call('DELETE', `${f.at}/members/${row.id}`, { user: f.user })).status, 200);
    await refused(token);

    for (const odd of [undefined, '', 5, {}, ['x'], 'a'.repeat(32), null]) {
      assert.equal((await look(odd)).status, 410);
      assert.equal((await register(odd)).status, 410);
    }
  });

  test('a used invite can\'t be withdrawn, and no admin withdraws another tree\'s', async () => {
    const f = await family(), other = await family();
    const { invite, token } = await f.invite();
    assert.equal((await call('DELETE', `${other.at}/invites/${invite.id}`, { user: other.user })).status, 409);
    assert.equal((await look(token)).state, 'open');
    await register(token);
    assert.equal((await call('DELETE', `${f.at}/invites/${invite.id}`, { user: f.user })).status, 409);
    assert.equal((await call('DELETE', `${f.at}/invites/x`, { user: f.user })).status, 409);
  });

  test('the link is never stored, and only the admin who makes it receives it', async () => {
    const f = await family();
    const { token, invite } = await f.invite();
    assert.match(token, /^[0-9a-f]{32}$/);
    const { rows: [row] } = await pool.query('SELECT * FROM tree_invites WHERE id = $1', [invite.id]);
    assert.ok(!JSON.stringify(row).includes(token));
    const listed = JSON.stringify(await f.members());
    assert.ok(!listed.includes(token) && !listed.includes(row.token_hash));
    assert.equal((await register(row.token_hash)).status, 410, 'what is stored opens nothing');
    const shown = await look(token);
    assert.deepEqual(Object.keys(shown).sort(), ['from', 'state', 'status', 'tree'], 'the page learns the name of the tree and who invites');
  });

  test('someone with an account joins by signing in, and nobody loses what they had', async () => {
    const f = await family();
    const who = someone();
    const theirs = await signUp(who);
    const { token } = await f.invite();
    const clash = await register(token, { ...who, email: who.email.toUpperCase(), password: 'another-password' });
    assert.equal(clash.status, 409);
    assert.equal(clash.hasAccount, true);
    assert.equal(clash.token, undefined, 'an invite is not a way into an account that exists');
    assert.equal((await call('POST', '/auth/login', { body: { email: who.email, password: 'another-password' } })).status, 401);
    assert.equal((await join(token)).status, 401);

    // The admin trying the link keeps being an admin, and the invite is still good.
    const own = await look(token, f.user);
    assert.deepEqual([own.state, own.role, own.open], ['member', 'admin', true]);
    assert.equal((await join(token, f.user)).status, 200);
    assert.equal((await f.open()).role, 'admin');

    assert.equal((await join(token, theirs)).slug, f.tree.slug);
    assert.equal((await f.open({ user: theirs })).role, 'editor');
    assert.equal((await call('POST', '/trees', { user: theirs, body: { name: 'شجرتهم' } })).status, 201, 'they could start trees before');
    const row = (await f.members()).members.find((m) => !m.you);
    assert.deepEqual([row.role, row.email, row.invited_as], ['editor', who.email.toLowerCase(), 'أبو محمد']);
  });

  test('the admin sees who can edit, and removing someone ends it at once', async () => {
    const f = await withEditor(), other = await family();
    const { members } = await f.members();
    const me = members.find((m) => m.you), row = members.find((m) => !m.you);
    assert.equal(members.length, 2);
    assert.equal((await call('DELETE', `${f.at}/members/${me.id}`, { user: f.user })).status, 400, 'a tree keeps its admin');
    assert.equal((await call('DELETE', `${other.at}/members/${row.id}`, { user: other.user })).status, 404);
    assert.equal((await call('DELETE', `${f.at}/members/x`, { user: f.user })).status, 404);

    assert.equal((await call('DELETE', `${f.at}/members/${row.id}`, { user: f.user })).status, 200);
    assert.equal((await f.open({ user: f.editor })).status, 403, 'the same login, a moment later');
    assert.equal((await call('POST', `${f.at}/persons`, { user: f.editor, body: { first_name: 'س', relation: { type: 'child', of: f.first.id } } })).status, 403);
    assert.equal((await look(f.inviteToken, f.editor)).state, 'used', 'the old invite doesn\'t let them back in');
    assert.equal((await join(f.inviteToken, f.editor)).status, 410);
  });

  test('two admins who remove each other at the same moment leave one', async () => {
    for (let i = 0; i < 5; i++) {
      const f = await family();
      const second = await signUp();
      await join((await f.invite()).token, second);
      await pool.query(`UPDATE tree_members SET role = 'admin' WHERE family_tree_id = $1`, [f.tree.id]);
      const { members } = await f.members();
      const mine = members.find((m) => m.you).id, theirs = members.find((m) => !m.you).id;
      const [x, y] = await Promise.all([
        call('DELETE', `${f.at}/members/${theirs}`, { user: f.user }),
        call('DELETE', `${f.at}/members/${mine}`, { user: second }),
      ]);
      assert.deepEqual([x.status, y.status].sort(), [200, 403]);
    }
  });

  test('a new family code leaves editors in', async () => {
    const f = await withEditor();
    await call('POST', `${f.at}/new-code`, { user: f.user });
    assert.equal((await f.open({ user: f.editor })).role, 'editor');
  });

  test('an invite can\'t be used to try out emails without end', async () => {
    const f = await family();
    const who = someone();
    await signUp(who);
    const { token } = await f.invite();
    let last;
    for (let i = 0; i < 21; i++) last = await register(token, who);
    assert.equal(last.status, 429);
    for (const body of [{ name: '', password: 'test-password' }, { email: 'x' }, { password: 'short' }, { name: ['a'] }, { password: { a: 1 } }]) {
      const fresh = (await f.invite()).token;
      assert.equal((await register(fresh, someone(body))).status, 400);
      assert.equal((await look(fresh)).state, 'open', 'a typing mistake costs nothing');
    }
  });

  test('an edit that was waiting when its editor was removed is refused', async () => {
    const f = await withEditor();
    const row = (await f.members()).members.find((m) => !m.you);
    const lock = await pool.connect();
    await lock.query('BEGIN');
    await lock.query('SELECT 1 FROM family_trees WHERE id = $1 FOR UPDATE', [f.tree.id]);
    const removal = call('DELETE', `${f.at}/members/${row.id}`, { user: f.user });
    await new Promise((r) => setTimeout(r, 150)); // the removal is first in the queue
    const edit = call('PUT', `${f.at}/persons/${f.first.id}`, { user: f.editor, body: { bio: 'x' } });
    const undo = call('POST', `${f.at}/undo/${f.first.changeId}`, { user: f.editor });
    await new Promise((r) => setTimeout(r, 150));
    await lock.query('COMMIT');
    lock.release();
    assert.deepEqual([(await removal).status, (await edit).status, (await undo).status], [200, 403, 403]);
  });

  test('a name has to be one people can see', async () => {
    const f = await family();
    const { token } = await f.invite();
    assert.equal((await register(token, someone({ name: '\u200f\u200b \u0000' }))).status, 400);
    assert.equal((await call('POST', `${f.at}/invites`, { user: f.user, body: { label: '\u202e\u0000' } })).status, 400);
    assert.equal((await register(token, someone({ name: 'نو\u0000رة\u202e' }))).user.name, 'نورة');
  });
}
