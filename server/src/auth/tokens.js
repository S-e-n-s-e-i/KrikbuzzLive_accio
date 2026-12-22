// A login token (JWT) is a small signed note saying "this is user X".
// Anyone can read it, but only our server can sign it, so it cannot be forged.
import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';

export function createToken(userId, secret) {
  return jwt.sign({}, secret, { subject: userId, expiresIn: '7d', algorithm: ALGORITHM });
}

// Returns the user id, or null if the token is forged, expired or malformed.
export function readToken(token, secret) {
  try {
    return jwt.verify(token, secret, { algorithms: [ALGORITHM] }).sub ?? null;
  } catch {
    return null;
  }
}
