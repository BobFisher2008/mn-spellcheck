/** The rules that decide what a child practises, checked on hand-made and simulated children. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ORDER, soundsAlike, VALLEYS } from "../../src/kids/content/alphabet.ts";
import { MAX_SHAKY, openGames, planLesson, type Step } from "../../src/kids/core/lesson.ts";
import { choicesFor, distractors, dueLetters, meet, metLetters, needsPractice, nextNew, record, skillsOf, status, valleyOpen, WAIT, type Letters, type Skill } from "../../src/kids/core/mastery.ts";
import { addTime, empty, load, newAwards, newStickers, save, STORE } from "../../src/kids/core/store.ts";

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const all = (l: Letters, id: string, right: boolean, day: number, times = 1) => {
  for (let i = 0; i < times; i++) for (const s of skillsOf(id)) l = record(l, id, s, right, day);
  return l;
};

test("a letter is known after two right first tries in every skill, and mastered only over days", () => {
  let l = all({}, "а", true, 10);
  assert.equal(status(l, "а"), "learning");
  l = all(l, "а", true, 10);
  assert.equal(status(l, "а"), "known");
  l = all(l, "а", true, 10, 20);
  assert.equal(status(l, "а"), "known", "one long sitting is not mastery");
  l = all(l, "а", true, 11);
  l = all(l, "а", true, 11 + WAIT[3]);
  assert.equal(status(l, "а"), "mastered");
});

test("a miss brings the letter back sooner but never below the start", () => {
  let l = all({}, "а", true, 1, 2);
  l = record(l, "а", "see", false, 2);
  assert.equal(l["а"]!.skills.see!.box, 0);
  l = record(l, "а", "see", false, 2);
  assert.equal(l["а"]!.skills.see!.box, 0);
  assert.equal(l["а"]!.skills.see!.due, 2, "due the same day");
  assert.equal(l["а"]!.skills.hear!.box, 2, "other skills keep their place");
});

test("signs are judged only on what can be asked about them", () => {
  assert.ok(!skillsOf("ь").includes("hear"));
  assert.equal(status(all({}, "ь", true, 1, 2), "ь"), "known");
});

test("wrong choices: never the answer, never doubles, never a sound-alike by ear", () => {
  let l: Letters = {};
  for (const id of ORDER) l = all(l, id, true, 1, 2);
  for (const known of [{}, l]) for (const id of ORDER) for (const s of skillsOf(id) as Skill[]) for (let seed = 1; seed < 6; seed++) {
    const d = distractors(known, id, s, 5, rng(seed));
    assert.equal(d.length, 5, `${id} ${s}`);
    assert.equal(new Set([id, ...d]).size, 6);
    if (s === "hear") assert.ok(d.every((x) => !soundsAlike(id, x)), `${id}: ${d}`);
  }
});

test("questions start with 2 choices and grow to 4", () => {
  let l: Letters = {};
  assert.equal(choicesFor(l, "а", "see"), 2);
  l = record(l, "а", "see", true, 1);
  assert.equal(choicesFor(l, "а", "see"), 3);
  for (const d of [1, 2, 6]) l = record(l, "а", "see", true, d);
  assert.equal(choicesFor(l, "а", "see"), 4);
});

test("the first lesson: meet, trace, find and listen to А, then play", () => {
  const p = planLesson({}, 1, 0, rng(1));
  assert.equal(p.letter, "а");
  assert.deepEqual(p.steps.slice(0, 4).map((s) => s.kind), ["meet", "trace", "find", "listen"]);
  assert.equal(p.steps[p.steps.length - 1]!.kind, "feed");
});

test("a lesson left half way starts with the same letter again", () => {
  const l = meet({}, "а", 1);
  assert.equal(planLesson(l, 1, 0, rng(1)).letter, "а");
  assert.equal(planLesson(l, 2, 0, rng(1)).letter, "а");
});

test("too many shaky letters: no new letter until they are steadier", () => {
  let l: Letters = {};
  for (const id of ORDER.slice(0, MAX_SHAKY)) l = all(l, id, false, 1);
  const p = planLesson(l, 2, 5, rng(2));
  assert.equal(p.letter, null);
  assert.equal(p.steps[0]!.kind, "review");
  assert.ok(needsPractice(all(l, "а", false, 2, 2)).includes("а"));
});

test("valleys open after three letters of the one before, or all at once for an adult", () => {
  let l: Letters = {};
  assert.equal(valleyOpen(l, 0), true);
  assert.equal(valleyOpen(l, 1), false);
  for (const id of VALLEYS[0]!.slice(0, 3)) l = meet(l, id, 1);
  assert.equal(valleyOpen(l, 1), true);
  assert.equal(valleyOpen({}, 6, true), true);
});

/** Plays every step of a lesson with a chance of being right first time. */
function play(l: Letters, steps: Step[], day: number, p: (id: string, s: Skill) => number, r: () => number): Letters {
  const ask = (id: string, s: Skill) => { if (skillsOf(id).includes(s)) l = record(l, id, s, r() < p(id, s), day); };
  for (const s of steps) {
    if (s.kind === "review") for (const id of s.letters) ask(id, skillsOf(id).slice().sort((a, b) => (l[id]!.skills[a]?.box ?? 0) - (l[id]!.skills[b]?.box ?? 0))[0]!);
    else if (s.kind === "meet") l = meet(l, s.letter, day);
    else if (s.kind === "trace") { ask(s.letter, "trace"); ask(s.letter, "trace"); }
    else if (s.kind === "find") { ask(s.letter, "see"); ask(s.letter, "match"); ask(s.letter, "see"); }
    else if (s.kind === "listen") { ask(s.letter, "hear"); ask(s.letter, "hear"); }
  }
  return l;
}

test("simulated children, one lesson a day: all meet the alphabet; a struggling child gets more practice, not a wall", () => {
  const days = (p: number, seed: number) => {
    const r = rng(seed);
    let l: Letters = {}, longest = 0;
    for (let d = 1; d <= 400; d++) {
      const plan = planLesson(l, d, d, r);
      longest = Math.max(longest, plan.steps.length);
      assert.ok(plan.steps.length >= 3 && plan.steps.length <= 7, `day ${d}: ${plan.steps.length} steps`);
      l = play(l, plan.steps, d, () => p, r);
      if (!nextNew(l)) return { d, met: metLetters(l).length };
    }
    return { d: Infinity, met: metLetters(l).length };
  };
  const quick = days(0.95, 3), usual = days(0.8, 3), slow = days(0.6, 3);
  console.log(`days to meet 35 letters: 95% right ${quick.d}, 80% ${usual.d}, 60% ${slow.d}`);
  assert.ok(quick.d <= 60 && usual.d < slow.d && slow.d < 400);
});

test("letters come back after a break, weakest first", () => {
  let l = all(all({}, "а", true, 1, 2), "о", false, 1);
  assert.deepEqual(dueLetters(l, 1), [], "not on the day they are met");
  assert.deepEqual(dueLetters(l, 2), ["о", "а"]);
});

test("progress survives saving, and damaged or missing storage starts clean", () => {
  const box: Record<string, string> = {};
  const s = { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => { box[k] = v; } };
  let k = empty();
  k = { ...k, letters: all({}, "а", true, 1), stars: 4 };
  save(k, s);
  assert.deepEqual(load(s), k);
  assert.deepEqual(Object.keys(box), [STORE], "the spelling game's record is not touched");
  box[STORE] = "{broken";
  assert.deepEqual(load(s), empty());
  assert.deepEqual(load(null), empty());
  assert.ok(!/name|age|birth|photo/i.test(Object.keys(empty()).join()), "nothing personal is kept");
});

test("stickers reward trying everything once, right or not; medals are never lost", () => {
  let k = { ...empty(), letters: all({}, "а", false, 1) };
  assert.deepEqual(newStickers(k), ["а"]);
  k = { ...k, stickers: ["а"] };
  assert.deepEqual(newStickers(k), []);
  assert.deepEqual(newAwards(k), ["letter-1"]);
  assert.deepEqual(newAwards({ ...k, awards: ["letter-1"] }), []);
});

test("time is added per day and old days are dropped", () => {
  let k = empty();
  for (let d = 1; d <= 120; d++) k = addTime(k, d, 60, 1);
  k = addTime(k, 120, 30);
  assert.ok(k.days.length <= 90);
  assert.deepEqual(k.days[k.days.length - 1], { day: 120, seconds: 90, lessons: 1 });
});

test("games open one by one", () => {
  assert.deepEqual(openGames(1), ["feed"]);
  assert.deepEqual(openGames(3), ["feed", "pairs"]);
  assert.equal(openGames(5).length, 4);
  assert.equal(openGames(0, true).length, 4);
});

test("letters learnt before the app could speak are not started over: listening joins their reviews", () => {
  let l: Letters = {};
  for (const id of ORDER.slice(0, 6)) for (let i = 0; i < 2; i++) for (const s of skillsOf(id).filter((s) => s !== "hear")) l = record(l, id, s, true, 1);
  const p = planLesson(l, 2, 6, rng(1));
  assert.equal(p.letter, null, "hearing catches up before anything new");
  assert.equal(p.steps[0]!.kind, "review");
  assert.ok(p.steps.some((s) => s.kind === "listen"));
  assert.ok(!p.steps.some((s) => s.kind === "meet"));
  // One lesson left before listening is still finished first
  l = record(record(record({}, "а", "trace", true, 1), "а", "see", true, 1), "а", "match", true, 1);
  assert.equal(planLesson(l, 2, 1, rng(1)).letter, "а");
});
