/**
 * Placement test and level changes for the kids' spelling game. No age is asked: the level comes
 * only from the child's answers. Method and sources: docs/PLACEMENT.md.
 *
 * 1. Each level is a mastery decision made with Wald's sequential probability ratio test (SPRT),
 *    as in computerized mastery testing (Reckase 1983; Eggen 1999). The hypotheses allow for
 *    guessing: with 2 big buttons a child who knows nothing is right half the time, so "2 of 3
 *    right" is not evidence of mastery. P(right) = g + (1 - g) * k, where g is the chance of a lucky
 *    guess (1 / number of options; almost 0 when spelling with tiles) and k is how often the child
 *    knows the answer: 0.3 for "not yet", 0.85 for "mastered" (0.15 slips: young children mis-tap).
 *    Errors allowed: alpha = 0.25 (calling a level mastered when it is not: the child then meets
 *    it in play and is moved back), beta = 0.1 (missing a mastered level: costs the child a level
 *    of easy practice). 2 to 6 questions per level.
 * 2. Levels are searched like the basal / ceiling rules of individually given tests (start point,
 *    move down after a failure until a level is passed, move up until two levels in a row are
 *    failed: a ceiling, so one slip does not end the climb). The start is
 *    level 3: easy enough to pass for most children who already read, quick to fail for those who
 *    do not. After two passes in a row the step up grows to 2 levels (as PEST grows its step,
 *    Taylor & Creelman 1967); a skipped level is checked when the next one is failed.
 *    The child is placed at the first level not mastered above a mastered one: the next thing to
 *    learn (the "zone of proximal development").
 * 3. In play, rounds of 5 questions: 4 or 5 right first time (80 %+, close to the 85 % success
 *    rate that is best for learning, Wilson et al. 2019, and to mastery-learning criteria) opens the
 *    next level; 2 or fewer (around guessing level) in two rounds in a row moves the child back one
 *    level. Two rounds, not one, so a single bad round does not bounce the child up and down
 *    (the asymmetry of 2-down/1-up staircases, Levitt 1971).
 */
import type { GameId } from "../../../tools/kids/build-bank.ts";

export interface SprtSettings { notYet: number; mastered: number; alpha: number; beta: number; minItems: number; maxItems: number }
export const SPRT: SprtSettings = { notYet: 0.3, mastered: 0.85, alpha: 0.1, beta: 0.2, minItems: 2, maxItems: 6 };

/** Chance of a right first answer by luck alone. Tiles: the first tap is right 1 time in n, and every later tap must be too. */
export function guessRate(game: GameId, options: number): number {
  if (game === "build" || game === "build2") return 0.02;
  return 1 / Math.max(2, options);
}

export type Decision = "mastered" | "not-yet" | "continue";

/** One placement answer: right first time or not, and the guess rate of that question. */
export interface Answer { right: boolean; g: number }

/** SPRT over one level's answers. Each question has its own guess rate (2 or 3 buttons, tiles). */
export function decide(answers: readonly Answer[], s: SprtSettings = SPRT): Decision {
  const upper = Math.log((1 - s.beta) / s.alpha), lower = Math.log(s.beta / (1 - s.alpha));
  let llr = 0;
  for (const { right, g } of answers) {
    const p0 = g + (1 - g) * s.notYet, p1 = g + (1 - g) * s.mastered;
    llr += right ? Math.log(p1 / p0) : Math.log((1 - p1) / (1 - p0));
  }
  if (answers.length >= s.minItems) {
    if (llr >= upper) return "mastered";
    if (llr <= lower) return "not-yet";
  }
  // Truncated SPRT: at the last question, "mastered" only if it is the more likely of the two
  if (answers.length >= s.maxItems) return llr > 0 ? "mastered" : "not-yet";
  return "continue";
}

export interface PlacementState {
  start: number;
  /** The level being tested now. */
  level: number;
  answers: Answer[];
  /** Decisions so far, by level index. */
  results: Record<number, "mastered" | "not-yet">;
  /** Levels mastered in a row while climbing, for the growing step. */
  streak: number;
  asked: number;
  /** Set when the test is over: the level the child starts at. */
  result?: number;
}

export const PLACEMENT_START = 2; // level 3
export const PLACEMENT_MAX_QUESTIONS = 30;

export const startPlacement = (levels: number, start = PLACEMENT_START): PlacementState =>
  ({ start: Math.min(start, levels - 1), level: Math.min(start, levels - 1), answers: [], results: {}, streak: 0, asked: 0 });

/**
 * The next level to test, or the result. Rules, in order:
 *  - nothing mastered yet: move down from the lowest failed level (basal search); failing level 1
 *    places the child at level 1;
 *  - mastered after coming down (below the start): place at the failed level just above;
 *  - the highest mastered level is the last one: place there;
 *  - the level above the highest mastered one is untested: test it, or jump 2 levels after two
 *    passes in a row if nothing above has failed yet;
 *  - it failed: if the level above it failed too (a ceiling of two levels in a row), or it is the
 *    last level, place there; otherwise test the level above it, so one slip does not stop the climb.
 */
function next(s: PlacementState, last: number): { level: number } | { result: number } {
  const R = s.results;
  const tested = Object.keys(R).map(Number);
  const passed = tested.filter((l) => R[l] === "mastered");
  if (!passed.length) {
    const f = Math.min(...tested);
    return f === 0 ? { result: 0 } : { level: f - 1 };
  }
  const H = Math.max(...passed);
  if (H === last) return { result: last };
  const up = H + 1;
  if (R[up] === undefined) {
    const failedAbove = tested.some((l) => l > H && R[l] === "not-yet");
    // Step 1, then 2 after two passes in a row; a skipped level is tested if the next one fails
    let step = failedAbove ? 1 : Math.min(Math.max(s.streak, 1), 2);
    while (step > 1 && (H + step > last || R[H + step] !== undefined)) step--;
    return { level: H + step };
  }
  if (H < s.start || up === last || R[up + 1] === "not-yet") return { result: up };
  return { level: up + 1 };
}

/**
 * Records one answer at the current level and moves the test on. Returns the new state;
 * `result` is set when the test is over.
 */
export function answerPlacement(st: PlacementState, answer: Answer, levels: number): PlacementState {
  const s: PlacementState = { ...st, answers: [...st.answers, answer], results: { ...st.results }, asked: st.asked + 1 };
  const last = levels - 1;
  const d = decide(s.answers);
  if (d !== "continue") {
    s.results[s.level] = d;
    s.streak = d === "mastered" ? s.streak + 1 : 0;
    s.answers = [];
    const n = next(s, last);
    if ("result" in n) { s.result = n.result; return s; }
    s.level = n.level;
  }
  if (s.asked >= PLACEMENT_MAX_QUESTIONS) {
    // Out of questions: the first level not mastered above the highest mastered one
    const passed = Object.keys(s.results).map(Number).filter((l) => s.results[l] === "mastered");
    s.result = Math.min(passed.length ? Math.max(...passed) + 1 : 0, last);
  }
  return s;
}

// ---------- level changes in play ----------

export const ROUND_SIZE = 5;
export const PASS_RIGHT = 4;
export const WEAK_RIGHT = 2;
export const WEAK_ROUNDS = 2;

export type RoundOutcome = "up" | "stay" | "down";

/** Outcome of a round given first-try right answers and how many weak rounds came just before it at this level. */
export function roundOutcome(right: number, weakBefore: number, level: number): RoundOutcome {
  if (right >= PASS_RIGHT) return "up";
  if (right <= WEAK_RIGHT && level > 0 && weakBefore + 1 >= WEAK_ROUNDS) return "down";
  return "stay";
}
