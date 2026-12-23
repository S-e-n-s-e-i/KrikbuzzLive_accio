import { describeMoment } from '../match/moment.js';

// Text only a screen reader speaks. Silent while the Listen button is on, so that
// two voices do not say the same thing.
export function Announcer({ ball, isSilent }) {
  return <p className="sr-only" aria-live="polite">{ball && !isSilent ? describeMoment(ball) : ''}</p>;
}
