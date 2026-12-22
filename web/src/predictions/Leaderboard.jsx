import { useEffect, useState } from 'react';
import { callApi } from '../api.js';

export function Leaderboard({ live, round, userId }) {
  const [scope, setScope] = useState('match');
  const [allTime, setAllTime] = useState(null);
  const [error, setError] = useState(null);

  // Asked again whenever a live table arrives, because that means an over ended.
  useEffect(() => {
    if (scope !== 'all') return;
    callApi('/matches/demo/leaderboard')
      .then(({ leaderboard }) => { setAllTime(leaderboard); setError(null); })
      .catch((cause) => setError(cause.message));
  }, [scope, live]);

  // A table from the previous match is not this match's table.
  const isCurrent = live && (live.round === undefined || live.round === round);
  const rows = scope === 'match' ? (isCurrent ? live.leaderboard : []) : allTime;

  return (
    <div className="leaderboard">
      <div className="switch-pair" role="group" aria-label="Which points to show">
        <button type="button" aria-pressed={scope === 'match'} onClick={() => setScope('match')}>
          This match
        </button>
        <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
          All time
        </button>
      </div>
      {error && scope === 'all' && <p className="form-error" role="alert">{error}</p>}
      {rows === null && !error && <p className="empty" role="status">Adding up the points</p>}
      {rows?.length === 0 && (
        <p className="empty">No points yet. Predict the next over above to get on the board.</p>
      )}
      {rows?.length > 0 && <Table rows={rows} userId={userId} />}
      <p className="hint">
        10 points for the right answer, 3 for the one next to it.
        {scope === 'match' && ' The computer plays out each over 200 times before it picks.'}
      </p>
    </div>
  );
}

function Table({ rows, userId }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Fan</th>
          <th scope="col">Overs</th>
          <th scope="col">Exact</th>
          <th scope="col">Points</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.userId} className={row.userId === userId ? 'me' : ''}>
            <th scope="row">
              <span className="rank">{row.rank}</span> {row.name}
              {row.userId === userId && <span className="tag">You</span>}
              {row.isComputer && <span className="tag">Not a person</span>}
            </th>
            <td>{row.overs}</td>
            <td>{row.exact}</td>
            <td className="main-number">{row.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
