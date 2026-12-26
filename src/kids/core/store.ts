/**
 * Progress, kept in this device's localStorage and nowhere else. No name, age or photo is asked for
 * or stored. The spelling game keeps its own record under its own key (spelling/spelling.ts), which
 * nothing here writes to, so progress made before Letter Learning existed is untouched.
 */
import { GAMES, type GameId } from "./lesson.ts";
import { metLetters, skillsOf, status, type Letters } from "./mastery.ts";

export const STORE = "mn-kids-letters-v1";
export type Activity = "meet" | "trace" | "find" | "listen" | "word" | "syllable" | "review" | GameId;

export interface Day { day: number; seconds: number; lessons: number }
export interface Kids {
  v: 1;
  letters: Letters;
  stars: number;
  /** Letters whose picture sticker has been earned, in the order earned. */
  stickers: string[];
  /** Milestones already celebrated. */
  awards: AwardId[];
  words: string[];
  lessons: number;
  days: Day[];
  /** First tries per activity, for the adults' page. */
  activity: Partial<Record<Activity, { n: number; ok: number }>>;
  settings: { muted: boolean; openAll: boolean };
}

export const empty = (): Kids => ({ v: 1, letters: {}, stars: 0, stickers: [], awards: [], words: [], lessons: 0, days: [], activity: {}, settings: { muted: false, openAll: false } });

export function load(storage: Pick<Storage, "getItem"> | null): Kids {
  try {
    const saved = JSON.parse(storage?.getItem(STORE) ?? "null") as Partial<Kids> | null;
    if (!saved || typeof saved !== "object" || saved.v !== 1) return empty();
    const base = empty();
    return { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
  } catch { return empty(); }
}
export function save(k: Kids, storage: Pick<Storage, "setItem"> | null): void {
  try { storage?.setItem(STORE, JSON.stringify(k)); } catch { /* storage off or full: play goes on */ }
}

export function addTime(k: Kids, day: number, seconds: number, lesson = 0): Kids {
  const days = k.days.slice(-89);
  const last = days[days.length - 1];
  if (last?.day === day) days[days.length - 1] = { day, seconds: last.seconds + seconds, lessons: last.lessons + lesson };
  else days.push({ day, seconds, lessons: lesson });
  return { ...k, days };
}

/** Milestones: each marks something learnt, none asks for days in a row or can be lost. */
export type AwardId = "letter-1" | "valley-1" | "word-1" | "words-10" | "letters-15" | "mastered-5" | "days-5" | "letters-35";
export const AWARDS: readonly { id: AwardId; test: (k: Kids) => boolean }[] = [
  { id: "letter-1", test: (k) => k.stickers.length >= 1 },
  { id: "word-1", test: (k) => k.words.length >= 1 },
  { id: "valley-1", test: (k) => k.stickers.length >= 5 },
  { id: "days-5", test: (k) => k.days.filter((d) => d.lessons > 0).length >= 5 },
  { id: "words-10", test: (k) => k.words.length >= 10 },
  { id: "letters-15", test: (k) => k.stickers.length >= 15 },
  { id: "mastered-5", test: (k) => metLetters(k.letters).filter((id) => status(k.letters, id) === "mastered").length >= 5 },
  { id: "letters-35", test: (k) => k.stickers.length >= 35 },
];
export const newAwards = (k: Kids): AwardId[] => AWARDS.filter((a) => !k.awards.includes(a.id) && a.test(k)).map((a) => a.id);

/** Games opened by meeting letter number `met`, to announce once. */
export const gameOpenedAt = (met: number): GameId | null => GAMES.find((g) => g.from === met && g.from > 1)?.id ?? null;

/** A letter's sticker is earned by trying everything once with it, right or not: effort, not score. */
export const newStickers = (k: Kids): string[] =>
  metLetters(k.letters).filter((id) => !k.stickers.includes(id) && skillsOf(id).every((s) => k.letters[id]!.skills[s]));
