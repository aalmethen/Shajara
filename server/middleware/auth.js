const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config');

function readUser(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    const { userId, email } = jwt.verify(header.slice(7), jwtSecret);
    return userId ? { id: userId, email } : null; // a family pass has no userId
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  req.user = readUser(req);
  if (!req.user) return res.status(401).json({ error: 'سجّل دخولك أول' });
  next();
}

function optionalAuth(req, res, next) {
  req.user = readUser(req);
  next();
}

module.exports = { requireAuth, optionalAuth };
