// The passwords of at least 15 characters that many people choose. The list is written here, because the ones that are around have no clear licence.
// For another list only `isCommon` changes: nothing else knows how it answers.
import "server-only";

/** The keys one after the other, as they are on a keyboard, and the alphabet. Each one counts in the other direction too. */
const ROWS = ["01234567890", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm", "qwertzuiop", "yxcvbnm", "azertyuiop", "qsdfghjklm", "1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p", "qazwsxedcrfvtgbyhnujmikolp", "1q2w3e4r5t6y7u8i9o0p", "24680", "13579"];

/** Alone they are too short. They count when there is nothing else, also with digits and signs between: "Password 2026 password!". */
const WORDS = `
  password passwort passwords parola parolachiave passw0rd p4ssw0rd pa55word pass pwd admin administrator root user guest utente login welcome benvenuto benvenuti letmein access accesso
  secret segreto segreta changeme default temporary temp test testing prova qwerty iloveyou loveyou tiamo love amore hello ciao dragon monkey football baseball basketball soccer
  calcio juventus princess principessa sunshine superman batman spiderman starwars trustno1 master freedom whatever computer internet summer winter estate inverno
  pokemon pikachu charizard yugioh exodia magic gathering kuriboh lotus card cards carte collector collection collezione binder
`.trim().split(/\s+/);

/** Sentences that everybody knows. Capital letters, spaces and signs do not count. */
const SENTENCES = `
  the quick brown fox jumps over the lazy dog / the quick brown fox / correct horse battery staple / to be or not to be / to be or not to be that is the question
  may the force be with you / i love you so much / i love you forever / this is my password / this is a password / my password is password / what is my password / i forgot my password
  this is not a password / open the door please / let me in please / nel mezzo del cammin di nostra vita / quel ramo del lago di como / essere o non essere / tanto va la gatta al lardo
  questa è la mia password / la mia password / non ho una password / non mi ricordo la password / ho dimenticato la password / fratelli d'italia / buongiorno a tutti / ti amo per sempre
  lorem ipsum dolor sit amet / once upon a time / happy birthday to you / gotta catch em all / gotta catch them all / its time to duel / heart of the cards / never gonna give you up
`.trim().split(/[/\n]/);

const bare = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const known = new Set(SENTENCES.map(bare));

/** Every piece of three to five keys of a row, and three times the same key. A longer row is made of these. */
const runs = [...ROWS, ...ROWS.map((row) => [...row].reverse().join("")), ...[..."abcdefghijklmnopqrstuvwxyz0123456789"].map((key) => key.repeat(5))].flatMap((row) =>
  [3, 4, 5].flatMap((length) => Array.from({ length: Math.max(0, row.length - length + 1) }, (_, at) => row.slice(at, at + length))));
const pieces = new Set([...runs, ...WORDS]);
const withDigits = new Set([...pieces, ..."0123456789"]);
const longest = Math.max(...WORDS.map(({ length }) => length));

/** Whether the whole text can be cut into these pieces. */
function isMadeOf(text: string, parts: ReadonlySet<string>) {
  const ends = [true]; // whether the text up to there can be
  for (let end = 1; end <= text.length; end++) {
    ends[end] = false;
    for (let start = Math.max(0, end - longest); start < end && !ends[end]; start++) ends[end] = ends[start]! && parts.has(text.slice(start, end));
  }
  return ends[text.length]!;
}

/** Ten characters or less, again and again until the end. */
const repeats = (text: string) => Array.from({ length: 10 }, (_, i) => i + 1).some((length) => text.length >= 2 * length && text.startsWith(text.slice(length)) );

/** The whole password counts and never a part of it, so a sentence with "password" inside is good. */
export function isCommon(password: string): boolean {
  const text = bare(password);
  // Only digits can be a good password, as long as they are not in a row. Beside a common word they add nothing.
  return known.has(text) || repeats(text) || isMadeOf(text, /\p{L}/u.test(text) ? withDigits : pieces);
}
