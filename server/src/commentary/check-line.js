// Decides whether a line written by the AI is good enough to keep. A line is
// reused for hundreds of balls, so it may only say what is true of all of them.
import { isClearlyAbusive } from '../chat/word-filter.js';

// Which number words are true for each number of runs.
const TRUE_NUMBERS = {
  1: ['one', 'single'], 2: ['two', 'couple', 'brace'], 3: ['three'], 4: ['four'], 6: ['six'],
};
const ALL_NUMBERS = ['two', 'couple', 'brace', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'fifty', 'hundred', 'century', 'double', 'hat-trick'];
// Things we have no data about, so a line that mentions them is made up.
const UNKNOWN_THINGS = /\b(?:crowd|stadium|fans|captain|review|umpire|replay|record|season|debut|weather|rain|wind|sun|helmet|injur\w*|dropped|misfield\w*|overthrow\w*|metres?|meters?|again|another|previous|earlier|consecutive|milestone|partnership|over the last|this over|last over)\b/i;

// The AI has read a lot about real cricketers, who are not in our match.
const REAL_CRICKETERS = /\b(?:kohli|virat|dhoni|rohit|sharma|bumrah|tendulkar|sachin|gavaskar|kapil|dravid|sehwag|ganguly|yuvraj|jadeja|ashwin|pant|rahul|gill|warne|lara|ponting|bradman|akram|malinga|gayle|villiers|stokes|smith|root)\b/i;

// "{batter} plays a pull, single, off {bowler}" is a list of facts, not commentary.
const READS_LIKE_A_LIST = /\b(?:plays|hits|swings|attempts|executes|makes) an? [\w\s-]+,|,\s*(?:a )?(?:single|two runs|three runs|four|six|no run|out)\s*,|\boff \{bowler\}[,.]? *(?:a )?(?:pace|spin) bowler/i;

export function isGoodLine(line, situation) {
  if (typeof line !== 'string') return false;
  const text = line.trim();
  if (text.length < 15 || text.length > 130 || text.includes('\n')) return false;
  if (/\d/.test(text) || UNKNOWN_THINGS.test(text) || READS_LIKE_A_LIST.test(text) || REAL_CRICKETERS.test(text) || isClearlyAbusive(text)) return false;

  const blanks = [...text.matchAll(/\{(.*?)\}/g)].map(([, name]) => name);
  if (blanks.length === 0 || blanks.some((name) => !situation.blanks.includes(name))) return false;
  if (/[{}]/.test(text.replace(/\{\w+\}/g, ''))) return false;

  const outcome = situation.key.split('|')[0];
  const words = text.toLowerCase().match(/[a-z-]+/g) ?? [];
  const allowed = TRUE_NUMBERS[outcome] ?? [];
  if (words.some((word) => ALL_NUMBERS.includes(word.replace(/s$/, '')) && !allowed.includes(word.replace(/s$/, '')))) {
    return false;
  }
  // A capitalised word in the middle of the line would be a name we did not give.
  return !/(?<![.!?:]\s)(?<=\s)[A-Z][a-z]+/.test(text.replace(/\{\w+\}/g, 'x'));
}
