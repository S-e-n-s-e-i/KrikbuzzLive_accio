# Where AI helped, and how it was checked

The rules allow any AI tool and ask for an explanation of where and why. This log is updated with each module.

| Part | AI's role | How it was checked |
| --- | --- | --- |
| Architecture and plan | Claude proposed the stack, the module order and the design decisions | Compared with the brief's checklist and the rules page |
| Accounts, match engine, realtime hub | Claude wrote the code and tests | Automated tests, plus runs against a real Postgres database |
| Match screen | Claude proposed the design and wrote the code | Tests, screenshots at five screen sizes, an accessibility checker, and a real loss of signal in a browser |
| Predictions, leaderboard, computer opponent | Claude wrote the code and tests | Tests for late, double and simultaneous predictions, two servers, and a crash before points were given |
| Fan chat | Claude wrote the code and tests | Tests with a stand-in AI that is slow, down, refuses or answers nonsense. `npm run check-ai` tries the real one |

## AI inside the product

| Feature | What the AI decides | What limits it |
| --- | --- | --- |
| Chat moderation | Whether a message may be posted | It can only pick from fixed verdicts, a word filter runs before it, and chat works without it |

## Problems found by testing, and the fixes

- **A hidden null character in any text crashed the request.** Postgres cannot store it. It is now removed from every request body.
- **A rush of 50 sign-ups delayed a live ball to 3.2 seconds** on a server limited to a tenth of a CPU. Four password hashes were running at once and starving the match. They now take turns, and the longest wait fell to about 2.6 seconds.
- **Two servers running one match re-read about 500 balls after every clash.** They now fetch only the balls they are missing.
- **The first real test of the AI failed because Google's model was overloaded (error 503).** Everything depended on one model. The app now tries a second and a third, and leaves a failing model alone for a while.
- **Two scoreboard plates overlapped on very small phones.** Found in a screenshot at 320 pixels wide. Those screens now use smaller plates.
- **Animations did not play on one laptop.** Windows had them switched off, and the app followed that setting silently. It still does, but now shows a "Play animations" button.
- **The development server restarted itself forever.** Vite wrote a temporary file, which Node's file watcher took for a code change. Vite now reads its settings directly.

## Where AI is deliberately not used

- **The computer opponent and the winner forecast.** They count results from hundreds of simulated games. The numbers can be explained and repeated, which a language model's guess cannot.
- **Scoring.** Runs, wickets and overs come from ordinary code with tests. A language model can be wrong about arithmetic, and a scoreboard cannot.
