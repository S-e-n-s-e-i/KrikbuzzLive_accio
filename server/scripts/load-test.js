// Copies the judges' realtime test against any running server:
//
//   npm run load-test                                  your own computer
//   npm run load-test -- https://your-app.onrender.com 50 60
//                        address                       fans  seconds
//
// With two addresses, separated by a comma, half of the fans go to each server,
// and those who lose their connection come back to the other one.
//
// Fans connect and count balls. A third of the way in, half of them lose their
// connection. Later they come back with their last seq. At the end, every fan
// must have every ball exactly once, in order.
import { WebSocket } from 'ws';

const [address = 'http://localhost:3000', fanCount = '50', seconds = '30'] = process.argv.slice(2);
const servers = address.split(',').map((one) => one.replace(/^http/, 'ws').replace(/\/$/, ''));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const arrivals = new Map(); // seq -> when each connected fan received it live

class Fan {
  seqs = [];

  constructor(number) {
    this.nextServer = number;
  }

  connect() {
    const lastSeq = this.seqs.at(-1);
    const since = lastSeq === undefined ? '' : `&since=${lastSeq}`;
    const wsUrl = servers[this.nextServer % servers.length];
    this.nextServer += 1;
    this.socket = new WebSocket(`${wsUrl}/ws?matchId=demo${since}`);
    // Balls missed while away arrive in one burst. They are checked for order,
    // but are not counted as live arrivals.
    this.liveFrom = Infinity;
    this.socket.on('message', (data) => {
      const { type, seq } = JSON.parse(data);
      if (type !== 'ball') return;
      this.seqs.push(seq);
      if (Date.now() < this.liveFrom) return;
      if (!arrivals.has(seq)) arrivals.set(seq, []);
      arrivals.get(seq).push(Date.now());
    });
    return new Promise((resolve, reject) => {
      this.socket.on('open', () => {
        this.liveFrom = Date.now() + (since ? 1000 : 0);
        resolve();
      });
      this.socket.on('error', reject);
    });
  }
}

const fans = Array.from({ length: Number(fanCount) }, (_, number) => new Fan(number));
console.log(`Connecting ${fans.length} fans to ${servers.join(' and ')} for ${seconds} seconds`);
await Promise.all(fans.map((fan) => fan.connect()));

const third = (Number(seconds) * 1000) / 3;
await wait(third);
const unlucky = fans.slice(0, Math.floor(fans.length / 2));
unlucky.forEach((fan) => fan.socket.terminate());
console.log(`${unlucky.length} fans lost their connection`);
await wait(third);
await Promise.all(unlucky.map((fan) => fan.connect()));
console.log(`${unlucky.length} fans came back`);
await wait(third);
fans.forEach((fan) => fan.socket.terminate());

// The last ball may have been cut off halfway through delivery, so stop before it.
const lastSeq = Math.min(...fans.map((fan) => fan.seqs.at(-1) ?? 0));
const firstSeq = Math.max(...fans.map((fan) => fan.seqs[0] ?? 0));
const expected = lastSeq - firstSeq + 1;
const incomplete = fans.filter((fan) => {
  const seqs = fan.seqs.filter((seq) => seq >= firstSeq && seq <= lastSeq);
  return seqs.length !== expected || seqs.some((seq, index) => seq !== firstSeq + index);
});

const spreads = [...arrivals]
  .filter(([seq]) => seq >= firstSeq && seq <= lastSeq)
  .map(([, times]) => Math.max(...times) - Math.min(...times));
const firstArrivals = [...arrivals.values()].map((times) => Math.min(...times)).sort((a, b) => a - b);
const gaps = firstArrivals.slice(1).map((time, index) => time - firstArrivals[index]);

const slowest = Math.max(...spreads);
const longestGap = Math.max(...gaps);
const passed = expected > 0 && incomplete.length === 0 && slowest < 1000 && longestGap <= 3000;

console.log(`
Balls bowled                          ${expected}
Fans with every ball, in order        ${fans.length - incomplete.length} of ${fans.length}
First to last fan, slowest ball       ${slowest} ms (must be under 1000)
Longest wait between two balls        ${longestGap} ms (must be 3000 or less)
${passed ? 'PASSED' : 'FAILED'}`);
process.exit(passed ? 0 : 1);
