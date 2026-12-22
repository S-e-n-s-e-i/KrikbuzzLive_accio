// Passwords are never stored. We store a bcrypt hash: a one-way scramble that
// is deliberately slow and includes a random salt, so a stolen database cannot
// be turned back into passwords quickly.
import bcrypt from 'bcrypt';

const COST = 10; // each step up doubles the work

// Hashing is the heaviest thing this server does. Left alone, Node runs four at
// once, and on a small server a rush of sign-ups then delays the live match.
// Taking turns always leaves room for a ball. The price is that a rush of
// sign-ups waits in line.
let queue = Promise.resolve();
function takeTurns(work) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export const hashPassword = (password) => takeTurns(() => bcrypt.hash(password, COST));

// A real hash of a password nobody has. See verifyPassword.
const dummyHash = await hashPassword(crypto.randomUUID());

// When the email does not exist there is no hash to compare with. We compare
// with the dummy anyway, so both cases take the same time and an attacker
// cannot find out which emails are registered by timing the answers.
export async function verifyPassword(password, hash) {
  const matches = await takeTurns(() => bcrypt.compare(password, hash ?? dummyHash));
  return matches && hash !== undefined;
}
