# Deploying

The app runs as one web service on Render, with a Postgres database on Supabase.

**Why Supabase:** its free database stays on, while Neon's free plan allows 100 compute hours a month, which a match that never stops would use up in about 16 days. The link has to stay live until 31 January.

## 1. Create the database

1. In Supabase, create a new project in the **Singapore** region, close to the server. For the password, use letters and digits only, because symbols break the connection string.
2. Click **Connect** at the top and copy the **Session pooler** string. The direct connection will not work, because it needs IPv6 and Render does not offer it. Put your password into the string.
3. In the database settings, find **SSL configuration** and download the certificate. With it, our server can check that it is really talking to Supabase.

## 2. Create the web service

1. Push this repository to GitHub.
2. In Render, choose **New**, then **Blueprint**, and pick the repository. Render reads `render.yaml`.
3. Fill in the values it asks for:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Session pooler string |
| `DATABASE_CA_CERT` | open the certificate in Notepad and paste all of it |
| `GEMINI_API_KEY` | a free key from [aistudio.google.com](https://aistudio.google.com) |
| `GROQ_API_KEY` | a free key from [console.groq.com](https://console.groq.com), used when Google is busy |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your choice, with a long password |

Render creates `JWT_SECRET` by itself. Tables are created on first start. Render asks only the first time, so a variable added to `render.yaml` later must be entered under **Environment** by hand.

## 3. Check it

Open `https://<your-app>.onrender.com/api/health`, then run the realtime test from your computer:

```
npm run load-test -- https://<your-app>.onrender.com 50 60
```

## 4. Keep it awake

A free Render service switches off after 15 minutes without a visitor. The next person to open the link then waits about a minute, and while it is off the match stands still. The brief asks for an always-live match, and the judges' test gives each ball one second, so it must not be asleep when they arrive.

The fix is a free uptime monitor, a service that opens a page every few minutes and emails you if it fails. Render counts that as a visitor.

1. Create a free account at [uptimerobot.com](https://uptimerobot.com).
2. Add a new monitor of type **HTTP(s)**.
3. For the address, enter `https://<your-app>.onrender.com/api/health`.
4. Leave the interval at 5 minutes and save.

Keep it running until 31 January. The free 750 hours a month cover one service running all day, every day, but not two, so do not run a second free service in the same Render account.

Free plans also include 5 GB of outgoing traffic a month. One fan watching all day uses about 20 MB, and saving balls to the database uses about 45 MB a day, so there is plenty of room. Check the usage page in January all the same.

## Running two servers

Give both the same `DATABASE_URL`, `JWT_SECRET` and `REDIS_URL`, and put a load balancer in front. Fans can connect to either. Without `REDIS_URL` nothing changes, so a single server does not need Redis.

The live site uses one server, because the free plan covers only one.

## Updating the live site

Push to GitHub and Render builds the new version by itself. Fans who are watching are disconnected for a moment and reconnect with nothing missed.
