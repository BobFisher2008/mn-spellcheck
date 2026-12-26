// The build without a voice, played by touch as a child would who has only the screen to go by.
//   npm run build:games && node --test test/e2e/silent.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "games");
const SHOTS = process.env.SHOTS;
const skip = existsSync(join(DIR, "audio")) && "this build has a voice";
const executablePath = process.env.BROWSER_PATH ?? [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "Application", "chrome.exe"),
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => existsSync(p));
const skill = { n: 3, ok: 3, box: 2, due: 0 };
const known = (ids) => ({ v: 1, letters: Object.fromEntries([...ids].map((l) => [l, { met: 1, skills: { see: skill, match: skill, trace: skill } }])), stars: 5, stickers: [...ids], awards: ["letter-1", "valley-1", "word-1"], words: [], lessons: 1, days: [], activity: {}, settings: { muted: false, openAll: false } });

let browser;
const errors = [];
before(async () => {
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADLESS !== "0", args: ["--no-first-run", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
});
after(() => browser?.close());

async function open(width = 390, height = 844, letters = null) {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width, height, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => { if (/audio|\.mp3/.test(r.url())) errors.push(`asked for ${r.url()}`); });
  await page.evaluateOnNewDocument((s) => { if (s && !localStorage["mn-kids-letters-v1"]) localStorage.setItem("mn-kids-letters-v1", s); }, letters && JSON.stringify(letters));
  await page.goto(pathToFileURL(join(DIR, "index.html")).href + "?app=1");
  await page.waitForSelector(".door");
  const p = {
    page, settle: (ms) => new Promise((r) => setTimeout(r, ms)),
    wait: (sel) => page.waitForSelector(sel, { timeout: 15000 }),
    tap: async (sel, i = 0) => { const e = (await page.$$(sel))[i]; assert.ok(e, `${sel} #${i}`); await e.tap(); },
    bubble: () => page.$eval(".says", (b) => (b.hidden ? "" : b.textContent)),
    says: (re) => page.waitForFunction((src) => { const b = document.querySelector(".says"); return b && !b.hidden && new RegExp(src).test(b.textContent); }, { timeout: 15000 }, re.source),
    shot: async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}-${width}.png`) }); } },
  };
  return p;
}
async function write(p) {
  await p.page.waitForFunction(() => document.querySelector(".pad:not(.showing):not(.done)") && document.querySelector(".trace .show"), { timeout: 25000 });
  const strokes = await p.page.$$eval(".pad .ink path", (paths) => paths.map((path) => {
    const m = path.getScreenCTM(), n = path.getTotalLength();
    return Array.from({ length: 41 }, (_, i) => { const q = path.getPointAtLength((n * i) / 40); return [q.x * m.a + m.e, q.y * m.d + m.f]; });
  }));
  for (const s of strokes) {
    await p.page.touchscreen.touchStart(...s[0]);
    for (const q of s.slice(1)) await p.page.touchscreen.touchMove(...q);
    await p.page.touchscreen.touchEnd();
  }
  await p.wait(".pad.done");
}
/** Picks the choice that is `id`, or the picture that begins with it. */
async function choose(p, id, missFirst = false) {
  await p.wait(".choices:not(.over) .choice");
  const keys = await p.page.$$eval(".choice", (c) => c.map((b) => b.dataset.key));
  if (missFirst) { await p.tap(".choice", keys.findIndex((k) => !k.startsWith(id))); await p.says(/Дахиад оролдоорой/); }
  await p.tap(".choice", keys.findIndex((k) => k.startsWith(id)));
  await p.wait(".choice.right");
  await p.page.waitForFunction(() => !document.querySelector(".choices.over"), { timeout: 15000 });
  return keys;
}
/** The bubble must not lie on anything to press, nor leave the screen. */
async function clear(p, what) {
  await p.settle(450);
  const bad = await p.page.evaluate(() => {
    const b = document.querySelector(".says");
    if (!b || b.hidden) return [];
    const r = b.getBoundingClientRect(), out = [];
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(`off the screen ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    for (const e of document.querySelectorAll("button:not(.pal), .board, .place, .slot, .model")) {
      const q = e.getBoundingClientRect();
      if (q.width && q.left < r.right - 2 && q.right > r.left + 2 && q.top < r.bottom - 2 && q.bottom > r.top + 2) out.push(`on ${e.className}`);
    }
    return out;
  });
  assert.deepEqual(bad, [], what);
}

test("no recordings, voice check or speech controls are in this build", { skip }, async () => {
  assert.deepEqual(readdirSync(DIR).filter((f) => /audio|review/.test(f)), []);
  assert.doesNotMatch(readFileSync(join(DIR, "sw.js"), "utf8"), /mp3|review/);
});

test("the first lesson from start to finish without a sound", { skip, timeout: 90000 }, async () => {
  const p = await open();
  await p.tap(".start");
  await p.says(/Үсгээ дараарай/);
  await p.shot("meet");
  await p.tap(".big-letter");
  for (let i = (await p.page.$$(".meet .pic")).length; i--;) await p.tap(".meet .pic", i);
  assert.equal(await p.bubble(), "", "makes room for the go-on button");
  await p.tap(".meet .go");
  await p.says(/Одоо чи бичээрэй/);
  await p.shot("trace");
  await write(p);
  await write(p);
  await p.says(/Энэ үсгийг олоорой/);
  await p.shot("find");
  await choose(p, "а", true);
  await p.says(/Жижиг үсгийг нь олоорой/);
  await choose(p, "а");
  await p.says(/Аль зураг энэ үсгээр эхэлдэг/);
  await p.shot("picture");
  await choose(p, "а");
  await p.says(/алимыг өгөөрэй/);
  assert.equal(await p.page.$$eval(".says .art svg", (s) => s.length), 2, "the letter to look for is shown, big and small");
  await p.shot("feed");
  const labels = await p.page.$$eval(".apple", (a) => a.map((b) => b.getAttribute("aria-label").toLowerCase()));
  for (const [i, l] of labels.entries()) if (l === "а") await p.tap(".apple", i);
  await p.wait(".sticker.big");
  await p.says(/Шинэ наалт/);
  await p.shot("sticker");
  await p.tap(".prize .go");
  await p.wait(".award .medal");
  await p.tap(".prize .go");
  await p.wait(".sleeper");
  await p.says(/Өнөөдөр сайн сурлаа/);
  await p.settle(900);
  await clear(p, "good-bye");
  await p.shot("bye");
  const s = await p.page.evaluate(() => JSON.parse(localStorage["mn-kids-letters-v1"]));
  assert.deepEqual(Object.keys(s.letters["а"].skills).sort(), ["match", "see", "trace"]);
  assert.equal(s.letters["а"].skills.see.n, 3, "found, by picture, and in the apple game");
  assert.equal(s.letters["а"].skills.see.ok, 2, "a missed first try is remembered");
  assert.deepEqual(s.stickers, ["а"]);
});

test("a letter met before is asked by a picture that begins with it; nothing offers to be listened to", { skip, timeout: 60000 }, async () => {
  const p = await open(390, 844, known("аонмл"));
  await p.tap(".door", 0);
  await p.tap(".stone", 2);
  await p.wait(".act.find");
  assert.equal(await p.page.$(".act.listen"), null);
  await p.tap(".act.find");
  await p.says(/Ямар үсгээр эхэлдэг вэ/);
  await clear(p, "by picture");
  await p.shot("by-picture");
  assert.equal(await p.page.$(".speaker"), null);
  await choose(p, "н");
  await choose(p, "н");
  await choose(p, "н");
  await p.wait(".act.find");
});

test("the bubble covers nothing, on phones, tablets and computers", { skip, timeout: 100000 }, async () => {
  const store = known("аонмлус");
  await Promise.all([[360, 640], [390, 844], [768, 1024], [1024, 768], [1366, 768], [844, 390]].map(async ([w, h]) => {
    const p = await open(w, h, store);
    const back = async (n) => { for (let i = 0; i < n; i++) await p.page.evaluate(() => { window.mnKidsBack(); }); await p.wait(".door"); };
    for (const [i, sel] of [[0, ".apple"], [1, ".card"], [2, ".bush"], [3, ".strip"]]) {
      await p.tap(".door", 1); await p.wait(".act"); await p.tap(".act", i); await p.wait(sel);
      await clear(p, `game ${i + 1} at ${w}x${h}`);
      await p.shot(`game${i + 1}`);
      await back(2);
    }
    for (const [a, sel] of [["meet", ".big-letter"], ["trace", ".trace .show"], ["find", ".choice"], ["word", ".tile"]]) {
      await p.tap(".door", 0); await p.wait(".stone"); await p.tap(".stone", 0); await p.wait(".act"); await p.tap(`.act.${a}`); await p.wait(sel);
      await clear(p, `${a} at ${w}x${h}`);
      await p.shot(a);
      await back(3);
    }
  }));
});

test("the adults' page says there is no voice yet and shows no listening score", { skip, timeout: 30000 }, async () => {
  const p = await open(390, 844, known("аон"));
  await p.tap(".round", 0);
  const [a, b] = (await p.page.$eval(".sum", (e) => e.textContent)).match(/\d+/g).map(Number);
  await p.page.type("#sum", String(a * b));
  await p.tap(".gate .btn");
  await p.wait(".abc");
  const text = await p.page.$eval(".adults", (e) => e.textContent);
  assert.match(text, /дуу хоолой хараахан алга/);
  assert.doesNotMatch(text, /Сонсож таних|Дуу шалгах/i);
});

test("no errors, and no recording was asked for", { skip }, () => assert.deepEqual([...new Set(errors)], []));
