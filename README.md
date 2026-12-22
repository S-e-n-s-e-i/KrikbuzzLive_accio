# Krikbuzz Live

A real-time cricket match centre: ball-by-ball scores, over predictions, fan chat and an AI you can ask about the match.

**Live:** https://krikbuzz-live-j32u.onrender.com

**Status:** accounts, the always-live demo match, realtime updates, the live match screen, predictions, the leaderboard and fan chat are done. See [docs/PLAN.md](docs/PLAN.md) for what comes next.

## Run it

Needs Node 22 or newer. No database install is required for development.

```
npm install
npm run dev
```

Open http://localhost:3000. The API and the web app run together, and the page updates as you edit `web/`. Data is kept in `.data/`. To change any setting, copy `.env.example` to `.env`. For AI features, put a free Gemini key in it as `GEMINI_API_KEY`, then run `npm run check-ai` to see it judge some messages.

```
npm test
```

Tests start the real server against an in-memory Postgres and call it over HTTP and WebSocket.

```
npm run load-test -- https://your-app.onrender.com 50 60
```

This connects 50 fans for 60 seconds, cuts off half of them partway, reconnects them, and checks that everyone received every ball once, in order, within a second. Without an address it tests your own computer.

To put it online, see [docs/DEPLOY.md](docs/DEPLOY.md). For where AI was used, see [docs/AI-USAGE.md](docs/AI-USAGE.md).

## Where things are

| Folder | What it holds |
| --- | --- |
| `server/` | API, WebSocket hub, match runner and simulator |
| `web/` | The React app |
| `shared/` | The scoring rules, used by both the server and the browser |

## API

Send JSON. Routes marked "logged in" need an `Authorization: Bearer <token>` header. Errors always look like `{ "error": "message" }`.

| Route | Who | Answer |
| --- | --- | --- |
| `GET /api/health` | anyone | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email, password, name}` | anyone | 201 `{ token, user }`, 409 if the email is taken |
| `POST /api/auth/login` `{email, password}` | anyone | `{ token, user }`, 401 if wrong, 429 after 10 failures in 15 minutes |
| `GET /api/auth/me` | logged in | `{ user }` |
| `GET /api/matches` | anyone | `{ matches: [...] }`, each with its live score |
| `GET /api/matches/:id` | anyone | `{ match }` |
| `GET /api/matches/:id/balls?since=<seq>` | anyone | `{ balls: [...] }`, every stored ball after `seq`, in order |
| `GET /api/matches/:id/scorecard` | anyone | batting, bowling, extras and fall of wickets for each innings |
| `POST /api/matches/:id/predictions` `{innings, over, bucket}` | logged in | 201 `{ prediction }`, 409 if the over has started or you already predicted it |
| `GET /api/matches/:id/predictions` | logged in | your predictions in this match, and the computer's for overs you have predicted or that have started |
| `GET /api/matches/:id/leaderboard` | anyone | `{ leaderboard: [...] }`, all-time totals. Add `?scope=match` for the match being played |
| `GET /api/matches/:id/chat` | anyone | `{ messages: [...] }`, the latest 50, oldest first |
| `POST /api/matches/:id/chat` `{text}` | logged in | 201 `{ message }`, 422 if abusive, 429 after 5 messages in 10 seconds |
| `DELETE /api/matches/:id/chat/:messageId` | admin | removes a message for everyone |
| `POST /api/matches/:id/simulate` `{balls?, outcome?}` | admin | bowls 1 to 30 extra balls now, optionally forcing an outcome such as `"wicket"` |

### Predictions

`bucket` is `"0-5"`, `"6-10"` or `"11+"`. `over` counts from 0, like the `over` in a ball, so while balls show `"over": 3` you can predict over `4` or later. The right bucket earns 10 points, the one next to it 3. If an innings ends partway through an over, the runs made so far count. If the over is never bowled, nobody gets points.

### Realtime

Connect to `/ws?matchId=<id>&since=<seq>`. You receive every ball after `seq`, in order, and then each new ball as it is bowled. Leave out `since` to get only new balls. No login is needed to watch.

Every message is JSON with a `type`. Balls have `"type": "ball"`. `chat` carries a new message, `chat-removed` the id of a deleted one, and `audience` the number of fans watching. `leaderboard` arrives when an over ends, and `forecast` when an over ends or a wicket falls. Ignore types you do not know, because more will be added. An unknown match is refused with 404, and a bad `since` with 400.

### A ball

`over` counts completed overs, as in "12.3", so the first over is `0`. `ball` is 1 to 6, and a wide or no-ball shares its number with the ball that replaces it. `score` is the full scoreboard after that ball. `shot.angle` is in degrees: 0 is straight back past the bowler, and positive is clockwise seen from above. `shot.distance` is in metres, and the boundary is at 70.

## Design decisions

- **Passwords** are stored as bcrypt hashes. Login takes the same time and gives the same message whether the email or the password was wrong.
- **Roles** are read from the database on every request, not from the token, so removing an admin takes effect at once. The API cannot create admins: the only admin comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` at startup.
- **Database changes** are numbered SQL files in `server/src/db/migrations`, applied once each at startup.
- **Development and tests use PGlite**, which is Postgres compiled to run inside Node, so the same SQL runs everywhere.
- **Stored balls are the only record of a match.** Scores are always worked out from them by one function, `applyBall`, which runs both for new balls and when rebuilding after a restart.
- **The browser runs the same scoring rules as the server** (`shared/rules.js`). It receives balls and works out the scorecard itself, so the score and scorecard are always in step, and the server sends each ball only once.
- **Receiving and showing balls are separate steps in the browser.** That is what lets missed balls arrive instantly but play back at a speed a person can follow.
- **A ball is saved before anyone is told about it**, so no fan can see a ball that a reconnecting fan would miss.
- **Two servers can run the same match safely.** The database allows one ball per `seq`. The server that loses the race reloads the match and carries on, so if one server dies the other takes over.
- **Missed balls are replayed from memory**, and in the same step that adds the fan to the live list, so no ball can fall between the two.
- **Fans who are too slow or have gone silent are disconnected.** They lose nothing, because they reconnect with their last `seq`.
- **Password hashing takes turns**, so a rush of sign-ups cannot delay a live ball.
- **The database decides whether a prediction is in time.** The check for a started over and the insert are one SQL statement, so no ball can slip in between. The primary key allows one prediction per fan per over.
- **Points are given once, whatever happens.** Settling only touches predictions not settled yet, so two servers cannot pay twice, and overs missed during a crash are settled at the next start.
- **The computer opponent uses no AI model.** It plays out the next over 200 times with the match simulator and picks the bucket worth the most points. The winner forecast works the same way.
- **Chat is moderated in layers.** A word filter blocks what is abusive in any context, repeated messages reuse the last answer, and the AI judges the rest. If the AI cannot answer within 6 seconds, a message that passed the word filter is posted, because silencing every fan during an outage is worse. An admin can remove anything that slips through.
- **AI calls are rationed.** If one Gemini model is busy or out of its allowance, the next one is tried at once. The free plan is still limited, so each feature has its own daily share, messages that arrive together are judged in one call, and a model that fails is left alone for a growing time.
- **Chat messages cannot give the moderator orders.** They are sent as data, the answer must be one of a fixed list of verdicts, and anything else is ignored.
- **The demo match loops, and `seq` never restarts.** Only the current and previous playings are kept, because the match produces about 34,500 balls a day.
- **The login limiter lives in memory.** It resets on restart, and each server instance counts separately. That is acceptable for one instance and would move to Redis with several.
