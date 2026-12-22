# Krikbuzz Live

A real-time cricket match centre: ball-by-ball scores, over predictions, fan chat and an AI you can ask about the match.

**Status:** accounts, roles and the always-live demo match are done. See [docs/PLAN.md](docs/PLAN.md) for what comes next.

## Run it

Needs Node 22 or newer. No database install is required for development.

```
npm install
npm run dev
```

The server starts on http://localhost:3000 and keeps its data in `.data/`. To change any setting, copy `.env.example` to `.env`.

```
npm test
```

Tests start the real server against an in-memory Postgres and call it over HTTP.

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
| `POST /api/matches/:id/simulate` `{balls?, outcome?}` | admin | bowls 1 to 30 extra balls now, optionally forcing an outcome such as `"wicket"` |

### A ball

`over` counts completed overs, as in "12.3", so the first over is `0`. `ball` is 1 to 6, and a wide or no-ball shares its number with the ball that replaces it. `score` is the full scoreboard after that ball. `shot.angle` is in degrees: 0 is straight back past the bowler, and positive is clockwise seen from above. `shot.distance` is in metres, and the boundary is at 70.

## Design decisions

- **Passwords** are stored as bcrypt hashes. Login takes the same time and gives the same message whether the email or the password was wrong.
- **Roles** are read from the database on every request, not from the token, so removing an admin takes effect at once. The API cannot create admins: the only admin comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` at startup.
- **Database changes** are numbered SQL files in `server/src/db/migrations`, applied once each at startup.
- **Development and tests use PGlite**, which is Postgres compiled to run inside Node, so the same SQL runs everywhere.
- **Stored balls are the only record of a match.** Scores are always worked out from them by one function, `applyBall`, which runs both for new balls and when rebuilding after a restart.
- **A ball is saved before anyone is told about it**, so no fan can see a ball that a reconnecting fan would miss.
- **Two servers can run the same match safely.** The database allows one ball per `seq`. The server that loses the race reloads the match and carries on, so if one server dies the other takes over.
- **The demo match loops, and `seq` never restarts.** Only the current and previous playings are kept, because the match produces about 34,500 balls a day.
- **The login limiter lives in memory.** It resets on restart, and each server instance counts separately. That is acceptable for one instance and would move to Redis with several.
