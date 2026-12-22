// Passwords are never stored. We store a bcrypt hash: a one-way scramble that
// is deliberately slow and includes a random salt, so a stolen database cannot
// be turned back into passwords quickly.
import bcrypt from 'bcrypt';

const COST = 10; // each step up doubles the work

export const hashPassword = (password) => bcrypt.hash(password, COST);

// A real hash of a password nobody has. See verifyPassword.
const dummyHash = await hashPassword(crypto.randomUUID());

// When the email does not exist there is no hash to compare with. We compare
// with the dummy anyway, so both cases take the same time and an attacker
// cannot find out which emails are registered by timing the answers.
export async function verifyPassword(password, hash) {
  const matches = await bcrypt.compare(password, hash ?? dummyHash);
  return matches && hash !== undefined;
}
