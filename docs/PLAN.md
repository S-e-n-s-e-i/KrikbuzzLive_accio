# Build plan

Each module ends with passing tests and something that works on the live link, because mandatory items only count there.

**Deadline: treat it as 26 December, 11:59 PM IST.** The [official rules](https://acciojob.com/aiopen/rules) say so, and that late submissions are not scored. The dashboard says 27 December. The live link must then stay up until 31 January.

| # | Module | Covers | Points | Target day |
| --- | --- | --- | --- | --- |
| 1 | Base project, accounts, roles | M1 | 10 | Done |
| 2 | Match engine and ball simulator | M2 | 12 | Done |
| 3 | WebSocket hub, reconnect replay, deployment | M3 | 20 | Done, live |
| 4 | Visual design and the live match screen | M7 | part of 15 | Done |
| 5 | Predictions and leaderboard | M4 | 15 | Done |
| 6 | Fan chat, rate limit, moderation | M5 | 10 | Done |
| 7 | AI commentary, Ask the match, innings summary | M6, G2 | 18 | Done |
| 8 | Offline scorecard, wicket notifications, voice | Bonus | up to 30 | Done |
| 9 | Two instances with Redis | G1 | part of 15 | Done |
|  | Polish, full test on the live link, **submit by evening** |  |  | 26 Dec |

## Architecture

```
Browser (React) ── HTTP ──▶ Express API ──▶ Postgres
        └───── WebSocket ──▶ Hub ◀── Match runner (bowls and saves each ball)
                                      └──▶ AI worker (never in the ball's path)

With two servers:   Server A ◀── Redis pub/sub ──▶ Server B      (both use the same Postgres)
```

One Node service serves the API, the WebSocket and the web app, so there is one link to open and one thing to deploy.

## What makes it stand out

Most entries will meet the same checklist, so these choices are about what a judge sees and remembers. They come from what fans say about today's cricket apps: full-screen adverts at the moment a wicket falls, crowded home screens, lagging scores and too many notifications.

1. **The ground is the screen.** Every ball draws its real path across a cricket field, with the score on the outfield. Most score apps show a list.
2. **"You missed 14 balls."** When a fan returns, the missed balls play back quickly on the ground, then the live match resumes. The brief's hardest requirement becomes something a judge can see by switching airplane mode on and off.
3. **Beat the computer.** The server plays out the rest of the match hundreds of times with our own simulator to estimate who will win. That computer also predicts every over and sits on the leaderboard, clearly labelled, for fans to beat.
4. **Answers that show their working.** "Ask the match" displays the figures behind each answer.
5. **Nothing covers the score.** No pop-ups, adverts or autoplay. A wicket gets a moment on the ground itself.
6. **Watch first, sign up later.** The match is live the second the page opens. An account is needed only to predict, chat or ask.

## Decisions that shape later modules

**Balls are saved before they are sent.** If the server crashed between the two, a fan could otherwise see a ball that no reconnecting fan would ever receive.

**`seq` never restarts.** The demo match loops forever, but `seq` keeps climbing across loops, because a client uses it to say "I have everything up to here".

**Commentary cannot be one AI call per ball.** The demo bowls every 2.5 seconds, about 34,500 balls a day, and free AI plans allow roughly 100 to 500 calls a day. One call will write lines for many ball situations, with blanks for the player names. Lines are stored and reused, and a plain template line covers any gap.

**Ask the match works out numbers with code, not AI.** The AI picks which statistic the question needs, our code computes it from stored balls, and an answer containing any number that is not in the computed data is rejected.

## Visual direction

- **Tin number plates.** The score uses hand-hung plates, like the manual boards at old Indian grounds. Only a digit that changed flips.
- **The over is the rhythm.** Six ball marks fill up in a scorer's notation: dot, 1, 4, 6, W. When the over ends, that same strip becomes the prediction buttons for the next one.
- **Colour comes from the game.** Outfield green, sightscreen white, leather red for wickets only, willow for boundaries. No gradients, glass effects or neon on black.
- **Motion means something happened.** A shot path, a plate flip, a wicket. Nothing else moves, and all of it respects the reduced-motion setting.
