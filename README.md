# Krikbuzz Live

A real-time cricket match centre: ball-by-ball scores, over predictions, fan chat and an AI you can ask about the match.

**Live:** https://krikbuzz-live-j32u.onrender.com

[![Tests](https://github.com/S-e-n-s-e-i/KrikbuzzLive_accio/actions/workflows/test.yml/badge.svg)](https://github.com/S-e-n-s-e-i/KrikbuzzLive_accio/actions/workflows/test.yml)

Everything in the brief is built, with both optional features (innings summaries, and two servers sharing one match through Redis) and all three bonus features (an app whose scorecard opens offline, wicket notifications, and voice questions).

## See the best parts in three minutes

1. **Open the live link.** The match is already on. No account is needed to watch.
2. **Switch on airplane mode for half a minute, then switch it off.** The balls you missed play back quickly on the ground, then the live match carries on.
3. **Sign up and predict the next over.** You play against the computer, which is on the leaderboard too.
4. **Open Ask** and try "Who has bowled the most dot balls?" Open the figures behind the answer. Then ask about Virat Kohli, who is not in this match, and see it refuse to invent something.
5. **Install it, then open it with no connection.** The scorecard is still there.

## Run it

Needs Node 22 or newer. No database install is required for development.

```
npm install
npm run dev
```

Open http://localhost:3000. The API and the web app run together, and the page updates as you edit `web/`. Data is kept in `.data/`. To change any setting, copy `.env.example` to `.env`. For AI features, put free keys in it as `GEMINI_API_KEY` and `GROQ_API_KEY` (either works alone, both are safer), then run `npm run check-ai` to see them at work.

```
npm test
```

Tests start the real server against an in-memory Postgres and call it over HTTP and WebSocket.

```
npm run load-test -- https://your-app.onrender.com 50 60
```

This connects 50 fans for 60 seconds, cuts off half of them partway, reconnects them, and checks that everyone received every ball once, in order, within a second. Without an address it tests your own computer. With two addresses separated by a comma, fans are spread over two servers and come back to the other one.

[GitHub runs](.github/workflows/test.yml) all of this on every push, with two servers, a real Postgres and a real Redis.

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
| `POST /api/matches/:id/ask` `{question}` | logged in | `{ answer, facts, by }`. `by` is `scorecard`, `ai`, or `nobody` when the data has no answer. 10 a minute |
| `GET /api/matches/:id/summary` | anyone | `{ summary }`, the latest finished innings with three highlights |
| `GET /api/matches/:id/wicket-alerts/key` | anyone | `{ key }`, needed by the browser to create a subscription |
| `POST /api/matches/:id/wicket-alerts` `{subscription}` | anyone | 201 `{ round }`, alerts for the match being played |
| `DELETE /api/matches/:id/wicket-alerts` `{endpoint}` | anyone | turns them off |
| `POST /api/matches/:id/simulate` `{balls?, outcome?}` | admin | bowls 1 to 30 extra balls now, optionally forcing an outcome such as `"wicket"` |

### Predictions

`bucket` is `"0-5"`, `"6-10"` or `"11+"`. `over` counts from 0, like the `over` in a ball, so while balls show `"over": 3` you can predict over `4` or later. The right bucket earns 10 points, the one next to it 3. If an innings ends partway through an over, the runs made so far count. If the over is never bowled, nobody gets points.

### Realtime

Connect to `/ws?matchId=<id>&since=<seq>`. You receive every ball after `seq`, in order, and then each new ball as it is bowled. Leave out `since` to get only new balls. No login is needed to watch.

Every message is JSON with a `type`. Balls have `"type": "ball"`. `commentary` carries a better line for a ball already sent, by its `seq`. `summary` arrives when an innings ends. `chat` carries a new message, `chat-removed` the id of a deleted one, and `audience` the number of fans watching. `leaderboard` arrives when an over ends, and `forecast` when an over ends or a wicket falls. Ignore types you do not know, because more will be added. An unknown match is refused with 404, and a bad `since` with 400.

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
- **Two servers can run the same match, joined by Redis.** Set `REDIS_URL` on both. Each passes on what happens there: balls, chat, better commentary, rate limits and the number of fans. Whoever bowled the last ball bowls the next. The other waits 0.4 seconds longer, so it steps in only if that ball is late. Killing the bowling server left a wait of 2.9 seconds and no missing ball.
- **Redis is never trusted to be there.** It forgets messages, so balls and chat are saved in Postgres first. A gap in `seq` is filled from the database. If Redis is down, the primary key still allows only one ball per `seq`, so the servers stay on the same match.
- **Missed balls are replayed from memory**, and in the same step that adds the fan to the live list, so no ball can fall between the two.
- **Fans who are too slow or have gone silent are disconnected.** They lose nothing, because they reconnect with their last `seq`.
- **Password hashing takes turns**, so a rush of sign-ups cannot delay a live ball.
- **The database decides whether a prediction is in time.** The check for a started over and the insert are one SQL statement, so no ball can slip in between. The primary key allows one prediction per fan per over.
- **Points are given once, whatever happens.** Settling only touches predictions not settled yet, so two servers cannot pay twice, and overs missed during a crash are settled at the next start.
- **The computer opponent uses no AI model.** It plays out the next over 200 times with the match simulator and picks the bucket worth the most points. The winner forecast works the same way.
- **Chat is moderated in layers.** A word filter blocks what is abusive in any context, repeated messages reuse the last answer, and the AI judges the rest. If the AI cannot answer within 8 seconds, a message that passed the word filter is posted, because silencing every fan during an outage is worse. An admin can remove anything that slips through.
- **The AI never supplies a number.** For "Ask the match", code works out about 65 facts from the stored balls. The AI picks the ones that answer the question and phrases them. Code then checks that every number and name in the answer is in those facts, and belongs to the right player. If not, the fan gets the facts themselves. Common questions skip the AI completely.
- **Commentary never delays a ball.** At 34,500 balls a day, one AI call per ball is impossible on a free plan. The AI writes lines in advance for each of 124 kinds of ball, with blanks for the names. A ball takes its line from memory in no time. Lines with numbers, names or details that the ball data does not contain are thrown away. When someone is watching, each wicket also gets a line of its own, written from the real figures.
- **The scorecard works offline because the browser has the balls.** A service worker keeps the app's files, and the match being played is saved on the device after every over. Opening it offline looks like any lost connection: it says so, and replays what was missed when the network returns. Live data is never served from the cache, because an old score that looks new is worse than none.
- **Wicket alerts last for one match.** The demo never stops, so a permanent subscription would mean about 80 notifications an hour, day and night. A new alert replaces the last, and nothing is shown while the match is on screen.
- **The server only contacts real notification services.** A subscription contains an address that our server will send requests to, so it is checked against the four companies that run them.
- **AI models race.** If one has not answered in 2 seconds, or fails, the next is asked as well, and the first good answer wins. The list mixes two companies, so one of them having a bad day does not matter.
- **AI calls are rationed.** Free plans are limited, so each feature has its own daily share. Work nobody is waiting for, such as commentary, may use only a quarter of what a model allows in a day, and the rest is kept for fans who asked something. Messages that arrive together are judged in one call. A model that fails is left alone for a growing time.
- **Chat messages cannot give the moderator orders.** They are sent as data, the answer must be one of a fixed list of verdicts, and anything else is ignored.
- **The demo match loops, and `seq` never restarts.** Only the current and previous playings are kept, because the match produces about 34,500 balls a day.
- **Rate limits live in memory**, and servers tell each other about each attempt. They reset on restart, and requests sent to two servers within the same few milliseconds could both pass. That is fine for chat and login guesses, and avoids a trip to Redis on every request.
- **The live link runs one server.** Render's free hours cover one service day and night, not two. The two-server setup is shown by the GitHub check instead.
