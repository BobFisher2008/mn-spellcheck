/**
 * The placement test (src/kids/spelling/placement.ts) checked on simulated children, as adaptive tests are
 * validated before use. A simulated child has a true level T: levels before T are mastered (knows
 * the answer 90 % of the time), level T is half known (40 %), later levels are not (10 %). Answers
 * are guessed among the buttons otherwise. Seeded random numbers, so results are reproducible.
 *
 * Prints a table (true level -> how often placed exactly / within one level, mean questions);
 * docs/PLACEMENT.md quotes it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVELS } from "../../../src/kids/spelling/levels.ts";
import {
  answerPlacement, decide, guessRate, roundOutcome, startPlacement, PLACEMENT_MAX_QUESTIONS, type Answer,
} from "../../../src/kids/spelling/placement.ts";

/** Buttons in the placement test: every option in the bank, up to 3 (бэ/вэ and the capital letter have 2). */
const OPTIONS = LEVELS.map((l) => (l.game === "beve" || l.game === "capital" ? 2 : 3));
const G = LEVELS.map((l, i) => guessRate(l.game, OPTIONS[i]!));

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

interface Child { trueLevel: number; known: number; partly: number; not: number }
function simulate(child: Child, random: () => number) {
  let st = startPlacement(LEVELS.length);
  while (st.result === undefined) {
    const L = st.level;
    const k = L < child.trueLevel ? child.known : L === child.trueLevel ? child.partly : child.not;
    const g = G[L]!;
    st = answerPlacement(st, { right: random() < g + (1 - g) * k, g }, LEVELS.length);
  }
  return { placed: st.result, asked: st.asked };
}

function table(child: Omit<Child, "trueLevel">, runs = 4000, seed = 7) {
  const random = rng(seed);
  return Array.from({ length: LEVELS.length }, (_, T) => {
    let exact = 0, near = 0, asked = 0, maxAsked = 0;
    for (let r = 0; r < runs; r++) {
      const { placed, asked: a } = simulate({ trueLevel: T, ...child }, random);
      if (placed === T) exact++;
      if (Math.abs(placed - T) <= 1) near++;
      asked += a;
      maxAsked = Math.max(maxAsked, a);
    }
    return { level: T + 1, exact: exact / runs, near: near / runs, meanQuestions: asked / runs, maxQuestions: maxAsked };
  });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const show = (name: string, rows: ReturnType<typeof table>) =>
  console.log(`\n${name}\nlevel | exact | ±1 | mean questions | max\n` + rows.map((r) => `${r.level} | ${pct(r.exact)} | ${pct(r.near)} | ${r.meanQuestions.toFixed(1)} | ${r.maxQuestions}`).join("\n"));

test("SPRT allows for guessing: 4 right on two buttons is not yet mastery, 4 on three buttons is", () => {
  const two = (rights: boolean[]) => rights.map((right) => ({ right, g: 0.5 }));
  const three = (rights: boolean[]) => rights.map((right) => ({ right, g: 1 / 3 }));
  assert.equal(decide(two([true, true, false])), "continue");
  assert.equal(decide(two([true, true, true, true])), "continue");
  assert.equal(decide(two([true, true, true, true, true, true])), "mastered");
  assert.equal(decide(two([false, false])), "not-yet");
  assert.equal(decide(three([true, true, true])), "continue");
  assert.equal(decide(three([true, true, true, true])), "mastered");
  assert.equal(decide(three([true, false, true, true, true, true])), "mastered", "one slip is forgiven");
  const tiles: Answer[] = [{ right: true, g: 0.02 }, { right: true, g: 0.02 }, { right: true, g: 0.02 }];
  assert.equal(decide(tiles), "mastered", "spelling a word from tiles twice is hard to do by luck");
  assert.equal(decide([{ right: true, g: 0.5 }]), "continue", "never decided on one answer");
});

test("placement: a child who fails level 3 is moved down to level 2, then 1", () => {
  let st = startPlacement(LEVELS.length);
  assert.equal(st.level, 2);
  const wrong = (s: typeof st) => answerPlacement(s, { right: false, g: G[s.level]! }, LEVELS.length);
  const right = (s: typeof st) => answerPlacement(s, { right: true, g: G[s.level]! }, LEVELS.length);
  st = wrong(wrong(st));
  assert.equal(st.level, 1, "after failing level 3, level 2");
  st = right(right(right(right(st))));
  assert.equal(st.result, 2, "level 2 mastered, level 3 not: start at level 3");
});

test("placement: never more than the question cap, always a level", () => {
  const random = rng(1);
  for (let i = 0; i < 2000; i++) {
    const { placed, asked } = simulate({ trueLevel: Math.floor(random() * 10), known: random(), partly: random(), not: random() }, random);
    assert.ok(placed >= 0 && placed < LEVELS.length);
    assert.ok(asked <= PLACEMENT_MAX_QUESTIONS);
  }
});

test("placement accuracy on simulated children", () => {
  const typical = table({ known: 0.9, partly: 0.4, not: 0.1 });
  const careless = table({ known: 0.8, partly: 0.4, not: 0.1 }, 4000, 11);
  show("typical child (knows 90 % of a mastered level)", typical);
  show("careless child (knows 80 %)", careless);
  const mean = (rows: typeof typical, k: "exact" | "near" | "meanQuestions") => rows.reduce((a, r) => a + r[k], 0) / rows.length;
  // Measured 2026-12-06 (docs/PLACEMENT.md): exact 69 %, within one level 93 %, 16.6 questions on average
  assert.ok(mean(typical, "exact") >= 0.65, `exact ${pct(mean(typical, "exact"))}`);
  assert.ok(mean(typical, "near") >= 0.9, `within one level ${pct(mean(typical, "near"))}`);
  assert.ok(mean(typical, "meanQuestions") <= 18, `${mean(typical, "meanQuestions")} questions`);
  for (const r of typical) assert.ok(r.near >= 0.75, `level ${r.level}: within one level only ${pct(r.near)}`);
  // Too high is worse than too low for a young child: misses should mostly be one level too low or too high, rarely more
  assert.ok(mean(careless, "near") >= 0.8, `careless child: within one level ${pct(mean(careless, "near"))}`);
});

test("in play: 4 of 5 opens the next level; 2 or fewer twice in a row moves back one level", () => {
  assert.equal(roundOutcome(5, 0, 3), "up");
  assert.equal(roundOutcome(4, 1, 3), "up");
  assert.equal(roundOutcome(3, 1, 3), "stay");
  assert.equal(roundOutcome(2, 0, 3), "stay", "one weak round: try again");
  assert.equal(roundOutcome(2, 1, 3), "down", "second weak round in a row: one level back");
  assert.equal(roundOutcome(0, 5, 0), "stay", "level 1 is the floor");
});
