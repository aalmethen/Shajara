const { createHash } = require('crypto');
require('dotenv').config({ path: __dirname + '/.env' });

// This example value was published in the repository, so it can never be used for real.
const PUBLISHED_SECRET = /change|your|secret-key|example/i;
const secret = process.env.JWT_SECRET || '';

const atHome = ['development', 'test'].includes(process.env.NODE_ENV);
if (!atHome && (secret.length < 32 || PUBLISHED_SECRET.test(secret))) {
  console.error('JWT_SECRET is missing, short or the published example. Set a random value of 32+ characters.');
  process.exit(1);
}

const sha256 = (text) => createHash('sha256').update(String(text)).digest('hex');
// Passwords that were published with the code, so they can't be used to log in.
const publishedPasswords = new Set(['240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9']);

module.exports = {
  publishedPasswords,
  isPublished: (password) => publishedPasswords.has(sha256(password)),
  port: process.env.PORT || 3001,
  jwtSecret: secret,
  // New accounts need this code. With no code set, sign-up is closed.
  signupCode: process.env.SIGNUP_CODE || '',
  clientOrigins: (process.env.CLIENT_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
};
