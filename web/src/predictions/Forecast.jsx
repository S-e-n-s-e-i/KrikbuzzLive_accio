// Who will probably win, with an honest account of how we know.

export function favouriteOf(forecast) {
  const [name, wins] = Object.entries(forecast.wins).sort((a, b) => b[1] - a[1])[0];
  return { name, percent: Math.round((wins / forecast.games) * 100) };
}

export function Forecast({ forecast }) {
  const teams = Object.entries(forecast.wins);
  const { ties, games } = forecast;
  return (
    <section className="forecast" aria-label="Who will win">
      <h3>Who will win?</h3>
      <div className="forecast-bar" aria-hidden="true">
        {teams.map(([name, wins]) => <span key={name} style={{ flexGrow: wins }} />)}
      </div>
      <dl>
        {teams.map(([name, wins]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{Math.round((wins / games) * 100)}%</dd>
          </div>
        ))}
      </dl>
      <p className="hint">
        The computer played out the rest of this match {games} times from here.
        {ties > 0 && ` ${ties} ${ties === 1 ? 'was' : 'were'} tied.`}
      </p>
    </section>
  );
}
