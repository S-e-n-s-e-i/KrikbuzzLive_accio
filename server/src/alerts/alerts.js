// Wicket notifications, even when the app is closed.
//
// Each browser has its own notification service, run by Google, Mozilla, Apple or
// Microsoft. The browser gives us an address there, we send our message to that
// address, and the service wakes the phone.
import * as webPush from 'web-push';
import { describeDismissal, formatScore, lastName } from '../../../shared/describe-ball.js';

const MAX_ALERTS = 2000;
const SECONDS_TO_LIVE = 90; // a wicket is not news after that

// Our server sends a request to whatever address it is given, so it must only
// accept real notification services. Otherwise a stranger could aim it at
// anything, including addresses only our server can reach.
const SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^(?:[\w-]+\.)*push\.services\.mozilla\.com$/,
  /^(?:[\w-]+\.)*notify\.windows\.com$/,
  /^(?:[\w-]+\.)*push\.apple\.com$/,
];

export function isRealSubscription(subscription) {
  const { endpoint, keys } = subscription ?? {};
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  if (typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') return false;
  if (keys.p256dh.length > 200 || keys.auth.length > 100) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && SERVICES.some((service) => service.test(url.hostname));
  } catch {
    return false;
  }
}

export async function createAlerts({ db, runner, siteUrl, send = webPush.sendNotification }) {
  const { match } = runner;

  await db.query(
    `INSERT INTO server_keys (name, value) VALUES ('push', $1) ON CONFLICT DO NOTHING`,
    [JSON.stringify(webPush.generateVAPIDKeys())],
  );
  const { rows: [{ value: keys }] } = await db.query("SELECT value FROM server_keys WHERE name = 'push'");
  const vapidDetails = { subject: siteUrl, publicKey: keys.publicKey, privateKey: keys.privateKey };

  // Between two matches, a request is for the one about to start.
  const currentRound = () => {
    const state = runner.getState();
    return state.result ? state.round + 1 : state.round;
  };

  // Lasts for this match only. The demo match never stops, and nobody wants
  // wickets on their phone all night.
  async function add(subscription) {
    const { rows } = await db.query('SELECT count(*)::int AS count FROM wicket_alerts');
    if (rows[0].count >= MAX_ALERTS) return null;
    const round = currentRound();
    await db.query(
      `INSERT INTO wicket_alerts (endpoint, match_id, round, subscription) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET round = EXCLUDED.round, subscription = EXCLUDED.subscription`,
      [subscription.endpoint, match.id, round, JSON.stringify(subscription)],
    );
    return round;
  }

  const remove = (endpoint) => db.query('DELETE FROM wicket_alerts WHERE endpoint = $1', [endpoint]);

  async function notifyAll(round, message) {
    const { rows } = await db.query(
      'SELECT endpoint, subscription FROM wicket_alerts WHERE match_id = $1 AND round = $2',
      [match.id, round],
    );
    const text = JSON.stringify(message);
    await Promise.all(rows.map(async ({ endpoint, subscription }) => {
      try {
        await send(subscription, text, { vapidDetails, TTL: SECONDS_TO_LIVE, urgency: 'high', timeout: 10_000 });
      } catch (error) {
        // 404 and 410 mean the browser is gone or has said no.
        if (error.statusCode === 404 || error.statusCode === 410) await remove(endpoint);
        else console.warn('Wicket alert not delivered:', error.statusCode ?? error.message);
      }
    }));
  }

  let queue = Promise.resolve();
  function inTurn(work) {
    queue = queue.then(work).catch((error) => console.error('Wicket alerts:', error.message));
    return queue;
  }

  runner.events.on('ball', (ball, { bowledHere }) => {
    if (!bowledHere) return; // the server that bowled it sends the alerts
    const { score, round } = ball;
    if (ball.wicket) {
      const batting = runner.getState().innings.at(-1).batting;
      const message = describeWicketAlert(ball, batting);
      inTurn(() => notifyAll(round, message));
    }
    if (score.result) {
      inTurn(() => notifyAll(round, {
        title: score.result,
        body: 'The match is over, so wicket alerts are now off.',
        tag: 'wicket',
      }));
      inTurn(() => db.query('DELETE FROM wicket_alerts WHERE match_id = $1 AND round <= $2', [match.id, round]));
    }
  });

  return { publicKey: keys.publicKey, add, remove, whenIdle: () => queue };
}

function describeWicketAlert({ wicket, score }, batting) {
  const batter = batting.find(({ name }) => name === wicket.player);
  const chase = score.target !== null && !score.result
    ? ` Need ${score.runsNeeded} from ${score.ballsLeft} balls.` : '';
  return {
    title: `Wicket! ${lastName(batter.name)} ${describeDismissal(batter.out)} ${batter.runs} (${batter.balls})`,
    body: `${score.battingTeam} ${formatScore(score)} after ${score.overs} overs.${chase}`,
    tag: 'wicket',
  };
}
