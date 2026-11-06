import { test } from "node:test";
import assert from "node:assert/strict";
import { occurrenceIndex } from "../../src/office/common.ts";

test("occurrenceIndex counts non-overlapping substring matches like Word search", () => {
  const t = "алдаатаайх нь алдаатаай байна";
  assert.equal(occurrenceIndex(t, "алдаатаай", 0), 0);
  assert.equal(occurrenceIndex(t, "алдаатаай", 14), 1);
  assert.equal(occurrenceIndex(t, "алдаатаай", 5), -1, "not a match start");
  assert.equal(occurrenceIndex("аааа", "аа", 2), 1, "non-overlapping");
  assert.equal(occurrenceIndex("аааа", "аа", 1), -1, "overlapping start is not reported by search");
});
