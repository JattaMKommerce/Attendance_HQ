#!/usr/bin/env node
/**
 * Create (or reset) an HR admin login, the same kind of account as hrms@jattamkommerce.com
 * (roles ORG_ADMIN + HR_ADMIN, in the company organisation).
 *
 *   node scripts/create-admin.js <email> <password> [--name "Admin One"] [--keep-password]
 *
 * By default the person must create their own password at first sign-in. --keep-password skips
 * that, for shared test logins. Uses the database settings in backend/.env (or the environment).
 */
const path = require('path');
const BACKEND = path.join(__dirname, '../backend');
require(path.join(BACKEND, 'node_modules/dotenv')).config({ path: path.join(BACKEND, '.env'), quiet: true });
const bcrypt = require(path.join(BACKEND, 'node_modules/bcryptjs'));
const db = require(path.join(BACKEND, 'src/config/db'));
const passwordVault = require(path.join(BACKEND, 'src/services/passwordVault'));

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const [email, password] = process.argv.slice(2).filter(a => !a.startsWith('--') && a !== arg('--name'));
  if (!email || !email.includes('@') || !password) {
    console.error('Usage: node scripts/create-admin.js <email> <password> [--name "Admin One"] [--keep-password]');
    process.exit(1);
  }
  if (password.length < 6) {
    console.error('Use a password of at least 6 characters.');
    process.exit(1);
  }
  const keep = process.argv.includes('--keep-password');
  const local = email.split('@')[0];
  const [firstName, ...rest] = (arg('--name') || local.replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())).split(' ');
  const lastName = rest.join(' ') || 'Admin';

  // The company organisation: where hrms@ lives, else "Jatta M Kommerce", else the first one.
  const [[org]] = await db.query(
    `SELECT id FROM organizations
     ORDER BY (id = (SELECT organization_id FROM users WHERE email = 'hrms@jattamkommerce.com' LIMIT 1)) DESC,
              (name = 'Jatta M Kommerce') DESC, id
     LIMIT 1`
  );
  if (!org) throw new Error('No organisation found. Start the server once so it can set up the database.');

  const hash = await bcrypt.hash(password, 10);
  const [[existing]] = await db.query('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [email]);
  let userId;
  if (existing) {
    userId = existing.id;
    await db.query("UPDATE users SET password_hash = ?, status = 'active', organization_id = ? WHERE id = ?", [hash, org.id, userId]);
  } else {
    const [ins] = await db.query(
      "INSERT INTO users (organization_id, email, password_hash, first_name, last_name, status) VALUES (?, ?, ?, ?, ?, 'active')",
      [org.id, email.trim().toLowerCase(), hash, firstName, lastName]
    );
    userId = ins.insertId;
  }
  const [roles] = await db.query("SELECT id FROM roles WHERE name IN ('ORG_ADMIN', 'HR_ADMIN')");
  for (const r of roles) await db.query('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, r.id]);
  await passwordVault.record(db, userId, password, { temporary: !keep });

  console.log(`${existing ? 'Updated' : 'Created'} admin ${email} (organisation ${org.id})${keep ? '' : ': must create a new password at first sign-in'}.`);
}

main()
  .then(() => process.exit(0))
  .catch(err => { console.error('Failed:', err.message); process.exit(1); });
