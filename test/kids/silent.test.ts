// The rules in a build without a voice: nothing may depend on listening.
import { test } from "node:test";
import assert from "node:assert/strict";

(globalThis as unknown as { HAS_VOICE: boolean }).HAS_VOICE = false; // as build.mjs does, before anything loads
globalThis.addEventListener ??= () => {}; // ui/dom.ts listens to the page
const { ORDER } = await import("../../src/kids/content/alphabet.ts");
const { LINES } = await import("../../src/kids/content/speech.ts");
const { planLesson } = await import("../../src/kids/core/lesson.ts");
const { record, skillsOf, status, metLetters, meet } = await import("../../src/kids/core/mastery.ts");
type Letters = import("../../src/kids/core/mastery.ts").Letters;
const { asked, praised } = await import("../../src/kids/ui/bubble.ts");

test("no letter is judged by ear, and all 35 can be learnt and mastered", () => {
  let l: Letters = {};
  for (let day = 1; day < 400; day++) {
    const p = planLesson(l, day, day);
    assert.ok(!p.steps.some((s) => s.kind === "listen"), `day ${day}`);
    assert.ok(p.steps.length >= 3, `day ${day}: ${p.steps.length} steps`);
    if (p.letter) l = meet(l, p.letter, day);
    for (const id of [...(p.letter ? [p.letter] : []), ...p.steps.flatMap((s) => (s.kind === "review" ? s.letters : "letter" in s ? [s.letter] : []))]) for (const s of skillsOf(id)) l = record(record(l, id, s, true, day), id, s, true, day);
  }
  assert.equal(metLetters(l).length, 35);
  for (const id of ORDER) { assert.ok(!skillsOf(id).includes("hear")); assert.equal(status(l, id), "mastered", id); }
});

test("written instructions: nobody is told to listen, and the answer is not given away", () => {
  for (const id of Object.keys(LINES)) assert.doesNotMatch(asked([id]).text, /сонс|авиа/i, id);
  assert.equal(asked(["spell", "word:алим"]).art, "");
  assert.doesNotMatch(asked(["spell", "word:алим"]).text, /алим/);
  assert.match(asked(["hunt", "name:а"]).art, /<svg/, "the letter to hunt for is shown");
  assert.match(praised(["good1", "word:алим"]), /Алим/, "once built, the word can be read");
});
