// What to say about a ball, or nothing. A ball comes every 2.5 seconds, too fast
// to talk about each one, so only wickets, boundaries and the end of an over count.
export function describeMoment(ball) {
  const { score } = ball;
  const isOverEnd = score.legalBalls % 6 === 0 && !['wide', 'no-ball'].includes(ball.extraType);
  const parts = [];

  const call = ball.wicket ? 'Out!' : { 4: 'Four!', 6: 'Six!' }[ball.runsBat];
  if (call) parts.push(call, ball.commentary);
  if (isOverEnd) parts.push(`End of over ${ball.over + 1}.`);
  if (parts.length === 0) return '';
  parts.push(`${score.battingTeam}, ${score.runs} for ${score.wickets}.`);
  if (score.result) parts.push(`${score.result}.`);
  return parts.join(' ');
}
