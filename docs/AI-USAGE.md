# Where AI helped, and how it was checked

The rules allow any AI tool and ask for an explanation of where and why. This log is updated with each module.

| Part | AI's role | How it was checked |
| --- | --- | --- |
| Architecture and plan | Claude proposed the stack, the module order and the design decisions | Compared with the brief's checklist and the rules page |
| Accounts, match engine, realtime hub | Claude wrote the code and tests | Automated tests, plus runs against a real Postgres database |
| Match screen | Claude proposed the design and wrote the code | Tests, screenshots at five screen sizes, an accessibility checker, and a real loss of signal in a browser |
| Predictions, leaderboard, computer opponent | Claude wrote the code and tests | Tests for late, double and simultaneous predictions, two servers, and a crash before points were given |
| Offline app, notifications, voice | Claude wrote the code and tests | A real browser with the server switched off, and push messages delivered with no page open |
| Ask, commentary, summaries | Claude wrote the code and tests | Tests with a stand-in AI that invents numbers, players and events |
| Fan chat | Claude wrote the code and tests | Tests with a stand-in AI that is slow, down, refuses or answers nonsense. `npm run check-ai` tries the real one |

## AI inside the product

| Feature | What the AI decides | What limits it |
| --- | --- | --- |
| Chat moderation | Whether a message may be posted | It can only pick from fixed verdicts, a word filter runs before it, and chat works without it |
| Ask the match | Which facts answer the question, and how to say it | Code computes every fact, then checks each number and name in the answer. Failing answers are replaced by the facts |
| Commentary | The wording of lines for each kind of ball | Lines may not contain digits, unknown names, or things not in the ball data. Plain descriptions fill any gap |
| Innings summary | Which facts matter, and how to tell the story | Same number check. A version written by code is shown until the AI's passes |

## Problems found by testing, and the fixes

- **A hidden null character in any text crashed the request.** Postgres cannot store it. It is now removed from every request body.
- **A rush of 50 sign-ups delayed a live ball to 3.2 seconds** on a server limited to a tenth of a CPU. Four password hashes were running at once and starving the match. They now take turns, and the longest wait fell to about 2.6 seconds.
- **Two servers running one match re-read about 500 balls after every clash.** They now fetch only the balls they are missing.
- **The first real test of the AI failed because Google's model was overloaded (error 503).** Everything depended on one model. With backups added, the next test was too slow instead. Models now race, and a second company can join in.
- **A made-up player could slip through at the start of a sentence**, where every word has a capital letter. A test with an invented name caught it, and both checkers were fixed.
- **Two scoreboard plates overlapped on very small phones.** Found in a screenshot at 320 pixels wide. Those screens now use smaller plates.
- **Animations did not play on one laptop.** Windows had them switched off, and the app followed that setting silently. It still does, but now shows a "Play animations" button.
- **The development server restarted itself forever.** Vite wrote a temporary file, which Node's file watcher took for a code change. Vite now reads its settings directly.
- **The AI compared players by itself.** Asked who bowled the most dot balls, it gave a real number, but had worked out "the most" on its own. Code now counts it, and an answer that says "most" or "best" is refused unless a fact says so.
- **Real commentary was sometimes a list of facts**, such as "plays a straight drive, single". Stronger models now write it, with examples, and lines like that are rejected and removed.
- **An abusive word got through on the live site** in a spelling the filter did not know, while the AI was unavailable. The filter now covers it.
- **Commentary could have used up the AI before a fan asked anything.** Groq cut its free plan from 1,000 to 100 calls a day in December 2026, after our limits were set. Measuring showed that nothing is used while nobody is watching, but one tab left open could spend most of a model's day. Background work now stops at a quarter of it.
- **Two servers that share balls would have played at double speed.** Each would hear the other's ball and bowl the next one on its own timer. Found while designing, before writing it. Now the server that bowled last keeps bowling, and the other only steps in when a ball is late.
- **A first "takeover" test proved nothing.** Both kills had hit the server that was standing by. The numbers showed no delay at all, which gave it away. Repeated on the bowling server, the takeover took 2.9 seconds.

## Where AI is deliberately not used

- **The computer opponent and the winner forecast.** They count results from hundreds of simulated games. The numbers can be explained and repeated, which a language model's guess cannot.
- **Scoring.** Runs, wickets and overs come from ordinary code with tests. A language model can be wrong about arithmetic, and a scoreboard cannot.
