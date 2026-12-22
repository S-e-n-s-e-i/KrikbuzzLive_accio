// Lets two or more copies of the server tell each other what happened.
//
// A fan is connected to one copy only. If you chat on server A, a fan on server B
// would never see it. So every server says its news on a shared Redis channel and
// listens to the others. Think of two commentary boxes joined by a phone line.
//
// Redis forgets a message once it is delivered, and nobody gets a message sent
// while they were cut off. That is fine here, because nothing depends on it:
// balls and chat are already saved in Postgres.
import { randomUUID } from 'node:crypto';
import { createClient } from '@redis/client';

const CHANNEL = 'krikbuzz';

// `send` hands a text to every server. Tests use this without Redis.
export function createRelay(send = () => {}) {
  const serverId = randomUUID();
  const listeners = new Map(); // topic -> functions

  return {
    publish: (topic, data) => send(JSON.stringify({ from: serverId, topic, data })),
    on(topic, listener) {
      listeners.set(topic, [...(listeners.get(topic) ?? []), listener]);
    },
    receive(text) {
      const { from, topic, data } = JSON.parse(text);
      if (from === serverId) return; // our own words coming back
      for (const listener of listeners.get(topic) ?? []) listener(data, from);
    },
    close: async () => {},
  };
}

// Redis is optional. The app starts and runs without waiting for it, and the
// connection repairs itself.
export function connectRedisRelay(url) {
  // A connection that listens cannot also speak, so there are two.
  // With no connection, news is dropped and not saved up: old news helps nobody.
  const speaker = createClient({ url, disableOfflineQueue: true });
  const listener = createClient({ url });

  let isWorking = null;
  function report(works, detail) {
    if (works === isWorking) return; // say it once, not at every attempt
    isWorking = works;
    console.log(works ? 'Redis connected: sharing news with other servers' : `Redis is away: ${detail}`);
  }
  speaker.on('ready', () => report(true));
  for (const client of [speaker, listener]) {
    client.on('error', (error) => report(false, error.code ?? error.message));
    client.connect().catch(() => {});
  }

  const relay = createRelay((text) => {
    speaker.publish(CHANNEL, text).catch(() => {}); // already reported
  });
  listener.subscribe(CHANNEL, relay.receive).catch((error) => report(false, error.message));

  relay.close = async () => {
    for (const client of [speaker, listener]) client.destroy();
  };
  return relay;
}
