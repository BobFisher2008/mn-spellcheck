import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize } from "../../src/core/tokenizer.ts";

const words = (s: string, o = {}) => tokenize(s, o).map((t) => t.word);

test("splits Mongolian Cyrillic words and reports UTF-16 offsets", () => {
  const text = "Монгол хэлний зөв бичих дүрэм.";
  const toks = tokenize(text);
  assert.deepEqual(toks.map((t) => t.word), ["Монгол", "хэлний", "зөв", "бичих", "дүрэм"]);
  for (const t of toks) assert.equal(text.slice(t.start, t.end), t.text);
});

test("keeps internal hyphens (reduplication) as one token", () => {
  assert.deepEqual(words("сайн-сайхан өдөр"), ["сайн-сайхан", "өдөр"]);
});

test("skips pure-Latin words but checks mixed-script look-alikes", () => {
  // "мoнгол" below contains a LATIN small letter o (U+006F)
  assert.deepEqual(words("Hello world мoнгол"), ["мoнгол"]);
});

test("numeral suffixes are single numeric-suffix tokens", () => {
  const toks = tokenize("2024-нд 3.5%-иар");
  assert.deepEqual(toks.map((t) => [t.word, t.kind]), [
    ["2024-нд", "numeric-suffix"],
    ["3.5%-иар", "numeric-suffix"],
  ]);
});

test("suffixes on Latin words and initialisms are skipped (pronunciation unknown)", () => {
  assert.deepEqual(words("Outlook-д нээнэ, USB-ийн диск, manifest-ийг татна"), ["нээнэ", "диск", "татна"]);
});

test("soft hyphen is kept in the span but removed for lookup", () => {
  const text = "үс­гийн";
  const [t] = tokenize(text);
  assert.ok(t);
  assert.equal(t.text, text);
  assert.equal(t.word, "үсгийн");
  assert.equal(t.end - t.start, text.length);
});

test("skips URLs, e-mail addresses, mentions and hashtags", () => {
  assert.deepEqual(
    words("https://мэдээ.mn/хуудас бат@жишээ.mn #монгол @бат зөв"),
    ["зөв"],
  );
});

test("ignores ALL-CAPS abbreviations by default, configurable", () => {
  assert.deepEqual(words("МУИС оюутан"), ["оюутан"]);
  assert.deepEqual(words("МУИС оюутан", { ignoreUppercase: false }), ["МУИС", "оюутан"]);
});

test("ignores single letters", () => {
  assert.deepEqual(words("а б в үг"), ["үг"]);
});

test("identifier-like runs (abc2024-нд) are skipped entirely", () => {
  assert.deepEqual(words("abc2024-нд"), []);
});
