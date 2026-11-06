import { test } from "node:test";
import assert from "node:assert/strict";
import { SpellSession } from "../../src/core/session.ts";
import type { SpellEngine } from "../../src/core/engine.ts";

function fakeEngine(known: string[]): SpellEngine & { lookups: number } {
  const dict = new Set(known);
  return {
    lookups: 0,
    spell(w) {
      this.lookups++;
      return dict.has(w);
    },
    suggest(w) {
      return [...dict].filter((d) => d[0] === w[0]);
    },
    add(w) {
      dict.add(w);
    },
    remove(w) {
      dict.delete(w);
    },
    dispose() {},
  };
}

test("reports misspelled spans with offsets", () => {
  const s = new SpellSession(fakeEngine(["монгол", "хэл"]));
  const text = "монгол хэл бичигг";
  assert.deepEqual(s.check(text), [{ start: 11, end: 17, text: "бичигг", word: "бичигг" }]);
});

test("caches lookups", () => {
  const e = fakeEngine(["үг"]);
  const s = new SpellSession(e);
  s.check("үг үг үг алдаа алдаа");
  assert.equal(e.lookups, 2);
});

test("ignore-all and personal dictionary suppress issues", () => {
  const e = fakeEngine([]);
  const s = new SpellSession(e);
  assert.equal(s.check("Батмөнх Дорж").length, 2);
  s.ignore("Батмөнх");
  s.addWord("Дорж");
  assert.equal(s.check("Батмөнх Дорж").length, 0);
  assert.deepEqual(s.personalWords(), ["Дорж"]);
  s.removeWord("Дорж");
  assert.equal(s.check("Дорж").length, 1);
});

test("setPersonalWords syncs adds and removes", () => {
  const s = new SpellSession(fakeEngine([]));
  s.setPersonalWords(["а1", "б2"].map((x) => "үг" + x));
  s.setPersonalWords(["үгб2", "үгв3"]);
  assert.deepEqual(s.personalWords(), ["үгб2", "үгв3"]);
});

test("hyphenated word accepted when every part is correct; numeric suffix is not split", () => {
  const s = new SpellSession(fakeEngine(["сайн", "сайхан", "нд"]));
  assert.deepEqual(s.check("сайн-сайхан").length, 0);
  assert.deepEqual(s.check("сайн-сайхн").map((i) => i.word), ["сайн-сайхн"]);
  // "нд" being a known string must not make "2024-нд" pass
  assert.deepEqual(s.check("2024-нд").map((i) => i.word), ["2024-нд"]);
});

test("suggestions are de-duplicated and capped", () => {
  const s = new SpellSession(fakeEngine(["ба", "бб", "бв", "бг", "бд", "бе", "бж", "бз"]), { maxSuggestions: 3 });
  assert.equal(s.suggest("бх").length, 3);
});
