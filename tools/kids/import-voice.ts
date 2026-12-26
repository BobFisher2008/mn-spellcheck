/**
 * Cuts a person's page recordings into the app's clips.
 *   node tools/kids/import-voice.ts <folder with the recordings>
 * Each file holds one page of the script and has the page number in its name (1.m4a, "Page 2.mp3" …).
 * A page is used only if exactly the right number of lines is found in it; otherwise nothing of that
 * page is written and the page is named, because one missed line would shift every clip after it.
 * Needs ffmpeg. Then: npm run build:games, and listen to it all in review.html.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Page } from "./voice-script.ts";

const RATE = 24000, STEP = RATE / 100; // loudness is measured every 10 ms

export type Cut = { from: number; to: number };
export type Found = { cuts: Cut[] } | { problem: string };

/**
 * Finds `n` spoken lines by the longest pauses between them. A line may hold shorter pauses of its
 * own ("Сайн уу! Би Ботго."), so the pauses between lines must stand out clearly from the rest, and be
 * much alike: otherwise a breath inside one line could stand in for a line that was skipped.
 */
export function findLines(w: Float32Array, n: number): Found {
  const e: number[] = [];
  for (let i = 0; i + STEP <= w.length; i += STEP) { let s = 0; for (let k = i; k < i + STEP; k++) s += w[k]! * w[k]!; e.push(Math.sqrt(s / STEP)); }
  if (e.length < 20) return { problem: "the recording is empty" };
  const sorted = [...e].sort((a, b) => a - b), at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))]!;
  const quiet = at(0.1), loud = at(0.97);
  if (loud < quiet * 5 || loud < 0.002) return { problem: "too quiet, or too much noise in the room" };
  const line = Math.max(quiet * 3, loud * 0.04);
  const talk: Cut[] = [];
  e.forEach((x, i) => {
    if (x < line) return;
    const last = talk[talk.length - 1];
    if (last && i - last.to <= 12) last.to = i + 1; else talk.push({ from: i, to: i + 1 });
  });
  const said = talk.filter((t) => t.to - t.from >= 4); // shorter than 40 ms is a click
  if (said.length < n) return { problem: `${said.length} lines found, ${n} expected` };
  const gaps = said.slice(1).map((t, i) => ({ i: i + 1, len: t.from - said[i]!.to })).sort((a, b) => b.len - a.len);
  const between = gaps.slice(0, n - 1), next = gaps[n - 1]?.len ?? 0, least = between[between.length - 1]?.len ?? Infinity;
  if (n > 1 && least < 60) return { problem: `fewer than ${n} lines, or the pauses between them are too short` };
  const usual = between[Math.floor(between.length / 2)]?.len ?? 0;
  if (least < next * 1.3 || least < usual * 0.6) {
    const real = gaps.filter((g) => g.len >= usual * 0.6).length + 1;
    return { problem: `pauses are unclear: about ${real} lines found, ${n} expected` };
  }
  const starts = [0, ...between.map((g) => g.i).sort((a, b) => a - b)];
  return { cuts: starts.map((s, k) => {
    const last = (starts[k + 1] ?? said.length) - 1;
    // Soft first and last sounds (х, с, н) lie just outside the loud part
    return { from: Math.max(0, said[s]!.from - 8) * STEP, to: Math.min(e.length, said[last]!.to + 14) * STEP };
  }) };
}

const ffmpeg = (args: string[], input?: Buffer) => {
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { input, maxBuffer: 1 << 30 });
  if (r.error || r.status !== 0) throw new Error(r.error ? "ffmpeg is needed: https://ffmpeg.org" : String(r.stderr));
  return r.stdout;
};

/** `mine` picks the files to use, for a folder that holds more than one speaker. True if nothing has to be recorded again. */
export function importPages(folder: string, out: string, script: Page[], mine: (file: string) => boolean = () => true): boolean {
  const files = readdirSync(folder).filter((f) => /\.(m4a|mp3|wav|aac|ogg|opus|amr|3gp|flac|mp4|webm)$/i.test(f) && mine(f) && statSync(join(folder, f)).isFile());
  const seen = new Map<number, string>();
  const redo: string[] = [];
  let written = 0;
  mkdirSync(out, { recursive: true });
  for (const f of files.sort()) {
    const no = Number(/\d+/.exec(basename(f))?.[0] ?? NaN), page = script.find((p) => p.page === no);
    if (!page) { redo.push(`${f}: none of the page numbers ${script.map((p) => p.page).join(", ")} in the name`); continue; }
    if (seen.has(no)) { redo.push(`page ${no}: two recordings, ${seen.get(no)} and ${f}; keep one`); continue; }
    seen.set(no, f);
    const raw = ffmpeg(["-i", join(folder, f), "-ac", "1", "-ar", String(RATE), "-af", "highpass=f=70", "-f", "f32le", "-"]);
    const w = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const r = findLines(w, page.lines.length);
    if ("problem" in r) { redo.push(`page ${no} (${f}): ${r.problem}`); continue; }
    r.cuts.forEach(({ from, to }, i) => {
      const x = w.slice(from, to);
      // Every clip equally loud, without clipping, and with soft edges
      let peak = 0, sum = 0;
      for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
      const gain = Math.min(0.11 / Math.sqrt(sum / x.length), 0.95 / peak), fade = RATE * 0.012;
      for (let k = 0; k < x.length; k++) x[k] = x[k]! * gain * Math.min(1, k / fade, (x.length - 1 - k) / fade);
      ffmpeg(["-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-b:a", "64k", "-map_metadata", "-1", join(out, `${page.lines[i]!.file}.mp3`)], Buffer.from(x.buffer));
      written++;
    });
    const s = r.cuts.map((c) => (c.to - c.from) / RATE);
    console.log(`page ${no}: ${page.lines.length} lines, ${Math.min(...s).toFixed(1)} to ${Math.max(...s).toFixed(1)} s`);
  }
  const missing = script.filter((p) => !seen.has(p.page)).map((p) => p.page);
  console.log(`\n${written} clips written to ${out}`);
  if (redo.length) console.log(`\nTo look at or record again:\n- ${redo.join("\n- ")}`);
  if (missing.length) console.log(`\nPages not recorded yet: ${missing.join(", ")}`);
  return !redo.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  if (!process.argv[2]) { console.error("node tools/kids/import-voice.ts <folder with the recordings> [output folder]"); process.exit(2); }
  const script = JSON.parse(readFileSync(join(root, "docs", "kids", "voice-script.json"), "utf8")) as Page[];
  process.exitCode = importPages(process.argv[2], process.argv[3] ?? join(root, "src", "kids", "audio", "recorded"), script) ? 0 : 1;
}
