# Krikbuzz Live

A real-time cricket match centre: ball-by-ball scores, over predictions, fan chat and an AI you can ask about the match.

**Status:** accounts and roles are done. See [docs/PLAN.md](docs/PLAN.md) for what comes next.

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

## Design decisions

- **Passwords** are stored as bcrypt hashes. Login takes the same time and gives the same message whether the email or the password was wrong.
- **Roles** are read from the database on every request, not from the token, so removing an admin takes effect at once. The API cannot create admins: the only admin comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` at startup.
- **Database changes** are numbered SQL files in `server/src/db/migrations`, applied once each at startup.
- **Development and tests use PGlite**, which is Postgres compiled to run inside Node, so the same SQL runs everywhere.
- **The login limiter lives in memory.** It resets on restart, and each server instance counts separately. That is acceptable for one instance and would move to Redis with several.
