// Common questions with one clear meaning, answered straight from the facts:
// instant, exact and free, even when every AI is down. The whole question has to
// match. "Who is the top scorer?" does, but "Who is the top scorer in the IPL?"
// does not, and goes to the AI, which knows it cannot answer that.

const PATTERNS = [
  ['top_scorer', /^(?:who is )?(?:the )?(?:top|highest|leading|best) (?:run )?(?:scorer|run getter|batter|batsman)$/],
  ['top_scorer', /^who (?:has |have )?(?:scored|made|got) (?:the )?(?:most|highest) runs$/],
  ['most_wickets', /^(?:who is )?(?:the )?(?:top|highest|leading|best) (?:wicket taker|bowler)$/],
  ['most_wickets', /^who (?:has |have )?(?:taken|got|took) (?:the )?most wickets$/],
  ['score', /^(?:what is )?(?:the )?(?:current |live |latest )?score$/],
  ['run_rate', /^(?:what is )?(?:the )?(?:current )?run ?rate$/],
  ['target', /^(?:what is )?(?:the )?(?:target|required (?:run )?rate)$/],
  ['target', /^how many (?:more )?(?:runs|balls) (?:are |do they |is )?(?:needed|required|need|left|remaining)(?: to win)?$/],
  ['forecast', /^who (?:will|is going to|is likely to|is gonna) win$/],
  ['forecast', /^who is (?:winning|the favou?rite)$/],
  ['batting_now', /^who is (?:batting|on strike|at the crease)$/],
  ['bowling_now', /^who is bowling$/],
  ['last_wicket', /^(?:who (?:got|was) (?:out )?last(?: out)?|(?:what was )?(?:the )?last wicket)$/],
  ['last_ball', /^what happened (?:on |off |in )?(?:the )?last ball$/],
  ['most_sixes', /^who (?:has )?(?:hit |got |made )?(?:the )?most sixes$/],
  ['most_fours', /^who (?:has )?(?:hit |got |made )?(?:the )?most fours$/],
  ['best_strike_rate', /^who has (?:the )?(?:best|highest) strike rate$/],
  ['best_economy', /^who has (?:the )?(?:best|lowest) economy(?: rate)?$/],
];
const RUNS_BY = /^how many (?:runs )?(?:has |did |have )?(.+?) (?:scored?|made|make|got|get)$/;
const WICKETS_BY = /^how many wickets (?:has |did |have )?(.+?) (?:taken|take|got|get)$/;

export function findQuickAnswer(question, facts, playerNames) {
  const plain = question
    .toLowerCase()
    .replace(/\bwho['’]?s\b/g, 'who is')
    .replace(/\bwhat['’]?s\b/g, 'what is')
    .replace(/[^\p{L}\d\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:hey |hi |please |can you |could you |tell me |do you know )+/, '')
    .replace(/(?: (?:please|now|right now|currently|so far|today|at the moment|in (?:this|the) (?:match|game)|of (?:this|the) (?:match|game)))+$/, '');

  const byId = (id) => facts.find((fact) => fact.id === id);
  const pattern = PATTERNS.find(([, regex]) => regex.test(plain));
  if (pattern) return byId(pattern[0]) ?? null;

  for (const [regex, role] of [[WICKETS_BY, 'bowler'], [RUNS_BY, 'batter']]) {
    const asked = plain.match(regex)?.[1];
    const player = asked && playerNames.find((name) =>
      [name, name.split(' ').at(-1), name.split(' ')[0]].some((part) => part.toLowerCase() === asked));
    if (player) return facts.find((fact) => fact.id.endsWith(`_${role}_${player}`)) ?? null;
  }
  return null;
}
