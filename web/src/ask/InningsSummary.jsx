export function InningsSummary({ summary, round, score }) {
  if (!summary) return null;
  // While missed balls are being replayed, do not give away how it ends.
  const isAhead = summary.round > round
    || (summary.round === round && score && score.innings === summary.innings && !score.inningsOver);
  if (isAhead) return null;
  const when = summary.round === round ? `End of innings ${summary.innings}` : 'The match before this one';

  return (
    <section className="innings-summary" aria-label="Innings summary">
      <p className="innings-when">{when}</p>
      <h3>{summary.title}</h3>
      <p>{summary.summary}</p>
      <ul>{summary.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>
      {summary.writtenBy === 'ai' && (
        <p className="hint">Written by AI from the scorecard. Every number was checked.</p>
      )}
    </section>
  );
}
