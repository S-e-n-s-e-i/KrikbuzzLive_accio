import { describeBall } from '../../../shared/describe-ball.js';

// Text only a screen reader speaks. A ball every few seconds would talk without
// pause, so it speaks for wickets, boundaries and the end of an over.
export function Announcer({ ball, isCatchingUp }) {
  let text = '';
  if (ball && !isCatchingUp) {
    const { score } = ball;
    const isOverEnd = score.legalBalls % 6 === 0 && !['wide', 'no-ball'].includes(ball.extraType);
    if (ball.wicket || ball.runsBat >= 4) text = `${describeBall(ball)}. `;
    if (isOverEnd) text += `End of over ${ball.over + 1}. `;
    if (text) text += `${score.battingTeam} ${score.runs} for ${score.wickets}.`;
  }
  return <p className="sr-only" aria-live="polite">{text}</p>;
}
