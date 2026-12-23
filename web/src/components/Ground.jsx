import { currentInnings, formatOvers } from '../../../shared/rules.js';
import { bowlerToBatter, describeBall, lastName, toneOf } from '../../../shared/describe-ball.js';
import { useMotion } from '../motion.js';
import { BATTER, BOUNDARY, shotLine, shotPath } from '../match/ground-geometry.js';

const STRIPES = Array.from({ length: 14 }, (_, index) => -BOUNDARY + index * 10);

export function Ground({ state, balls, latestBall, listen }) {
  const motion = useMotion();
  const innings = currentInnings(state);
  const isFreshInnings = latestBall?.innings !== state.innings.length;
  const batterOnShow = latestBall && !isFreshInnings ? latestBall.batter : innings.striker;
  const earlierShots = balls.filter(
    (ball) => ball !== latestBall && ball.innings === state.innings.length
      && ball.batter === batterOnShow && ball.shot && !ball.wicket,
  );
  const spoken = latestBall
    ? `Ground seen from above. ${bowlerToBatter(latestBall)}: ${describeBall(latestBall)}.`
    : 'Ground seen from above. The match is about to start.';

  return (
    <div className="ground">
      <div className="ground-view">
        <svg viewBox="-80 -75 160 160" role="img" aria-label={spoken}>
          <defs>
            <clipPath id="outfield"><circle r={BOUNDARY} /></clipPath>
          </defs>
          <circle className="outfield" r={BOUNDARY} />
          <g clipPath="url(#outfield)">
            {STRIPES.filter((_, index) => index % 2 === 0).map((x) => (
              <rect key={x} className="stripe" x={x} y={-BOUNDARY} width="10" height={BOUNDARY * 2} />
            ))}
          </g>
          <circle className="inner-circle" r="30" />
          <circle className="rope" r={BOUNDARY} />
          <Pitch />

          {latestBall && !isFreshInnings && <PaintedWord key={latestBall.seq} ball={latestBall} />}
          {earlierShots.map((ball) => (
            <path key={ball.seq} className={`old-shot old-shot-${toneOf(ball)}`} d={shotPath(ball.shot, false)} />
          ))}
          {/* A new key for each ball makes React redraw it, which restarts the animation. */}
          {latestBall && !isFreshInnings && <LatestShot key={-latestBall.seq} ball={latestBall} />}
        </svg>
        {listen.canSpeak && (
          <button type="button" className="ground-button listen-button" onClick={listen.toggle}>
            {listen.isOn ? 'Stop listening' : 'Listen'}
          </button>
        )}
        {motion.canChoose && (
          <button type="button" className="ground-button motion-button" onClick={motion.toggle}>
            {motion.isOn ? 'Stop animations' : 'Play animations'}
          </button>
        )}
        <Batters innings={innings} />
        <Bowler innings={innings} latestBall={latestBall} />
      </div>
      <p className="call" key={latestBall?.seq}>
        {latestBall
          ? (
            <>
              {/* A wicket already names the batter, so the pair would only repeat it. */}
              {!latestBall.wicket && <span className="call-who">{bowlerToBatter(latestBall)} </span>}
              {describeBall(latestBall)}
            </>
          )
          : 'The first ball is on its way'}
      </p>
    </div>
  );
}

function Pitch() {
  return (
    <g>
      <rect className="pitch" x="-2.6" y="-13" width="5.2" height="26" />
      <path className="crease" d="M-2.600 -9H2.600M-2.600 9H2.600" />
      <path className="stumps" d="M-1 -10.500H1M-1 10.500H1" />
    </g>
  );
}

const WORDS = { 4: 'FOUR', 6: 'SIX' };

// Drawn before the shots, so the lines run over it as they would over paint.
function PaintedWord({ ball }) {
  const word = ball.wicket ? 'OUT' : WORDS[ball.runsBat];
  if (!word) return null;
  // On whichever half of the outfield the ball did not go to.
  const y = ball.shot && shotLine(ball.shot).y < 0 ? 47 : -32;
  return <text className="painted" y={y} textAnchor="middle">{word}</text>;
}

function LatestShot({ ball }) {
  const inTheAir = ball.runsBat === 6 || ball.wicket?.kind === 'caught';
  const end = ball.shot && shotLine(ball.shot);

  return (
    <g className={`latest latest-${toneOf(ball)}`}>
      {ball.shot && (
        <>
          {inTheAir && <path className="shadow" d={shotPath(ball.shot, false)} />}
          {/* pathLength="1" lets the CSS treat every path as length 1, so one
              animation fits a single and a six alike. */}
          <path className="shot" pathLength="1" d={shotPath(ball.shot, inTheAir)} />
          <path className="ball" pathLength="1" d={shotPath(ball.shot, inTheAir)} />
          <circle className="landing" cx={end.x} cy={end.y} r="3.2" />
        </>
      )}
      {ball.wicket && !ball.shot && <circle className="landing" cx={BATTER.x} cy={BATTER.y + 1.5} r="4.5" />}
    </g>
  );
}

function Batters({ innings }) {
  const names = [innings.striker, innings.nonStriker].filter(Boolean);
  const atCrease = innings.batting.filter((batter) => names.includes(batter.name));
  return (
    <ul className="corner corner-batters" aria-label="Batting now">
      {atCrease.map((batter) => (
        <li key={batter.name} className={batter.name === innings.striker ? 'on-strike' : ''}>
          <span className="corner-name">
            {lastName(batter.name)}
            {batter.name === innings.striker && <span className="sr-only"> on strike</span>}
          </span>
          {' '}<b>{batter.runs}</b> <span className="corner-small">({batter.balls})</span>
        </li>
      ))}
    </ul>
  );
}

function Bowler({ innings, latestBall }) {
  const name = innings.bowler ?? innings.previousBowler ?? latestBall?.bowler;
  const bowler = innings.bowling.find((entry) => entry.name === name);
  if (!bowler) return null;
  return (
    <p className="corner corner-bowler">
      <span className="sr-only">Bowling now: </span>
      <span className="corner-name">{lastName(bowler.name)}</span>{' '}
      <b>{bowler.wickets}/{bowler.runs}</b>{' '}
      <span className="corner-small">({formatOvers(bowler.legalBalls)})</span>
    </p>
  );
}
