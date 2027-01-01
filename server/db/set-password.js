// Sets a new password for an account: NEW_PASSWORD='...' npm run set-password -- someone@example.com
const bcrypt = require('bcryptjs');
const pool = require('./pool');

async function main() {
  const email = process.argv[2];
  const password = process.env.NEW_PASSWORD || '';
  if (!email || password.length < 8) throw new Error('Give an email, and NEW_PASSWORD with 8 characters or more.');
  const { rowCount } = await pool.query(
    'UPDATE users SET password_hash = $2 WHERE lower(email) = lower($1)', [email, await bcrypt.hash(password, 12)]
  );
  console.log(rowCount ? 'Password changed.' : 'No account with that email.');
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; }).finally(() => pool.end());
