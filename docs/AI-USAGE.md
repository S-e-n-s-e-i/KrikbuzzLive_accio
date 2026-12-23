# How I used AI, and where I did not trust it

I built this alone, with Claude as my AI coding assistant. Claude wrote most of the code and proposed most of the design. My part was to decide what to build and in what order, question the choices, run every version for real, and bring back what was wrong. This file is about that second half.

## What I decided

- **Work one module at a time**, each one finished, tested and committed before the next.
- **Build the optional and bonus features too**, and make the screen look like cricket, not like a template.
- **Deciding the setup.** Why the database is in Singapore and not Mumbai. Why Render and not GitHub Pages or Vercel, which cannot keep a match and its connections running. Whether Neon would be better than Supabase.
- **Judge it on the live link.** Once it was online, I deployed each new part and tried it there, not only on my laptop.

## What I found by using it

| What I noticed | What it turned out to be | What changed |
| --- | --- | --- |
| Smooth animations on my phone, none on my laptop | Windows had animations switched off, and the app followed that silently | A "Play animations" button |
| The first run against the real AI failed 4 of 9 moderation checks | Google's model was overloaded, and everything depended on it | Several models race, and I added a second company, Groq. The third run got 8 of 9 |
| The ninth was wrong: harmless teasing was judged abusive | The instructions to the AI were too strict | Teasing about how someone played is allowed |
| An abusive Hindi word I typed in the live chat was posted | The filter did not know that spelling | It covers it now, with a test |
| I asked whether the AI allowance could be used up before anyone tests the app | It could. Groq had cut its free plan from 1,000 to 100 calls a day, and one open tab could spend them on commentary | Commentary may use only a quarter. The rest is kept for fans who are waiting |

I also ran the 50-fan test against the live site: 50 of 50 received every ball, and the slowest took 530 ms.

## Where the product does not use AI

- **The computer opponent and the winner forecast.** They count results from hundreds of simulated games. The numbers can be explained and repeated, which a language model's guess cannot.
- **Scoring.** Runs, wickets and overs come from ordinary code with tests. A language model can be wrong about arithmetic, and a scoreboard cannot.

## Where it does, and what keeps it honest

| Feature | What the AI decides | What limits it |
| --- | --- | --- |
| Chat moderation | Whether a message may be posted | It can only pick from fixed verdicts, a word filter runs before it, and chat works without it |
| Ask the match | Which facts answer the question, and how to say it | Code computes every fact, then checks each number and name in the answer. Failing answers are replaced by the facts |
| Commentary | The wording of lines for each kind of ball | Lines may not contain digits, unknown names, or things not in the ball data. Plain descriptions fill any gap |
| Innings summary | Which facts matter, and how to tell the story | Same number check. A version written by code is shown until the AI's passes |

One example of why the check matters: asked who bowled the most dot balls, the AI gave a real number, but had worked out "the most" by itself. Code now counts it, and an answer that says "most" or "best" is refused unless a fact says so.

## What broke in testing, and how it was fixed

- **A hidden null character in any text crashed the request.** Postgres cannot store it. It is now removed from every request body.
- **A rush of 50 sign-ups delayed a live ball to 3.2 seconds** on a server limited to a tenth of a CPU. Four password hashes were running at once and starving the match. They now take turns, and the longest wait fell to about 2.6 seconds.
- **Two servers running one match re-read about 500 balls after every clash.** They now fetch only the balls they are missing.
- **A made-up player could slip through at the start of a sentence**, where every word has a capital letter. A test with an invented name caught it, and both checkers were fixed.
- **Two scoreboard plates overlapped on very small phones.** Found in a screenshot at 320 pixels wide. Those screens now use smaller plates.
- **Real commentary was sometimes a list of facts**, such as "plays a straight drive, single". Stronger models now write it, with examples, and lines like that are rejected and removed.
- **Two servers that share balls would have played at double speed.** Each would hear the other's ball and bowl the next one on its own timer. Found while designing, before writing it. Now the server that bowled last keeps bowling, and the other only steps in when a ball is late.
- **A first "takeover" test proved nothing.** Both kills had hit the server that was standing by. The numbers showed no delay at all, which gave it away. Repeated on the bowling server, the takeover took 2.9 seconds.

## Where Claude helped in the code

| Part | How it was checked |
| --- | --- |
| Accounts, match engine, realtime | Automated tests, runs against a real Postgres, and the 50-fan test on the live site |
| Match screen | Screenshots at several sizes, an accessibility checker, a real loss of signal, and my own phone and laptop |
| Predictions and leaderboard | Tests for late, double and simultaneous predictions, and a crash before points were given |
| Chat, Ask, commentary, summaries | Tests with a stand-in AI that invents numbers and players, is slow, or is down. Then `npm run check-ai` with the real ones |
| Offline, notifications, voice | A real browser with the server switched off |
| Two servers | Killing servers and switching Redis off. GitHub repeats the main test on every push |
