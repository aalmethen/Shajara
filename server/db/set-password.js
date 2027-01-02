// Sets a new password for an account: NEW_PASSWORD='...' npm run set-password -- someone@example.com (or a username)
const bcrypt = require('bcryptjs');
const pool = require('./pool');

async function main() {
  const login = process.argv[2];
  const password = process.env.NEW_PASSWORD || '';
  if (!login || password.length < 8) throw new Error('Give an email or username, and NEW_PASSWORD with 8 characters or more.');
  const { rowCount } = await pool.query(
    'UPDATE users SET password_hash = $2 WHERE lower($1) IN (lower(email), lower(username))', [login, await bcrypt.hash(password, 12)]
  );
  console.log(rowCount ? 'Password changed.' : 'No such account.');
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; }).finally(() => pool.end());
