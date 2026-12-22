import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeBall, describeDismissal, markOf } from '../src/match/describe-ball.js';
import { BATTER, BOUNDARY, shotLine } from '../src/match/ground-geometry.js';

const ball = { runsBat: 0, extras: 0, extraType: null, wicket: null, shot: null };

test('balls are described from their facts', () => {
  assert.equal(describeBall(ball), 'No run');
  assert.equal(describeBall({ ...ball, runsBat: 4, shot: { name: 'cover drive' } }), 'Cover drive for four');
  assert.equal(describeBall({ ...ball, shot: { name: 'pull' } }), 'Pull, no run');
  assert.equal(describeBall({ ...ball, extras: 1, extraType: 'wide' }), 'Wide');
  const wicket = { kind: 'caught', player: 'Joel Tharakan', fielder: 'Harsh Reddy' };
  assert.equal(describeBall({ ...ball, wicket }), 'Tharakan is caught by Reddy');
  assert.equal(markOf({ ...ball, wicket }), 'W');
});

test('dismissals read like a scorecard', () => {
  assert.equal(describeDismissal(null), 'not out');
  assert.equal(
    describeDismissal({ kind: 'caught', bowler: 'Manish Goud', fielder: 'Harsh Reddy' }),
    'c Reddy b Goud',
  );
});

test('a four reaches the rope in every direction, a six clears it, a single does not', () => {
  const fromMiddle = ({ x, y }) => Math.hypot(x, y);
  for (let angle = -180; angle < 180; angle += 15) {
    assert.ok(Math.abs(fromMiddle(shotLine({ angle, distance: 70 })) - BOUNDARY) < 0.001);
    assert.ok(fromMiddle(shotLine({ angle, distance: 90 })) > BOUNDARY);
    assert.ok(fromMiddle(shotLine({ angle, distance: 40 })) < BOUNDARY);
  }
  const straight = shotLine({ angle: 0, distance: 50 });
  assert.ok(straight.y < BATTER.y, 'straight goes up the screen');
  assert.ok(shotLine({ angle: 90, distance: 50 }).x > 0, 'positive angles go right');
});
