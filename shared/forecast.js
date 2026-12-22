// The team that won most of the simulated games, and how often.
export function favouriteOf(forecast) {
  const [name, wins] = Object.entries(forecast.wins).sort((a, b) => b[1] - a[1])[0];
  return { name, percent: Math.round((wins / forecast.games) * 100) };
}
