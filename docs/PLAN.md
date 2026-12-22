# Build plan

Each module ends with passing tests and something that works. From module 3 on, it must also work on the live link, because mandatory items only count there.

| # | Module | Covers | Points | Target day |
| --- | --- | --- | --- | --- |
| 1 | Base project, accounts, roles | M1 | 10 | 22 Dec (done) |
| 2 | Match engine and ball simulator | M2 | 12 | 23 Dec (done) |
| 3 | WebSocket hub, reconnect replay, first deployment | M3 | 20 | 23 Dec |
| 4 | Visual design and the live match screen | M7 | part of 15 | 24 Dec |
| 5 | Predictions and leaderboard | M4 | 15 | 24 Dec |
| 6 | Fan chat, rate limit, moderation | M5 | 10 | 25 Dec |
| 7 | AI commentary, Ask the match, innings summary | M6, G2 | 18 | 25 Dec |
| 8 | Offline scorecard, wicket notifications, voice | Bonus | up to 30 | 26 Dec |
| 9 | Two instances with Redis, load test, polish | G1 | part of 15 | 26 Dec |
|  | Buffer, full test on the live link, walkthrough practice |  |  | 27 Dec |

## Architecture

```
Browser (React) ── HTTP ──▶ Express API ──▶ Postgres
        └───── WebSocket ──▶ Hub ◀── Ball simulator
                                      └──▶ AI worker (never in the ball's path)
```

One Node service serves the API, the WebSocket and the web app, so there is one link to open and one thing to deploy.

## Decisions that shape later modules

**Balls are saved before they are sent.** If the server crashed between the two, a fan could otherwise see a ball that no reconnecting fan would ever receive.

**`seq` never restarts.** The demo match loops forever, but `seq` keeps climbing across loops, because a client uses it to say "I have everything up to here".

**Commentary cannot be one AI call per ball.** The demo bowls every 2.5 seconds, about 34,500 balls a day, and free AI plans allow roughly 100 to 500 calls a day. One call will write lines for many ball situations, with blanks for the player names. Lines are stored and reused, and a plain template line covers any gap.

**Ask the match works out numbers with code, not AI.** The AI picks which statistic the question needs, our code computes it from stored balls, and an answer containing any number that is not in the computed data is rejected.

## Visual direction

The screen is a cricket ground, not a list of cards.

- **The ground is the hero.** A top-down oval fills the top of the phone. Each ball draws its real path to where it was fielded, and the score sits on the outfield. This needs every ball to store a direction and distance, so module 2 records them.
- **Tin number plates.** The score uses hand-hung plates, like the manual boards at old Indian grounds. Only a digit that changed flips.
- **The over is the rhythm.** Six ball marks fill up in a scorer's notation: dot, 1, 4, 6, W. When the over ends, that same strip becomes the prediction buttons for the next one.
- **Colour comes from the game.** Outfield green, sightscreen white, leather red for wickets only, willow for boundaries. No gradients, glass effects or neon on black.
- **Motion means something happened.** A shot path, a plate flip, a wicket. Nothing else moves, and all of it respects the reduced-motion setting.
