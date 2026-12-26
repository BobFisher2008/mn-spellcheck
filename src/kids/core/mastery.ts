/**
 * What the child knows, letter by letter, and what to practise next. Pure functions: no page, no
 * clock (the day is passed in), so every rule is tested in test/kids/mastery.test.ts.
 *
 * Four skills per letter: `see` (find it by its shape), `hear` (find it by its sound), `match`
 * (capital with small) and `trace` (write it). Only the first try at a question counts; later tries
 * are free. Each skill sits in a box 0-5 (Leitner spaced repetition): a right first try moves it up,
 * a miss moves it down two, and each box waits longer before the letter comes back.
 */
import { canHear, hasCapital, letter, lookalikes, ORDER, soundsAlike, VALLEYS } from "../content/alphabet.ts";

export type Skill = "see" | "hear" | "match" | "trace";
export const SKILLS: readonly Skill[] = ["see", "hear", "match", "trace"];

export interface SkillState { n: number; ok: number; box: number; /** Day number it should come back. */ due: number }
export interface LetterState { /** Day the letter was first met. */ met: number; skills: Partial<Record<Skill, SkillState>> }
export type Letters = Record<string, LetterState>;

/** Days before a letter comes back, by box. */
export const WAIT = [0, 0, 1, 3, 7, 14] as const;
const TOP = WAIT.length - 1;
/** From this box on a skill counts as known: right first time at least twice, not all by luck. */
export const KNOWN_BOX = 2;
/** Mastered: still right after breaks of days, which cannot be reached in one sitting. */
export const MASTERED_BOX = 4;

/** Day number in local time, so a new day starts at the child's midnight. */
export const dayOf = (d: Date): number => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

export const skillsOf = (id: string): Skill[] =>
  SKILLS.filter((s) => (s === "hear" ? canHear(id) : s === "match" ? hasCapital(id) : true));

export function record(all: Letters, id: string, skill: Skill, right: boolean, today: number): Letters {
  const l = all[id] ?? { met: today, skills: {} };
  const s = l.skills[skill] ?? { n: 0, ok: 0, box: 0, due: today };
  // Above the "known" box a right answer moves up only when the wait is over: ten right answers in
  // one sitting are one day of evidence, not ten.
  const box = right ? (s.box < KNOWN_BOX || today >= s.due ? Math.min(TOP, s.box + 1) : s.box) : Math.max(0, s.box - 2);
  const due = right && box === s.box ? s.due : today + WAIT[box]!;
  return { ...all, [id]: { ...l, skills: { ...l.skills, [skill]: { n: s.n + 1, ok: s.ok + (right ? 1 : 0), box, due } } } };
}
export const meet = (all: Letters, id: string, today: number): Letters => (all[id] ? all : { ...all, [id]: { met: today, skills: {} } });

export type Status = "new" | "learning" | "known" | "mastered";
export function status(all: Letters, id: string): Status {
  const l = all[id];
  if (!l) return "new";
  const boxes = skillsOf(id).map((s) => l.skills[s]?.box ?? 0);
  const low = Math.min(...boxes);
  return low >= MASTERED_BOX ? "mastered" : low >= KNOWN_BOX ? "known" : "learning";
}
export const metLetters = (all: Letters): string[] => ORDER.filter((id) => all[id]);

/** 0-1: how much of a letter is in place, for progress rings. */
export const strength = (all: Letters, id: string): number => {
  const l = all[id];
  if (!l) return 0;
  const need = skillsOf(id);
  return need.reduce((t, s) => t + Math.min(l.skills[s]?.box ?? 0, MASTERED_BOX), 0) / (need.length * MASTERED_BOX);
};

/** First-try accuracy over a skill, or null before the first question. */
export function accuracy(all: Letters, ids: readonly string[], skill?: Skill): number | null {
  let n = 0, ok = 0;
  for (const id of ids) for (const s of SKILLS) {
    if (skill && s !== skill) continue;
    n += all[id]?.skills[s]?.n ?? 0;
    ok += all[id]?.skills[s]?.ok ?? 0;
  }
  return n ? ok / n : null;
}

/** Letters whose wait is over, weakest first: these come back in the next lesson. */
export function dueLetters(all: Letters, today: number): string[] {
  const weakest = (id: string) => Math.min(...skillsOf(id).map((s) => all[id]!.skills[s]?.box ?? 0));
  return metLetters(all)
    .filter((id) => all[id]!.met < today && skillsOf(id).some((s) => (all[id]!.skills[s]?.due ?? today) <= today))
    .sort((a, b) => weakest(a) - weakest(b));
}

/** Letters to look at with an adult: tried a few times and still mostly missed. */
export const needsPractice = (all: Letters): string[] =>
  metLetters(all).filter((id) => skillsOf(id).some((s) => { const x = all[id]!.skills[s]; return !!x && x.n >= 3 && (x.ok / x.n < 0.6 || x.box === 0); }));

/** A valley opens when 3 of the 5 letters before it have been met; the first is always open. */
export const OPEN_AFTER = 3;
export const valleyOpen = (all: Letters, v: number, openAll = false): boolean =>
  openAll || v === 0 || VALLEYS[v]!.some((id) => all[id]) || VALLEYS[v - 1]!.filter((id) => all[id]).length >= OPEN_AFTER;

/** The next letter to meet, or null when all 35 are met. */
export const nextNew = (all: Letters): string | null => ORDER.find((id) => !all[id]) ?? null;

export type Rand = () => number;
export const shuffle = <T>(arr: readonly T[], rand: Rand = Math.random): T[] => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
};

/** How many choices to offer: 2 at first, 3 when it goes well, 4 once the skill is known. */
export const choicesFor = (all: Letters, id: string, skill: Skill): number => {
  const box = all[id]?.skills[skill]?.box ?? 0;
  return box === 0 ? 2 : box < KNOWN_BOX + 1 ? 3 : 4;
};

/**
 * Wrong choices for a question about `id`. Easy ones first (letters that look different); once the
 * skill is known, letters that look alike join in. By ear, letters that sound alike are never offered.
 */
export function distractors(all: Letters, id: string, skill: Skill, n: number, rand: Rand = Math.random): string[] {
  const alike = lookalikes(id);
  const ok = (x: string) => x !== id && (skill !== "hear" || (canHear(x) && !soundsAlike(id, x)));
  const met = shuffle(metLetters(all).filter(ok), rand);
  const rest = ORDER.filter((x) => !all[x] && ok(x) && letter(x).kind !== "sign");
  const known = (all[id]?.skills[skill]?.box ?? 0) >= KNOWN_BOX;
  const near = met.filter((x) => alike.includes(x)), far = met.filter((x) => !alike.includes(x));
  // A child on their first letters has nothing to tell it from: borrow the next easy letters
  const far2 = [...far, ...rest.filter((x) => !alike.includes(x))];
  return (known ? [...near.slice(0, 2), ...far2] : [...far2, ...near]).slice(0, n);
}
