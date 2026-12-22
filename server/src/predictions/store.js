// All SQL about predictions lives here.

export const COMPUTER_ID = '00000000-0000-4000-8000-000000000001';

// Saves a prediction and answers 'saved', 'locked' or 'duplicate'.
//
// The check that the over has not started is inside the same statement that
// saves the prediction. Checking first and saving afterwards would leave a gap
// in which the first ball could be bowled.
export async function savePrediction(db, { userId, matchId, round, innings, over, bucket }) {
  const { rows } = await db.query(
    `WITH started AS (
       SELECT 1 FROM balls
       WHERE match_id = $2 AND round = $3
         AND (innings > $4 OR (innings = $4 AND over >= $5))
       LIMIT 1
     ), saved AS (
       INSERT INTO predictions (user_id, match_id, round, innings, over, bucket)
       SELECT $1::uuid, $2::text, $3::int, $4::smallint, $5::smallint, $6::text
       WHERE NOT EXISTS (SELECT 1 FROM started)
       ON CONFLICT DO NOTHING
       RETURNING 1
     )
     SELECT EXISTS (SELECT 1 FROM saved) AS saved, EXISTS (SELECT 1 FROM started) AS locked`,
    [userId, matchId, round, innings, over, bucket],
  );
  if (rows[0].saved) return 'saved';
  return rows[0].locked ? 'locked' : 'duplicate';
}

export async function findPredictions(db, { userId, matchId, round }) {
  const { rows } = await db.query(
    `SELECT round, innings, over, bucket, settled, actual_runs, points
     FROM predictions
     WHERE user_id = $1 AND match_id = $2 AND round >= $3
     ORDER BY round, innings, over`,
    [userId, matchId, round],
  );
  return rows.map(({ actual_runs: actualRuns, ...row }) => ({ ...row, actualRuns }));
}

export async function findUnsettledOvers(db, matchId) {
  const { rows } = await db.query(
    `SELECT DISTINCT round, innings, over FROM predictions
     WHERE match_id = $1 AND NOT settled`,
    [matchId],
  );
  return rows;
}

// `points` says what each bucket earned, for example { '0-5': 3, '6-10': 10, '11+': 3 }.
// "NOT settled" makes this safe to run twice: points can never be given again.
export async function settleOver(db, matchId, { round, innings, over }, runs, points) {
  await db.query(
    `UPDATE predictions
     SET settled = true, actual_runs = $5, points = ($6::jsonb ->> bucket)::smallint
     WHERE match_id = $1 AND round = $2 AND innings = $3 AND over = $4 AND NOT settled`,
    [matchId, round, innings, over, runs, JSON.stringify(points)],
  );
}

// Leave out `round` for all-time totals. The computer plays every over of every
// match, so it would always lead that table and is left out of it.
export async function findLeaderboard(db, { matchId, round = null, limit = 100 }) {
  const { rows } = await db.query(
    `SELECT rank() OVER (ORDER BY coalesce(sum(p.points), 0) DESC)::int AS rank,
            u.id AS "userId",
            u.name,
            coalesce(sum(p.points), 0)::int AS points,
            count(p.points)::int AS overs,
            count(*) FILTER (WHERE p.points = 10)::int AS exact,
            u.id = $3 AS "isComputer"
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
       AND (p.round = $2 OR ($2::int IS NULL AND u.id <> $3))
     GROUP BY u.id
     ORDER BY points DESC, exact DESC, min(p.created_at)
     LIMIT $4`,
    [matchId, round, COMPUTER_ID, limit],
  );
  return rows;
}

export async function deleteOldComputerPredictions(db, matchId, beforeRound) {
  await db.query(
    'DELETE FROM predictions WHERE user_id = $1 AND match_id = $2 AND round < $3',
    [COMPUTER_ID, matchId, beforeRound],
  );
}
