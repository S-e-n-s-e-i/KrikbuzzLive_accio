// All SQL about matches and balls lives here.

export async function saveMatch(db, { id, title }) {
  await db.query(
    `INSERT INTO matches (id, title) VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title`,
    [id, title],
  );
}

// Returns the saved ball, or null if this seq is already taken, which means
// another copy of the server bowled it first.
export async function insertBall(db, matchId, seq, ball, score) {
  const { rows } = await db.query(
    `INSERT INTO balls (match_id, seq, round, innings, over, ball, batter, non_striker,
                        bowler, runs_bat, extras, extra_type, wicket, shot, score)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (match_id, seq) DO NOTHING
     RETURNING *`,
    [
      matchId, seq, ball.round, ball.innings, ball.over, ball.ball, ball.batter, ball.nonStriker,
      ball.bowler, ball.runsBat, ball.extras, ball.extraType, ball.wicket, ball.shot, score,
    ],
  );
  return rows[0] ? toBall(rows[0]) : null;
}

export async function findBallsSince(db, matchId, since) {
  const { rows } = await db.query(
    'SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq',
    [matchId, since],
  );
  return rows.map(toBall);
}

export async function findLatestRound(db, matchId) {
  const { rows } = await db.query(
    `SELECT * FROM balls
     WHERE match_id = $1
       AND round = (SELECT round FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1)
     ORDER BY seq`,
    [matchId],
  );
  return rows.map(toBall);
}

export async function deleteRoundsBefore(db, matchId, round) {
  await db.query('DELETE FROM balls WHERE match_id = $1 AND round < $2', [matchId, round]);
}

// The one place a ball gets its public shape. Live balls and replayed balls
// both come through here, so a fan cannot tell them apart.
function toBall(row) {
  return {
    type: 'ball',
    matchId: row.match_id,
    seq: row.seq,
    round: row.round,
    innings: row.innings,
    over: row.over,
    ball: row.ball,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runs: row.runs_bat + row.extras,
    runsBat: row.runs_bat,
    extras: row.extras,
    extraType: row.extra_type,
    wicket: row.wicket,
    shot: row.shot,
    score: row.score,
    commentary: row.commentary,
    bowledAt: row.bowled_at,
  };
}
