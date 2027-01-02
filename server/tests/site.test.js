// The server also hands out the built site, when there is one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

process.env.JWT_SECRET ||= 'only-for-tests';
process.env.NODE_ENV = 'test';
const built = fs.existsSync(path.join(__dirname, '../../client/dist/index.html'));

test('one address runs the site and the API', { skip: !built && 'build the client first' }, async (t) => {
  const server = require('../index').listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const get = (p) => fetch(`http://localhost:${server.address().port}${p}`);

  for (const page of ['/', '/login', '/t/anything']) {
    const res = await get(page);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<div id="root">/);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  }
  assert.match(await (await get('/invite')).text(), /دعوة لتعديل شجرة العائلة/);
  const script = (await (await get('/')).text()).match(/\/assets\/[^"]+\.js/)[0];
  assert.match((await get(script)).headers.get('cache-control'), /immutable/);
  assert.equal((await get('/assets/gone.js')).status, 404);
  assert.equal((await get('/api/health')).status, 200);
  assert.equal((await get('/api/nothing')).status, 404);
});
