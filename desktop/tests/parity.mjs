// Parity test: node desktop/tests/parity.mjs <input.txt> [maxSuggestWords] [exe ...]
// Runs the TypeScript session (WASM Hunspell, src/core) and the desktop C# session (native
// Hunspell via Parity.exe) on the same lines and fails on any difference in flagged spans or
// suggestions. Default exes: dist/desktop/tests/Parity-x64.exe and Parity-x86.exe.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine } from "../../src/engine/hunspell.ts";
import { SpellSession } from "../../src/core/session.ts";
import { checkRules } from "../../src/core/rules.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const [input, maxArg, ...exeArgs] = process.argv.slice(2);
if (!input) throw new Error("usage: parity.mjs <input.txt> [maxSuggestWords] [exe ...]");
const maxSuggest = Number(maxArg ?? 300);
const DICT = join(ROOT, "dictionaries", process.env.DICT ?? "mn_MN_2018");
const exes = exeArgs.length ? exeArgs : ["x64", "x86"].map((a) => join(ROOT, "dist", "desktop", "tests", `Parity-${a}.exe`));

// TypeScript side
const engine = await createHunspellEngine({
  aff: readFileSync(join(DICT, "mn_MN.aff")),
  dics: [readFileSync(join(DICT, "mn_MN.dic")), readFileSync(join(DICT, "supplement.dic"))],
});
const session = new SpellSession(engine);
let lines = readFileSync(input, "utf8").split(/\r?\n/);
if (lines.at(-1) === "") lines.pop(); // File.ReadAllLines drops the trailing empty line too
// test/rules/cases.tsv: check the text column only (same as Parity.cs CaseTexts)
if (input.endsWith(".tsv")) lines = lines.filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t")).filter((c) => c.length > 2).map((c) => c[2]);
let out = "";
const words = [];
const seen = new Set();
let t0 = Date.now();
lines.forEach((line, i) => {
  for (const issue of session.check(line)) {
    out += `I\t${i}\t${issue.start}\t${issue.end}\t${issue.word}\n`;
    if (!seen.has(issue.word)) { seen.add(issue.word); words.push(issue.word); }
  }
  for (const r of checkRules(line)) out += `R\t${i}\t${r.start}\t${r.end}\t${r.rule}\t${r.replacements[0]}\n`;
});
const checkMs = Date.now() - t0;
t0 = Date.now();
for (const w of words.slice(0, maxSuggest)) out += `S\t${w}\t${session.suggest(w).join("|")}\n`;
console.log(`wasm: check ${lines.length} lines ${checkMs} ms, suggest ${Math.min(words.length, maxSuggest)} words ${Date.now() - t0} ms`);

// Desktop side(s)
const dir = mkdtempSync(join(tmpdir(), "mn-parity-"));
let failed = false;
for (const exe of exes) {
  const outFile = join(dir, "desktop.tsv");
  const r = spawnSync(exe, [DICT, input, outFile, String(maxSuggest)], { encoding: "utf8" });
  if (r.status !== 0) { console.log(`FAIL ${exe}: exit ${r.status}\n${r.stderr}${r.stdout}`); failed = true; continue; }
  process.stdout.write(r.stdout);
  const theirs = readFileSync(outFile, "utf8");
  const a = out.split("\n"), b = theirs.split("\n");
  const issuesA = a.filter((l) => l.startsWith("I")).length, rulesA = a.filter((l) => l.startsWith("R")).length, sugA = a.filter((l) => l.startsWith("S")).length;
  const diffs = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffs.push(`  line ${i + 1}\n    wasm:    ${a[i] ?? "(none)"}\n    desktop: ${b[i] ?? "(none)"}`);
  if (diffs.length) {
    failed = true;
    writeFileSync(join(dir, "wasm.tsv"), out);
    console.log(`DIFF ${exe}: ${diffs.length} differing lines (first 10 below; files in ${dir})\n${diffs.slice(0, 10).join("\n")}`);
  } else console.log(`OK   ${exe}: identical (${issuesA} flagged spans, ${rulesA} rule findings, ${sugA} suggestion lists)`);
}
process.exit(failed ? 1 : 0);
