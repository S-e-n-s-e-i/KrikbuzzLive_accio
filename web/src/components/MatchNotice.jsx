// One line under the ground that says what a returning fan is looking at.
const plural = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

export function MatchNotice({ view, onSkip, onDismiss }) {
  const { catchUp, recap, connection } = view;

  if (catchUp) {
    const done = catchUp.total - catchUp.remaining;
    return (
      <div className="notice">
        <p>Missed ball {done} of {catchUp.total}</p>
        <button type="button" onClick={onSkip}>Skip to live</button>
      </div>
    );
  }
  if (connection === 'offline' || connection === 'reconnecting') {
    return (
      <div className="notice" role="status">
        <p>
          {connection === 'offline'
            ? 'You’re offline. Every ball you miss will be waiting when you’re back.'
            : 'Lost the connection. Trying again, and you won’t miss a ball.'}
        </p>
      </div>
    );
  }
  if (recap) {
    return (
      <div className="notice" role="status">
        <p>
          While you were away: {plural(recap.balls, 'ball')}, {plural(recap.runs, 'run')},{' '}
          {recap.wickets === 0 ? 'no wickets' : plural(recap.wickets, 'wicket')}
        </p>
        <button type="button" onClick={onDismiss}>Got it</button>
      </div>
    );
  }
  return null;
}
