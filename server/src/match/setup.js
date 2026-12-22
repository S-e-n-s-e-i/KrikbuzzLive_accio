// Connects everything that belongs to one match. The runner bowls; the hub, the
// prediction game and the computer listen to it.
import { demoMatch } from './demo-match.js';
import { createMatchRunner } from './runner.js';
import { createComputer } from '../predictions/computer.js';
import { createPredictionGame } from '../predictions/game.js';
import { createHub } from '../realtime/hub.js';

export async function setUpMatches({ db, intervalMs, random, heartbeatMs }) {
  const runner = await createMatchRunner({ db, match: demoMatch, intervalMs, random });
  const hub = createHub({ runners: new Map([[demoMatch.id, runner]]), heartbeatMs });
  const { broadcast } = hub;
  const game = createPredictionGame({ db, runner, broadcast });
  const computer = createComputer({ db, runner, broadcast });

  await game.catchUp();
  computer.wakeUp(); // not awaited: the match can start while it thinks

  return {
    hub,
    runner,
    features: new Map([[demoMatch.id, { runner, game, computer, broadcast }]]),
    // Stop bowling, tell fans to reconnect, and let saving finish.
    async stop() {
      await runner.stop();
      hub.close();
      await Promise.all([game.whenIdle(), computer.whenIdle()]);
    },
  };
}
