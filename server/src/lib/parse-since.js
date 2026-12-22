import { HttpError } from './http-error.js';

const MAX_SEQ = 2_147_483_647; // the largest value the seq column can hold

// `since` is the last seq a fan already has. Used by the API and the WebSocket.
export function parseSince(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) > MAX_SEQ) {
    throw new HttpError(400, 'since must be a whole number, 0 or more');
  }
  return Number(value);
}
