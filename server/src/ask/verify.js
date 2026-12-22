// The guard against invented numbers. Whatever an AI writes about the match is
// checked against the facts it says it used, before any fan sees it.

const NUMBER_WORDS = {
  zero: 0, no: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};
const COUNTED = 'runs?|wickets?|balls?|overs?|fours?|sixes|six|boundaries|boundary|maidens?|extras?|wides?|dots?|deliveries';
// "Four" can be a shot and "one" can be a pronoun, so a word only counts as a
// number when something countable follows it, as in "four wickets".
const WORDS_AS_NUMBERS = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\s+(?:more\\s+|dot\\s+)?(?:${COUNTED})\\b`, 'gi');

export function numbersIn(text) {
  const digits = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const words = [...text.matchAll(WORDS_AS_NUMBERS)].map(([, word]) => NUMBER_WORDS[word.toLowerCase()]);
  return [...digits, ...words];
}

const lastWord = (name) => name.split(' ').at(-1);
const mentions = (text, name) => new RegExp(`\\b${lastWord(name)}\\b`).test(text);

// True if every number in `text` comes from `facts`, and belongs to the player it
// is given to. "Kulkarni has 45" fails when the 45 is only in a fact about Reddy.
export function isSupported(text, facts, { playerNames, teamNames }) {
  // Split into sentences, but not at the points in "8.5" or "10.2 overs".
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const players = playerNames.filter((name) => mentions(sentence, name));
    const relevant = players.length === 0
      ? facts
      : facts.filter((fact) => players.some((name) => mentions(fact, name)));
    const known = new Set(relevant.flatMap(numbersIn));
    if (numbersIn(sentence).some((number) => !known.has(number))) return false;
    if (players.some((name) => !facts.some((fact) => mentions(fact, name)))) return false;
    if (mentionsStranger(sentence, [...facts, ...playerNames, ...teamNames])) return false;
  }
  return true;
}

// Ordinary words that often start a sentence, where a capital letter says nothing.
const COMMON_STARTS = new Set(`a after all an and as at both but by currently despite even for from he her here his
  how however if in it its just no not now of on only out overall right she since so still that the their then there
  they this though together under until up well what when while who with yes yet`.split(/\s+/));

// A capitalised word that is not in the facts is probably the name of someone
// who is not in this match. The first word of a sentence always has a capital,
// so there we only object if it is an unusual word and the sentence has numbers.
function mentionsStranger(sentence, knownTexts) {
  const known = knownTexts.join(' ');
  const words = sentence.trim().split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/['’]s$/, ''));
  const isUnknownName = (word) => /^\p{Lu}\p{Ll}+/u.test(word) && !known.includes(word);
  if (words.slice(1).some(isUnknownName)) return true;

  const first = words[0].toLowerCase();
  const isOrdinary = COMMON_STARTS.has(first) || known.toLowerCase().includes(first);
  return isUnknownName(words[0]) && !isOrdinary && numbersIn(sentence).length > 0;
}
