/**
 * Today's lesson: 4 to 6 short steps (about 5 minutes), planned from what the child knows. Look back
 * first (letters whose wait is over), then one new letter, then use it in a word, then play.
 */
import { canHear, hasCapital } from "../content/alphabet.ts";
import { readableFrom, syllablesFor, wordsFor } from "../content/words.ts";
import { dueLetters, KNOWN_BOX, metLetters, nextNew, shuffle, skillsOf, status, type Letters, type Rand } from "./mastery.ts";

export type Step =
  | { kind: "review"; letters: string[] }
  | { kind: "meet" | "trace" | "find" | "listen"; letter: string }
  | { kind: "syllable"; syllables: string[] }
  | { kind: "word"; words: string[] }
  | { kind: GameId; letters: string[] };
export type GameId = "feed" | "pairs" | "hunt" | "strips";
export interface Lesson { /** The new letter, or null for a practice day. */ letter: string | null; steps: Step[] }

/** Games open as letters are met, so each one has enough letters to be fun. */
export const GAMES: readonly { id: GameId; from: number }[] = [
  { id: "feed", from: 1 }, { id: "pairs", from: 3 }, { id: "hunt", from: 5 }, { id: "strips", from: 5 },
];
export const openGames = (met: number, openAll = false): GameId[] => GAMES.filter((g) => openAll || met >= g.from).map((g) => g.id);

/** A new letter waits while this many letters are still shaky: catching up comes first. */
export const MAX_SHAKY = 4;

export function planLesson(all: Letters, today: number, done: number, rand: Rand = Math.random): Lesson {
  const met = metLetters(all);
  // Started but not finished. Letters learnt well before the app could speak lack only listening:
  // that comes in reviews, not by starting them over
  const half = (id: string) => {
    const s = all[id]!.skills, missing = skillsOf(id).filter((x) => !s[x]);
    return missing.length > 0 && !(missing.join() === "hear" && skillsOf(id).every((x) => x === "hear" || s[x]!.box >= KNOWN_BOX));
  };
  const due = dueLetters(all, today).filter((id) => !half(id));
  const shaky = met.filter((id) => status(all, id) === "learning" && all[id]!.met < today);
  // A lesson left half way is picked up again before anything new
  const open = met.find(half);
  const letter = open ?? (shaky.length >= MAX_SHAKY ? null : nextNew(all));
  const steps: Step[] = [];

  if (due.length) steps.push({ kind: "review", letters: due.slice(0, 4) });
  else if (!letter) steps.push({ kind: "review", letters: shuffle(met, rand).slice(0, 4) });
  if (letter) {
    steps.push({ kind: "meet", letter }, { kind: "trace", letter }, { kind: "find", letter });
    if (canHear(letter)) steps.push({ kind: "listen", letter });
  } else {
    const weak = (due.length ? due : met)[0]!;
    steps.push({ kind: "trace", letter: weak });
    steps.push({ kind: canHear(weak) ? "listen" : "find", letter: weak });
  }

  const known = new Set(letter ? [...met, letter] : met);
  const words = wordsFor(known).sort((a, b) => readableFrom(b) - readableFrom(a));
  const syllables = shuffle(syllablesFor(known, letter ?? undefined), rand);
  // Words with the newest letters first; syllables bridge the days when no new word is ready
  const fresh = letter ? words.filter((w) => w.includes(letter)) : shuffle(words, rand);
  if (fresh.length) steps.push({ kind: "word", words: fresh.slice(0, 2) });
  else if (syllables.length >= 2) steps.push({ kind: "syllable", syllables: syllables.slice(0, 2) });

  const pool = [...known].filter(hasCapital);
  const games = openGames(known.size).filter((g) => g !== "strips" || words.length);
  const game = games[done % games.length]!;
  const first = letter ? [letter] : due.slice(0, 1);
  steps.push({ kind: game, letters: [...new Set([...first, ...shuffle(pool, rand)])] });
  return { letter, steps };
}
