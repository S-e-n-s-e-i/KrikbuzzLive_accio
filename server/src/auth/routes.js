import { Router } from 'express';
import { HttpError } from '../lib/http-error.js';
import { createRateLimiter } from '../lib/rate-limiter.js';
import { verifyPassword } from './passwords.js';
import { createToken } from './tokens.js';
import { createUser, findUserForLogin, normaliseEmail } from './users.js';
import { parseLogin, parseSignup } from './validation.js';

export function createAuthRouter({ db, auth, jwtSecret, relay }) {
  const router = Router();
  const failedLogins = createRateLimiter({
    limit: 10, windowMs: 15 * 60 * 1000, name: 'login', relay,
  });

  function stopIfTooManyFailures(key) {
    const waitMs = failedLogins.retryAfterMs(key);
    if (waitMs > 0) {
      throw new HttpError(429, 'Too many failed logins. Try again later', {
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      });
    }
  }

  router.post('/signup', async (req, res) => {
    const user = await createUser(db, parseSignup(req.body));
    if (!user) throw new HttpError(409, 'An account with this email already exists');
    res.status(201).json({ token: createToken(user.id, jwtSecret), user });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = parseLogin(req.body);
    const limiterKey = `${req.ip} ${normaliseEmail(email)}`;
    stopIfTooManyFailures(limiterKey);

    const found = await findUserForLogin(db, email);
    const passwordIsCorrect = await verifyPassword(password, found?.password_hash);

    // Checked again because hundreds of guesses sent at the same instant would
    // all have passed the first check before any of them had failed.
    stopIfTooManyFailures(limiterKey);

    if (!passwordIsCorrect) {
      failedLogins.record(limiterKey);
      // The same message for both cases, so it does not reveal which was wrong.
      throw new HttpError(401, 'Wrong email or password');
    }
    failedLogins.reset(limiterKey);

    const { password_hash, ...user } = found; // the hash never leaves the server
    res.json({ token: createToken(user.id, jwtSecret), user });
  });

  // The web app calls this on load to find out if its saved token still works.
  router.get('/me', auth.requireUser, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
