// All SQL about users lives here. Values always go in as $1, $2 parameters,
// never glued into the SQL text, which is what prevents SQL injection.
import { hashPassword } from './passwords.js';

export const normaliseEmail = (email) => email.trim().toLowerCase();

// Returns the new user, or null if the email is already taken.
export async function createUser(db, { email, name, password }) {
  const { rows } = await db.query(
    `INSERT INTO users (email, name, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email, name, role`,
    [normaliseEmail(email), name.trim(), await hashPassword(password)],
  );
  return rows[0] ?? null;
}

// The only function that returns the password hash. Used by login alone.
export async function findUserForLogin(db, email) {
  const { rows } = await db.query(
    'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
    [normaliseEmail(email)],
  );
  return rows[0] ?? null;
}

export async function findUserById(db, id) {
  const { rows } = await db.query('SELECT id, email, name, role FROM users WHERE id = $1', [id]);
  return rows[0] ?? null;
}

// Runs at startup with the credentials from the environment. This is the only
// way an admin is ever created: nothing in the API can set a role.
export async function ensureAdmin(db, { email, password }) {
  await db.query(
    `INSERT INTO users (email, name, password_hash, role)
     VALUES ($1, 'Admin', $2, 'admin')
     ON CONFLICT (email) DO UPDATE
       SET role = 'admin', password_hash = EXCLUDED.password_hash`,
    [normaliseEmail(email), await hashPassword(password)],
  );
}
