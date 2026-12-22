// All SQL about chat lives here.

const COLUMNS = `m.id, m.user_id AS "userId", u.name, m.text, m.innings, m.overs,
                 m.created_at AS "sentAt"`;

export async function insertMessage(db, { matchId, userId, text, innings, overs }) {
  const { rows } = await db.query(
    `WITH m AS (
       INSERT INTO chat_messages (match_id, user_id, text, innings, overs)
       VALUES ($1, $2, $3, $4, $5) RETURNING *
     )
     SELECT ${COLUMNS} FROM m JOIN users u ON u.id = m.user_id`,
    [matchId, userId, text, innings, overs],
  );
  return rows[0];
}

// The latest messages, oldest first, which is how a chat is read.
export async function findRecentMessages(db, matchId, limit) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM chat_messages m JOIN users u ON u.id = m.user_id
     WHERE m.match_id = $1 ORDER BY m.id DESC LIMIT $2`,
    [matchId, limit],
  );
  return rows.reverse();
}

export async function deleteMessage(db, matchId, id) {
  const { rows } = await db.query(
    'DELETE FROM chat_messages WHERE match_id = $1 AND id = $2 RETURNING id',
    [matchId, id],
  );
  return rows.length > 0;
}
