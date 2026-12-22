// Checks what the client sent before we trust any of it.
import { isClearlyAbusive } from '../chat/word-filter.js';
import { HttpError } from '../lib/http-error.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores everything after 72 bytes

export function parseSignup(body) {
  const { email, password } = parseLogin(body);
  const { name } = body;

  if (email.length > 254 || !EMAIL.test(email.trim())) {
    throw new HttpError(400, 'Enter a valid email address');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    throw new HttpError(400, 'Password is too long');
  }
  if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 50) {
    throw new HttpError(400, 'Name must be between 1 and 50 characters');
  }
  if (isClearlyAbusive(name)) {
    throw new HttpError(400, 'Choose a different name. Other fans will see it');
  }
  return { email, password, name }; // nothing else in the body, such as "role", gets through
}

export function parseLogin(body) {
  const { email, password } = body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new HttpError(400, 'Email and password are required');
  }
  return { email, password };
}
