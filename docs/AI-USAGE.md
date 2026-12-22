# Where AI helped, and how it was checked

The rules allow any AI tool and ask for an explanation of where and why. This log is updated with each module.

| Part | AI's role | How it was checked |
| --- | --- | --- |
| Architecture and plan | Claude proposed the stack, the module order and the design decisions | Compared with the brief's checklist and the rules page |
| Accounts, match engine, realtime hub | Claude wrote the code and tests | Automated tests, plus runs against a real Postgres database |

## Problems found by testing, and the fixes

- **A hidden null character in any text crashed the request.** Postgres cannot store it. It is now removed from every request body.
- **A rush of 50 sign-ups delayed a live ball to 3.2 seconds** on a server limited to a tenth of a CPU. Four password hashes were running at once and starving the match. They now take turns, and the longest wait fell to about 2.6 seconds.
- **Two servers running one match re-read about 500 balls after every clash.** They now fetch only the balls they are missing.

## Where AI is deliberately not used

- **Scoring.** Runs, wickets and overs come from ordinary code with tests. A language model can be wrong about arithmetic, and a scoreboard cannot.
