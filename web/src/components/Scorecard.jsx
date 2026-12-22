import { useState } from 'react';
import { scorecardOf } from '../../../shared/rules.js';
import { describeDismissal, formatScore } from '../../../shared/describe-ball.js';
import { Forecast } from '../predictions/Forecast.jsx';

export function Scorecard({ state, forecast }) {
  const card = scorecardOf(state);
  // null means "follow the match", so the card moves on when the innings does.
  const [chosen, setChosen] = useState(null);
  const index = chosen !== null && chosen < card.length ? chosen : card.length - 1;
  const innings = card[index];

  return (
    <div className="scorecard">
      {forecast && <Forecast forecast={forecast} />}
      {card.length > 1 && (
        <div className="switch-pair" role="group" aria-label="Choose innings">
          {card.map((entry, position) => (
            <button
              type="button"
              key={entry.battingTeam}
              aria-pressed={position === index}
              onClick={() => setChosen(position === card.length - 1 ? null : position)}
            >
              {entry.battingTeam} <b>{formatScore(entry)}</b>
            </button>
          ))}
        </div>
      )}
      <Batting innings={innings} />
      <Bowling innings={innings} />
      <FallOfWickets innings={innings} />
    </div>
  );
}

function Batting({ innings }) {
  const extras = Object.values(innings.extras).reduce((sum, runs) => sum + runs, 0);
  const { wide, 'no-ball': noBall, bye, 'leg-bye': legBye } = innings.extras;
  return (
    <table>
      <caption>{innings.battingTeam} batting</caption>
      <thead>
        <tr>
          <th scope="col">Batter</th>
          <th scope="col"><abbr title="Runs">R</abbr></th>
          <th scope="col"><abbr title="Balls faced">B</abbr></th>
          <th scope="col"><abbr title="Fours">4s</abbr></th>
          <th scope="col"><abbr title="Sixes">6s</abbr></th>
          <th scope="col"><abbr title="Strike rate: runs per 100 balls">SR</abbr></th>
        </tr>
      </thead>
      <tbody>
        {innings.batting.map((batter) => (
          <tr key={batter.name} className={batter.out ? '' : 'not-out'}>
            <th scope="row">
              {batter.name}
              <span className="dismissal">{describeDismissal(batter.out)}</span>
            </th>
            <td className="main-number">{batter.runs}</td>
            <td>{batter.balls}</td>
            <td>{batter.fours}</td>
            <td>{batter.sixes}</td>
            <td>{batter.strikeRate.toFixed(1)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">
            Extras
            <span className="dismissal">wd {wide}, nb {noBall}, b {bye}, lb {legBye}</span>
          </th>
          <td className="main-number">{extras}</td>
          <td colSpan="4" />
        </tr>
        <tr className="total">
          <th scope="row">Total</th>
          <td className="main-number">{innings.runs}</td>
          <td colSpan="4">{innings.wickets} wickets, {innings.overs} overs</td>
        </tr>
      </tfoot>
    </table>
  );
}

function Bowling({ innings }) {
  if (innings.bowling.length === 0) return null;
  return (
    <table>
      <caption>{innings.bowlingTeam} bowling</caption>
      <thead>
        <tr>
          <th scope="col">Bowler</th>
          <th scope="col"><abbr title="Overs">O</abbr></th>
          <th scope="col"><abbr title="Maidens: overs with no runs">M</abbr></th>
          <th scope="col"><abbr title="Runs given away">R</abbr></th>
          <th scope="col"><abbr title="Wickets">W</abbr></th>
          <th scope="col"><abbr title="Economy: runs per over">Econ</abbr></th>
        </tr>
      </thead>
      <tbody>
        {innings.bowling.map((bowler) => (
          <tr key={bowler.name}>
            <th scope="row">{bowler.name}</th>
            <td>{bowler.overs}</td>
            <td>{bowler.maidens}</td>
            <td>{bowler.runs}</td>
            <td className="main-number">{bowler.wickets}</td>
            <td>{bowler.economy.toFixed(1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FallOfWickets({ innings }) {
  if (innings.fallOfWickets.length === 0) return null;
  return (
    <div className="fall">
      <h3>Fall of wickets</h3>
      <ol>
        {innings.fallOfWickets.map((wicket) => (
          <li key={wicket.wickets}>
            <b>{wicket.wickets}/{wicket.runs}</b> {wicket.player}, {wicket.overs} overs
          </li>
        ))}
      </ol>
    </div>
  );
}
