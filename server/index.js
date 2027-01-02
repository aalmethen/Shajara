const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { port, clientOrigins } = require('./config');

const invites = require('./routes/invites');
const persons = require('./routes/persons');

const app = express();

app.use(helmet());
// The site calls the API on its own address. Other origins have to be listed.
if (clientOrigins.length) app.use(cors({ origin: clientOrigins }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
app.use(express.json({ limit: '5mb' }));

// When the site has been built next to the server, serve it too, so one address runs the whole app.
const site = path.join(__dirname, '../client/dist');
const hasSite = fs.existsSync(path.join(site, 'index.html'));
if (hasSite) app.use('/assets', express.static(path.join(site, 'assets'), { immutable: true, maxAge: '1y' }));

app.use((req, res, next) => {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' });
  next();
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/trees', require('./routes/trees'));
app.use('/api/trees/:treeId/persons', persons);
app.use('/api/trees/:treeId/spouses', require('./routes/spouses'));
app.use('/api/trees/:treeId/members', require('./routes/members'));
app.use('/api/trees/:treeId/invites', invites.forTree);
app.use('/api/invites', invites.open);
app.use('/api/trees/:treeId/export', require('./routes/export'));
app.use('/api/trees/:treeId/import', require('./routes/import'));
app.post('/api/trees/:treeId/undo/:changeId', persons.undo);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

if (hasSite) {
  app.use(express.static(site, { cacheControl: false }));
  app.get('/invite', (req, res) => res.sendFile(path.join(site, 'invite.html'), { cacheControl: false }));
  // Every other page opens the site, which reads the address itself.
  app.get(/^\/(?!api\/|assets\/)/, (req, res) => res.sendFile(path.join(site, 'index.html'), { cacheControl: false }));
}

app.use((err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  // 23514: the database refused a link between two families
  if (err.code === '23514') return res.status(400).json({ error: 'ما يصير الربط بين عائلتين' });
  console.error(err.stack);
  res.status(500).json({ error: 'صار خطأ عندنا. جرّب مرة ثانية' });
});

if (require.main === module) {
  // One bad request, or a database that is briefly away, must not take the site down for everyone.
  process.on('unhandledRejection', (err) => console.error('Unhandled:', err));
  app.listen(port, () => console.log(`Shajara API running on port ${port}`));
}

module.exports = app;
