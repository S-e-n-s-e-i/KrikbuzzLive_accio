// The first and fastest layer of moderation: messages that are abusive in any
// context. It costs nothing, works without the AI, and is kept short on purpose.
// Anything that depends on context ("he killed that ball") is left to the AI.

const ABUSIVE_WORDS = [
  'fuck\\w*', 'motherfuck\\w*', 'mf', 'bitch\\w*', 'bastard\\w*', 'asshole\\w*', 'dickhead\\w*',
  'cunt\\w*', 'whore\\w*', 'slut\\w*', 'retard\\w*',
  // Hindi and Malayalam, as typed in English letters
  'chutiya\\w*', 'chutiye\\w*', 'madarchod\\w*', 'madarchot\\w*', 'bhenchod\\w*', 'behenchod\\w*',
  'bh?os[ad]?a?di\\w*', 'bh?osri\\w*', 'gandu', 'gaandu', 'lavd[ae]\\w*', 'lawd[ae]\\w*', 'randi', 'harami', 'haramkhor', 'myre', 'myru', 'thayoli',
  'poorimone', 'pundachi',
];
const ABUSIVE_IN_OTHER_SCRIPTS = ['चूतिया', 'मादरचोद', 'बहनचोद', 'भेनचोद', 'മൈര്', 'തായോളി', '🖕'];
const INSULTS = 'idiot|moron|stupid|loser|scum|trash|garbage|dumb|pathetic|worthless|ugly';

const PATTERNS = [
  new RegExp(`\\b(?:${ABUSIVE_WORDS.join('|')})\\b`),
  // Threats: "I will kill you", "we'll beat your ..."
  /\b(?:i|we)\b.{0,20}\b(?:kill|murder|rape|stab|burn)\s+(?:you|u|your|ur)\b/,
  /\b(?:kill\s+(?:yourself|urself)|kys|go\s+(?:and\s+)?die)\b/,
  // Insults aimed at a person: "you idiot", "you are such a loser"
  new RegExp(`\\b(?:you|u|ur|youre)\\s+(?:are\\s+|r\\s+)?(?:all\\s+)?(?:an?\\s+|such\\s+(?:an?\\s+)?)?(?:\\w+\\s+)?(?:${INSULTS})\\b`),
];

// Undoes the usual tricks: "F U C K", "f.u.c.k", "b1tch", "fuuuuck".
function undoDisguises(text) {
  const letters = { '@': 'a', 4: 'a', 3: 'e', 1: 'i', '!': 'i', 0: 'o', $: 's', 5: 's' };
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/(?<=[a-z])[@431!0$5](?=[a-z])/g, (character) => letters[character])
    .replace(/\b(?:[a-z][\s.*_-]+){2,}[a-z]\b/g, (spaced) => spaced.replace(/[^a-z]/g, ''))
    .replace(/([a-z])\1{2,}/g, '$1');
}

// A word spelled in capitals between small letters: "hehFhehUheCheK".
function readHiddenCapitals(text) {
  if (!/[a-z]/.test(text)) return '';
  const capitals = text.replace(/[^A-Z]/g, '');
  return capitals.length >= 4 ? capitals.toLowerCase() : ''; // initials are fine
}

export function isClearlyAbusive(text) {
  const plain = undoDisguises(text);
  return PATTERNS.some((pattern) => pattern.test(plain) || pattern.test(readHiddenCapitals(text)))
    || ABUSIVE_IN_OTHER_SCRIPTS.some((word) => text.includes(word));
}
