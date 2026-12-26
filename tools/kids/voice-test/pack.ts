/**
 * The narrator test: two people read the same two pages, and children choose whom to play with again.
 *   node tools/kids/voice-test/pack.ts sheets              what to print, into dist/voice-test
 *   node tools/kids/voice-test/pack.ts page <folder>       the test as one file, from the recordings А1, А20, Б1, Б20
 *   node tools/kids/voice-test/pack.ts rehearsal           the same with the computer voice, to try it out. Not for children
 * How to run it and read the result: docs/kids/VOICE.md. Needs ffmpeg.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import esbuild from "esbuild";
import { importPages } from "../import-voice.ts";
import { fonts } from "../voice-script.ts";
import { NAME, VOICES, type Voice } from "./plan.ts";
import { guide, speakers, testPages } from "./sheets.ts";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", "..", "..");
const files = () => testPages().flatMap((p) => p.lines.map((l) => l.file));

/** Whose recording a file is, from the first letter of its name, typed on either keyboard. */
export const speakerOf = (file: string): Voice | null => (/^[aа]/i.test(file) ? "A" : /^[bбв]/i.test(file) ? "B" : null);

const seconds = (f: string) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout);

async function page(folders: Record<Voice, string>, out: string, rehearsal: boolean) {
  const clips = Object.fromEntries(VOICES.map((v) => [v, Object.fromEntries(files().map((f) => [f, `data:audio/mpeg;base64,${readFileSync(join(folders[v], `${f}.mp3`)).toString("base64")}`]))]));
  const id = createHash("sha256").update(JSON.stringify(clips)).digest("hex").slice(0, 10);
  const js = (await esbuild.build({ entryPoints: [join(HERE, "page.ts")], bundle: true, write: false, minify: true, format: "iife", target: ["es2018", "chrome69"], define: { HAS_VOICE: "true" } })).outputFiles[0]!.text;
  const safe = (s: string) => s.replace(/<\/(script)/gi, "<\\/$1");
  writeFileSync(out, `<!doctype html><html lang="mn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Аль хоолой вэ?</title><style>
${fonts()}
${readFileSync(join(HERE, "page.css"), "utf8")}</style></head><body><div id="app"></div>
<script>window.VOICE_TEST = ${safe(JSON.stringify({ id, rehearsal, clips }))};</script><script>${safe(js)}</script></body></html>`);
  console.log(`${out} (${(readFileSync(out).length / 1e6).toFixed(1)} MB)`);
}

async function main([what, folder]: string[]) {
  const out = join(ROOT, "dist", "voice-test"), cut = { A: join(out, "A"), B: join(out, "B") };
  mkdirSync(out, { recursive: true });
  if (what === "sheets") {
    writeFileSync(join(out, "speakers.html"), speakers());
    writeFileSync(join(out, "guide.html"), guide());
    console.log(`print speakers.html and guide.html from ${out}`);
  } else if (what === "page" && folder) {
    let ok = true;
    rmSync(join(out, "test.html"), { force: true }); // never leave an older test where a failed one was asked for
    for (const v of VOICES) {
      console.log(`\nSpeaker ${NAME[v]}`);
      rmSync(cut[v], { recursive: true, force: true });
      ok = importPages(folder, cut[v], testPages(), (f) => speakerOf(f) === v) && ok;
    }
    const missing = VOICES.flatMap((v) => files().filter((f) => !existsSync(join(cut[v], `${f}.mp3`))).map((f) => `${NAME[v]}: ${f}`));
    if (!ok || missing.length) { console.error(`\nNo test page made: ${missing.length} lines are missing.`); process.exitCode = 1; return; }
    // The importer makes them equally loud; pace is the speaker's own, but a big difference is worth knowing
    const total = (v: Voice) => files().reduce((s, f) => s + seconds(join(cut[v], `${f}.mp3`)), 0), a = total("A"), b = total("B");
    console.log(`\nPace: ${NAME.A} ${a.toFixed(0)} s, ${NAME.B} ${b.toFixed(0)} s for the same lines${Math.max(a, b) > 1.25 * Math.min(a, b) ? ". One is much slower: children may be choosing the pace, not the voice" : ""}`);
    await page(cut, join(out, "test.html"), false);
  } else if (what === "rehearsal") {
    // One computer voice, and the same made deeper: enough to try the screens, useless as a comparison
    const from = join(ROOT, "src", "kids", "audio", "generated"), deep = join(out, "rehearsal-B");
    mkdirSync(deep, { recursive: true });
    for (const f of files()) {
      const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(from, `${f}.mp3`), "-af", "aresample=24000,asetrate=18500,aresample=24000,atempo=1.297", "-b:a", "64k", join(deep, `${f}.mp3`)]);
      if (r.error || r.status !== 0) throw new Error(r.error ? "ffmpeg is needed: https://ffmpeg.org" : String(r.stderr));
    }
    await page({ A: from, B: deep }, join(out, "rehearsal.html"), true);
  } else { console.error("node tools/kids/voice-test/pack.ts sheets | page <folder with А1, А20, Б1, Б20> | rehearsal"); process.exitCode = 2; }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main(process.argv.slice(2));
