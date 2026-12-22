// Two guards that run before a route:
//   requireUser   who are you?            otherwise 401
//   requireAdmin  are you allowed to?     otherwise 403
import { HttpError } from '../lib/http-error.js';
import { readToken } from './tokens.js';
import { findUserById } from './users.js';

export function createAuthMiddleware({ db, jwtSecret }) {
  async function requireUser(req, res, next) {
    const [scheme, token] = (req.get('Authorization') ?? '').split(' ');
    const userId = scheme.toLowerCase() === 'bearer' && token ? readToken(token, jwtSecret) : null;

    // The role comes from the database on every request, not from the token,
    // so removing someone's admin role takes effect immediately.
    const user = userId ? await findUserById(db, userId) : null;
    if (!user) throw new HttpError(401, 'Please log in');

    req.user = user;
    next();
  }

  function checkAdmin(req, res, next) {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Admins only');
    next();
  }

  return { requireUser, requireAdmin: [requireUser, checkAdmin] };
}
