/**
 * Engine integration tests: real Hunspell (WASM) + the shipped dictionary.
 *
 *   npm run test:engine               # 2018-standard build (default, shipped)
 *   DICT=mn_MN npm run test:engine    # upstream dict-mn
 *
 * Expectations were established against Hunspell 1.7.3 and cross-checked with
 * spylls and the 2018 «журамласан толь» (see docs/TEST_REPORT.md).
 */
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine, type HunspellEngine } from "../../src/engine/hunspell.ts";
import { SpellSession } from "../../src/core/session.ts";

const VARIANT = process.env.DICT ?? "mn_MN_2018";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dictionaries");
const DICT = join(ROOT, VARIANT);
let engine: HunspellEngine;
const stderr: string[] = [];
let origWrite: typeof process.stderr.write;

before(async () => {
  origWrite = process.stderr.write.bind(process.stderr);
  process.stderr.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
    stderr.push(String(chunk));
    return (origWrite as (...a: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof process.stderr.write;
  engine = await createHunspellEngine({
    aff: readFileSync(join(DICT, "mn_MN.aff")),
    dics: [readFileSync(join(DICT, "mn_MN.dic")), readFileSync(join(ROOT, "mn_MN", "supplement.dic"))],
  });
});
after(() => {
  process.stderr.write = origWrite;
  engine?.dispose();
});

const ok = (w: string) => assert.ok(engine.spell(w), `expected accepted: ${w}`);
const bad = (w: string) => assert.equal(engine.spell(w), false, `expected rejected: ${w}`);

describe(`common behaviour (${VARIANT})`, () => {
  test("loads without Hunspell file or table errors", () => {
    assert.ok(!stderr.some((s) => /cannot open|table is corrupt|error:/.test(s)), stderr.join(""));
  });

  test("accepts common correct words", () => {
    for (const w of "Монгол хэлний зөв бичих дүрэм Энэ өгүүлбэрт үг бий Сайн байна уу Өнөөдөр сайхан өдөр".split(" ")) ok(w);
  });

  test("rejects typos and suggests the intended word first", () => {
    for (const [b, g] of [["алдаатаай", "алдаатай"], ["өгуулбэр", "өгүүлбэр"], ["монгл", "монгол"]] as const) {
      bad(b);
      assert.equal(engine.suggest(b)[0], g, b);
    }
  });

  test("Latin look-alike letters inside a Cyrillic word are caught (REP table)", () => {
    const mixed = "мoнгол"; // Latin small o
    bad(mixed);
    assert.ok(engine.suggest(mixed).includes("монгол"));
  });

  test("numeral + suffix agreement", () => {
    for (const w of ["5-ын", "4-т", "24-т", "25-ын", "1990-ээд", "2024-нд", "100-д"]) ok(w);
    for (const w of ["5-ийн", "4-д"]) bad(w);
  });

  test("руу/рүү (supplement) and луу/лүү accepted", () => {
    for (const w of ["руу", "рүү", "луу", "лүү"]) ok(w);
  });

  test("proper nouns need capitals", () => {
    ok("Улаанбаатар");
    ok("УЛААНБААТАР");
    bad("улаанбаатар");
  });

  test("personal dictionary add/remove at runtime", () => {
    const w = "Зөвбичигч";
    bad(w);
    engine.add(w);
    ok(w);
    engine.remove(w);
    bad(w);
  });

  test("session over real engine: offsets, hyphen fallback, numerals", () => {
    const s = new SpellSession(engine);
    const text = "Би 2024-нд гэр рүү алдаатаай захиа бичсэн. Сайн-сайхан өдөр.";
    const issues = s.check(text);
    assert.deepEqual(issues.map((i) => i.word), ["алдаатаай"]);
    assert.equal(text.slice(issues[0]!.start, issues[0]!.end), "алдаатаай");
  });
});

describe("2018 standard («Монгол хэлний зөв бичих дүрмийн журамласан толь»)", { skip: VARIANT !== "mn_MN_2018" }, () => {
  test("2018 forms are accepted", () => {
    for (const w of ["авлига", "авлигач", "товьёг", "эмхэтгэл", "цомхотгол", "эрвээхэй", "дэгдээхэй", "билиг", "будилаан", "палхгана", "Төвөд", "төвөдийн", "ойрадын", "зүрчиний", "босс", "бэлгэ"]) ok(w);
  });

  test("superseded spellings are rejected and suggest the 2018 form", () => {
    const cases: [string, string][] = [
      ["авилга", "авлига"], ["товъёг", "товьёг"], ["эрвээхий", "эрвээхэй"], ["будлиан", "будилаан"],
      ["палхагна", "палхгана"], ["пижгэнэгд", "пижигнэгд"], ["авилгажих", "авлигажих"],
    ];
    for (const [old, now] of cases) {
      bad(old);
      assert.ok(engine.suggest(old).slice(0, 3).includes(now), `${old} → ${engine.suggest(old).join(", ")}`);
    }
  });

  test("spellings the book marks with × are rejected", () => {
    for (const w of ["эмхтгэл", "гэрлүү", "нэгбүр", "ойрдын", "Түвд"]) bad(w);
  });

  test("homographs and look-alikes that are valid in 2018 are kept", () => {
    // түвд- (to restrain oneself) is a 2018 verb; бэлэг (gift) and бэлгэ (sign) are both valid;
    // монополи follows rule 2.4; the others are common words a naive look-alike match would break.
    for (const w of ["түвд", "бэлэг", "монополи", "өөрсөд", "будуулах", "гранит", "болгох", "гоёчих"]) ok(w);
  });
});

describe("upstream dict-mn behaviour", { skip: VARIANT !== "mn_MN" }, () => {
  test("follows the 1983 Damdinsüren spellings", () => {
    ok("авилга");
    ok("товъёг");
    bad("авлига");
  });
});
