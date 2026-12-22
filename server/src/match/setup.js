// Connects everything that belongs to one match. The runner bowls. Everything
// else listens to it, and nothing that listens can hold it up.
import { createAlerts } from '../alerts/alerts.js';
import { createAsk } from '../ask/ask.js';
import { createBigMoments } from '../commentary/big-moments.js';
import { createCommentaryLibrary } from '../commentary/library.js';
import { createComputer } from '../predictions/computer.js';
import { createPredictionGame } from '../predictions/game.js';
import { createHub } from '../realtime/hub.js';
import { createRelay } from '../realtime/relay.js';
import { createSummaries } from '../summary/summary.js';
import { demoMatch } from './demo-match.js';
import { createMatchRunner } from './runner.js';

export async function setUpMatches({
  db, ai, relay = createRelay(), intervalMs, random, heartbeatMs, siteUrl, sendAlert,
}) {
  const match = demoMatch;
  const library = await createCommentaryLibrary({ db, ai, match });
  const runner = await createMatchRunner({
    db, match, intervalMs, random, commentate: library.commentate,
  });
  shareWithOtherServers(runner, relay);
  const hub = createHub({ runners: new Map([[match.id, runner]]), relay, heartbeatMs });
  const { broadcast, tellEveryone } = hub;
  const countFans = () => hub.countFans(match.id);

  const game = createPredictionGame({ db, runner, broadcast });
  const computer = createComputer({ db, runner, broadcast });
  const ask = createAsk({ ai, runner, computer });
  const summaries = createSummaries({ db, ai, runner, ask, tellEveryone, countFans });
  const alerts = await createAlerts({ db, runner, siteUrl, send: sendAlert });
  const bigMoments = createBigMoments({ ai, runner, tellEveryone, countFans });

  await game.catchUp();
  computer.wakeUp(); // not awaited: the match can start while it thinks

  return {
    hub,
    runner,
    features: new Map([[match.id, {
      runner, tellEveryone, game, computer, ask, summaries, library, alerts,
    }]]),
    start() {
      runner.start();
      library.start();
    },
    // Stop bowling, tell fans to reconnect, and let saving finish.
    async stop() {
      library.stop();
      await runner.stop();
      hub.close();
      await Promise.all([game, computer, summaries, bigMoments, alerts].map((part) => part.whenIdle()));
    },
  };
}

// Each server follows the same match. The one that bowls a ball passes it on, so
// the others do not have to ask the database. See realtime/relay.js.
function shareWithOtherServers(runner, relay) {
  const { id } = runner.match;
  runner.events.on('ball', (ball, { bowledHere }) => {
    if (bowledHere) relay.publish(`${id}/ball`, ball);
  });
  relay.on(`${id}/ball`, (ball) => {
    runner.takeBall(ball).catch((error) => console.error('Could not take a ball:', error.message));
  });
  // A returning fan of this server should also get the better line.
  relay.on(`${id}/message`, ({ type, seq, text }) => {
    if (type === 'commentary') runner.rememberCommentary(seq, text);
  });
}
