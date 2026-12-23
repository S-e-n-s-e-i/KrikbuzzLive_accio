import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeMoment } from '../src/match/moment.js';

const score = { battingTeam: 'Deccan Comets', runs: 52, wickets: 2, legalBalls: 40, result: null };
const ball = {
  over: 6, runsBat: 0, extraType: null, wicket: null, commentary: 'A quiet one.', score,
};

test('Listen speaks for big moments only', () => {
  assert.equal(describeMoment(ball), '');
  assert.equal(describeMoment({ ...ball, runsBat: 1 }), '');
  assert.equal(
    describeMoment({ ...ball, runsBat: 4, commentary: 'Koya leans in and finds the gap.' }),
    'Four! Koya leans in and finds the gap. Deccan Comets, 52 for 2.',
  );
  assert.match(describeMoment({ ...ball, runsBat: 6 }), /^Six! /);
  assert.match(describeMoment({ ...ball, wicket: { kind: 'bowled' } }), /^Out! /);
});

test('Listen gives the score after each over, and the result', () => {
  const lastBall = { ...ball, score: { ...score, legalBalls: 42 } };
  assert.equal(describeMoment(lastBall), 'End of over 7. Deccan Comets, 52 for 2.');
  assert.equal(describeMoment({ ...lastBall, extraType: 'wide' }), '', 'a wide does not end an over');
  const won = { ...ball, runsBat: 4, commentary: 'Koya wins it.', score: { ...score, result: 'Deccan Comets won by 8 wickets' } };
  assert.match(describeMoment(won), /52 for 2\. Deccan Comets won by 8 wickets\.$/);
});
