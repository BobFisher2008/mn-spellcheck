// Letter Learning in real Chrome, opened from file:// as the Android app opens it, played with touch.
// The tests do not look the answers up: they listen to which recording was played, as a child does.
// This is the build with a voice; the silent one is in silent.test.mjs.
//   npm run build:games:voice && node --test test/e2e/letters.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";
import { allClips } from "../../src/kids/content/speech.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = pathToFileURL(join(ROOT, "dist", "games-voice", "index.html")).href + "?app=1";
const SHOTS = process.env.SHOTS;
const executablePath = process.env.BROWSER_PATH ?? [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "Application", "chrome.exe"),
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => existsSync(p));
const CLIP = new Map(allClips().map((c) => [c.file, c.id]));
const LETTERS = "mn-kids-letters-v1", SPELLING = "mn-spellcheck-kids-v2";

let browser;
const errors = [];
before(async () => {
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADLESS !== "0", args: ["--no-first-run", "--autoplay-policy=no-user-gesture-required", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
});
after(() => browser?.close());

/** A phone (or other size) with its own storage. Speech is logged and, to keep the test short, cut to 40 ms. */
async function open({ width = 390, height = 844, store = {}, fast = true } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfailed", (r) => { if (r.failure()?.errorText !== "net::ERR_ABORTED") errors.push(`${r.url()}: ${r.failure()?.errorText}`); });
  await page.evaluateOnNewDocument((store, fast) => {
    if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; for (const k in store) localStorage.setItem(k, JSON.stringify(store[k])); }
    window.said = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.said.push(this.src.split("/").pop().replace(".mp3", ""));
      if (!fast) return play.call(this);
      setTimeout(() => this.onended?.(), 40);
      return Promise.resolve();
    };
  }, store, fast);
  await page.goto(PAGE);
  await page.waitForSelector(".door");
  const p = {
    page, close: () => context.close(),
    tap: (sel, i = 0) => page.$$(sel).then((e) => { assert.ok(e[i], `${sel} #${i}`); return e[i].tap(); }),
    wait: (sel) => page.waitForSelector(sel, { timeout: 15000 }),
    said: async () => (await page.evaluate(() => window.said)).map((f) => CLIP.get(f) ?? `?${f}`),
    hush: () => page.evaluate(() => { window.said.length = 0; }),
    saved: (k = LETTERS) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), k),
    shot: async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } },
    settle: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
  /** The last recording of a kind: what the child was just asked for. */
  p.heard = async (kind) => (await p.said()).filter((x) => x.startsWith(`${kind}:`)).pop()?.split(":")[1];
  return p;
}

/** Draws the whole letter with a finger along its strokes (`shake`: how far off the line). */
async function write(p, { shake = 0, lift = false } = {}) {
  await p.page.waitForFunction(() => document.querySelector(".pad:not(.showing):not(.done)") && document.querySelector(".trace .show"), { timeout: 25000 });
  const strokes = await p.page.$$eval(".pad .ink path", (paths) => paths.map((path) => {
    const m = path.getScreenCTM(), n = path.getTotalLength(), out = [];
    for (let i = 0; i <= n; i += Math.max(2, n / 40)) { const q = path.getPointAtLength(i); out.push([q.x * m.a + m.e, q.y * m.d + m.f]); }
    const q = path.getPointAtLength(n); out.push([q.x * m.a + m.e, q.y * m.d + m.f]);
    return out;
  }));
  const touch = p.page.touchscreen;
  for (const s of strokes) {
    const off = (i) => (i % 2 ? shake : -shake);
    await touch.touchStart(s[0][0], s[0][1]);
    for (let i = 1; i < s.length; i++) {
      if (lift && i === (s.length >> 1)) { await touch.touchEnd(); await touch.touchStart(s[i - 1][0], s[i - 1][1]); }
      await touch.touchMove(s[i][0] + off(i), s[i][1] + off(i));
    }
    await touch.touchEnd();
  }
  await p.wait(".pad.done");
}

/** One wild go at the stroke that is next: from its start, but running 25 units (a quarter of the letter) beside it. */
async function scrawl(p) {
  const line = await p.page.evaluate(() => {
    const path = [...document.querySelectorAll(".pad .ink path")].find((x) => x.style.strokeDashoffset !== "0");
    if (!path) return null;
    const m = path.getScreenCTM(), n = path.getTotalLength(), out = [], c = document.querySelector(".start circle").getBoundingClientRect();
    for (let i = 0; i < n; i += 3) {
      const q = path.getPointAtLength(i), r = path.getPointAtLength(Math.min(n, i + 1)), l = Math.hypot(r.x - q.x, r.y - q.y) || 1, side = 25 / l;
      out.push([(q.x - (r.y - q.y) * side) * m.a + m.e, (q.y + (r.x - q.x) * side) * m.d + m.f]);
    }
    return [[c.x + c.width / 2, c.y + c.height / 2], ...out];
  });
  if (!line) return;
  const t = p.page.touchscreen;
  await t.touchStart(...line[0]);
  for (const q of line.slice(1)) await t.touchMove(...q);
  await t.touchEnd();
}

/** Answers a choice question from what was said (or, for pictures, by trying). `missFirst` taps a wrong one before. */
async function choose(p, missFirst = false) {
  await p.wait(".choices:not(.over) .choice");
  await p.settle(320);
  const keys = await p.page.$$eval(".choices .choice", (c) => c.map((b) => b.dataset.key));
  let want;
  if (keys[0].length > 1) { const s = await p.heard("sound"); want = keys.find((k) => k.startsWith(s)); }
  else want = (await p.said()).filter((x) => /^(name|sound):/.test(x)).pop().split(":")[1];
  assert.ok(keys.includes(want), `«${want}» is among ${keys}`);
  if (missFirst) {
    await p.tap(`.choice[data-key="${keys.find((k) => k !== want)}"]`);
    assert.equal(await p.page.$(".choice.right"), null);
    assert.ok(await p.page.$(".choice.rest"), "the wrong one steps back quietly");
  }
  await p.tap(`.choice[data-key="${want}"]`);
  await p.wait(".choice.right");
  await p.page.waitForFunction(() => !document.querySelector(".choices.over"), { timeout: 15000 });
  return want;
}
/** Builds the word on screen by tapping, or dragging with a finger. */
async function build(p, drag = false) {
  await p.wait(".places:not(.joined) .place");
  const word = await p.page.evaluate(() => window.said.filter((f) => /^(word|syl)-/.test(f)).pop()).then((f) => CLIP.get(f).split(":")[1]);
  const upper = await p.page.$$eval(".tile", (t) => t.some((b) => b.dataset.ch !== b.dataset.ch.toLowerCase()));
  const letters = [...word];
  if (upper) letters[0] = letters[0].toUpperCase();
  for (const [i, ch] of letters.entries()) {
    const tile = await p.page.$(`.tile[data-ch="${ch}"]:not(:disabled)`);
    assert.ok(tile, `tile ${ch} for ${word}`);
    if (!drag) await tile.tap();
    else {
      const a = await tile.boundingBox(), b = await (await p.page.$$(".place"))[i].boundingBox();
      const t = p.page.touchscreen, mid = (r) => [r.x + r.width / 2, r.y + r.height / 2];
      await t.touchStart(...mid(a));
      for (const f of [0.2, 0.5, 0.8, 1]) await t.touchMove(mid(a)[0] + (mid(b)[0] - mid(a)[0]) * f, mid(a)[1] + (mid(b)[1] - mid(a)[1]) * f);
      await t.touchEnd();
    }
    await p.page.waitForFunction((n) => document.querySelectorAll(".place.full").length === n, {}, i + 1);
  }
  await p.page.waitForFunction(() => !document.querySelector(".places.joined"), { timeout: 15000 });
  return word;
}
async function feed(p) {
  await p.page.waitForFunction(() => document.querySelectorAll(".apple:not(:disabled)").length === 8);
  await p.settle(300);
  const id = await p.heard("name");
  const labels = await p.page.$$eval(".apple", (a) => a.map((b) => b.getAttribute("aria-label")));
  const good = labels.flatMap((l, i) => (l.toLowerCase() === id ? [i] : []));
  assert.equal(good.length, 4);
  await p.tap(".apple", labels.findIndex((l) => l.toLowerCase() !== id));
  for (const i of good) await p.tap(".apple", i);
}

const skill = { n: 3, ok: 3, box: 2, due: 0 };
const known = (ids) => ({ v: 1, letters: Object.fromEntries([...ids].map((l) => [l, { met: 1, skills: { see: skill, hear: skill, match: skill, trace: skill } }])), stars: 5, stickers: [...ids], awards: ["letter-1", "valley-1", "word-1"], words: [], lessons: 1, days: [], activity: {}, settings: { muted: false, openAll: false } });

test("first lesson, start to finish: meet А, trace it, find it, hear it, play, and earn its sticker", { timeout: 120000 }, async () => {
  const p = await open();
  await p.shot("home");
  await p.tap(".pal.hello");
  await p.settle(200);
  assert.deepEqual((await p.said()).slice(0, 2), ["hello", "start"], "a child who cannot read is told what to press");
  await p.tap(".start");
  await p.wait(".meet .big-letter");
  assert.equal(await p.page.$eval(".meet .go", (b) => b.hidden), true, "go on appears when everything was tried");
  await p.tap(".big-letter");
  const pics = (await p.page.$$(".meet .pic")).length;
  for (let i = 0; i < pics; i++) await p.tap(".meet .pic", i);
  await p.shot("meet");
  assert.ok((await p.said()).includes("sound:а") && (await p.said()).includes("name:а"), "name and sound are both heard");
  await p.tap(".meet .go");
  await write(p); // capital
  await write(p, { lift: true, shake: 2 }); // small, with a lifted finger and an unsteady hand
  assert.equal(await choose(p), "а");
  await p.shot("find");
  assert.equal(await choose(p, true), "а");
  await choose(p);
  await choose(p);
  await choose(p); // which picture begins with this sound
  await feed(p);
  await p.wait(".sticker.big");
  await p.shot("sticker");
  await p.tap(".prize .go");
  await p.wait(".award .medal");
  await p.tap(".prize .go");
  await p.wait(".sleeper");
  await p.settle(200);
  assert.ok((await p.said()).includes("bye"), "the lesson has an end");
  await p.shot("bye");
  const s = await p.saved();
  assert.deepEqual(s.stickers, ["а"]);
  assert.deepEqual(s.awards, ["letter-1"]);
  assert.equal(s.lessons, 1);
  assert.equal(s.letters["а"].skills.match.ok, 0, "a missed first try is remembered");
  assert.equal(s.letters["а"].skills.see.ok, 2);
  assert.equal(s.letters["а"].skills.trace.n, 2);
  assert.ok(s.stars >= 5);
  await p.tap(".go.home");
  await p.page.reload();
  await p.wait(".door");
  assert.equal(await p.page.$eval(".purse b", (b) => Number(b.textContent)), s.stars, "progress is still there after closing");
  await p.close();
});

test("tracing: scribbling off the letter writes nothing, and the demonstration can be shown again", { timeout: 60000 }, async () => {
  const p = await open({ store: { [LETTERS]: known("аон") } });
  await p.tap(".door", 0);
  await p.wait(".stone");
  await p.tap(".stone", 2);
  await p.wait(".act.trace");
  await p.tap(".act.trace");
  await p.wait(".pad");
  const box = await (await p.page.$(".board")).boundingBox();
  const t = p.page.touchscreen;
  await t.touchStart(box.x + box.width - 8, box.y + box.height - 8);
  await t.touchMove(box.x + box.width / 2, box.y + box.height - 8);
  await t.touchEnd();
  assert.equal(await p.page.$$eval(".ink path", (x) => x.filter((e) => e.style.opacity === "1").length), 0);
  await p.tap(".trace .show");
  await p.wait(".pad.showing");
  await write(p);
  await write(p);
  await p.wait(".letter .act"); // back at the letter
  assert.equal((await p.saved()).letters["н"].skills.trace.n, 5);
  await p.close();
});

test("words: syllables and words are built by dragging and by tapping; a wrong letter can be tried again", { timeout: 60000 }, async () => {
  const p = await open({ store: { [LETTERS]: known("аонмл") } });
  await p.tap(".door", 0);
  await p.tap(".stone", 0);
  await p.wait(".act.word");
  await p.tap(".act.word");
  await p.wait(".tile");
  await p.settle(300);
  const wrong = await p.page.evaluate(() => [...document.querySelectorAll(".tile")].findIndex((t) => t.dataset.ch === t.dataset.ch.toLowerCase()));
  await p.tap(".tile", wrong);
  assert.equal(await p.page.$$eval(".place.full", (x) => x.length), 0);
  assert.ok((await p.said()).includes("again") || (await p.settle(100), (await p.said()).includes("again")));
  await p.settle(300);
  const first = await build(p, true);
  await p.shot("word");
  await p.settle(300);
  await build(p);
  await p.page.waitForFunction(() => !document.querySelector(".build"), { timeout: 10000 });
  assert.ok((await p.saved()).words.includes(first));
  await p.close();
});

test("all four games can be finished, and none can be lost", { timeout: 90000 }, async () => {
  const p = await open({ store: { [LETTERS]: known("аонмлус") } });
  const enter = async (i) => { await p.wait(".door"); await p.tap(".door", 1); await p.wait(".act"); await p.hush(); await p.tap(".act", i); };
  const home = async () => { await p.wait(".games .act"); await p.tap(".round", 0); };
  await enter(0);
  await feed(p);
  await feed(p);
  await home();
  await enter(1); // pairs
  await p.wait(".card");
  await p.settle(300);
  const cards = (await p.page.$$(".card")).length, seen = {};
  for (let i = 0; i < cards; i++) { await p.tap(".card", i); await p.settle(60); const id = await p.heard("name"); (seen[id] ??= []).push(i); if (i % 2) await p.settle(1400); }
  for (const pair of Object.values(seen)) {
    const won = await p.page.$$eval(".card", (c, pair) => pair.every((i) => c[i]?.classList.contains("won")), pair);
    if (!won) { await p.tap(".card", pair[0]); await p.tap(".card", pair[1]); await p.settle(650); }
  }
  await home();
  await enter(2); // hunt
  await p.wait(".bush");
  await p.settle(300);
  await p.shot("hunt");
  for (let i = 0; i < 9; i++) if (await p.page.$(".hunt")) await p.tap(".bush", i);
  await home();
  await enter(3); // strips
  await p.wait(".strip");
  const n = (await p.page.$$(".strip")).length;
  for (let i = 0; i < n; i++) await p.tap(`.strip[data-i="${i}"]`);
  await home();
  assert.ok((await p.saved()).stars >= 9);
  await p.close();
});

test("letters not open yet say so kindly; an adult can open them all; sum gate, dashboard, reset", { timeout: 60000 }, async () => {
  const store = known("аон");
  store.letters["н"].skills = { see: { n: 5, ok: 1, box: 0, due: 0 }, hear: skill, match: skill, trace: skill };
  store.days = [{ day: Math.floor(Date.now() / 864e5), seconds: 420, lessons: 1 }];
  const p = await open({ width: 1024, height: 768, store: { [LETTERS]: store, [SPELLING]: { unlocked: 4, current: 3, best: { 0: 3, 1: 2 }, weak: {}, placed: true, muted: false } } });
  await p.tap(".door", 0);
  await p.wait(".stone");
  assert.equal((await p.page.$$(".stone")).length, 35);
  await p.hush();
  await p.tap(".stone", 14);
  await p.settle(200);
  assert.ok((await p.said()).includes("closed"));
  await p.shot("letters");
  await p.tap(".round", 0);
  await p.tap(".round", 0);
  await p.wait(".gate");
  await p.page.type("#sum", "1");
  await p.tap(".gate .btn");
  assert.ok(await p.page.$(".gate"), "a wrong sum stays outside");
  const [a, b] = (await p.page.$eval(".sum", (e) => e.textContent)).match(/\d+/g).map(Number);
  await p.page.type("#sum", String(a * b));
  await p.tap(".gate .btn");
  await p.wait(".abc");
  const text = await p.page.$eval(".adults", (e) => e.textContent);
  assert.match(text, /Эхлээд Н үсгийг давтаарай/, "the weakest letter comes first");
  assert.match(text, /Түвшин 4/, "spelling level is shown");
  assert.equal(await p.page.$$eval(".abc span", (s) => s.length), 35);
  await p.shot("adults");
  await p.tap("#open-all");
  assert.equal((await p.saved()).settings.openAll, true);
  await p.tap(".settings .btn");
  assert.equal(Object.keys((await p.saved()).letters).length, 3, "one press does not erase");
  await p.tap(".settings .btn");
  assert.equal(Object.keys((await p.saved()).letters).length, 0);
  assert.equal((await p.saved(SPELLING)).unlocked, 4, "spelling progress is not touched");
  assert.equal(await p.page.evaluate(() => window.mnKidsBack()), true);
  assert.equal(await p.page.evaluate(() => window.mnKidsBack()), false, "back on the home screen closes the app");
  await p.close();
});

test("the spelling game opens inside the app with its old progress, and back leads home", { timeout: 60000 }, async () => {
  const old = { unlocked: 5, current: 5, best: { 0: 3, 4: 2 }, weak: { 5: 1 }, placed: true, muted: false };
  const p = await open({ store: { [SPELLING]: old } });
  await p.tap(".door", 3);
  await p.wait("#path .node");
  assert.equal(await p.page.$$eval("#path .node:not(.locked)", (n) => n.length), 6, "levels passed before are still open");
  assert.equal(await p.page.$eval("#total", (e) => e.textContent), "⭐ 5");
  await p.shot("spelling");
  await p.tap("#path .node", 0);
  await p.tap("#start");
  await p.wait("#opts .opt");
  await p.settle(200);
  assert.ok((await p.said()).some((x) => x.startsWith("word:")), "questions are read aloud");
  assert.equal(await p.page.evaluate(() => window.mnKidsBack()), true);
  await p.wait("#map:not([hidden])");
  await p.tap("#map .home");
  await p.wait(".door");
  assert.deepEqual(await p.saved(SPELLING), old);
  await p.close();
});

test("leaving in the middle: the lesson stops, sound stops, and the same letter waits", { timeout: 60000 }, async () => {
  const p = await open();
  await p.tap(".start");
  await p.wait(".meet");
  await p.settle(100);
  await p.tap(".round", 0);
  await p.wait(".door");
  await p.settle(300);
  await p.hush();
  await p.settle(700);
  assert.deepEqual(await p.said(), []);
  await p.tap(".start");
  await p.wait(".meet");
  await p.settle(300);
  assert.equal(await p.heard("name"), "а");
  await p.close();
});

test("putting the tablet down: minutes stop counting and the voice stops", { timeout: 30000 }, async () => {
  const p = await open({ store: { [LETTERS]: known("аон") } });
  const front = (on) => p.page.evaluate((on) => { Object.defineProperty(document, "hidden", { configurable: true, value: !on }); document.dispatchEvent(new Event("visibilitychange")); }, on);
  const seconds = async () => (await p.saved()).days.reduce((t, d) => t + d.seconds, 0);
  await p.tap(".start");
  await p.settle(1200);
  await front(false);
  const before = await seconds();
  assert.ok(before >= 1 && before <= 5, `${before} s counted while playing`);
  await p.settle(3000);
  await front(true);
  await p.settle(1200);
  await p.tap(".stage .round", 0); // home
  await p.wait(".door");
  const after = await seconds();
  assert.ok(after > before && after < before + 3, `${before} s, then ${after} s: the 3 s away are not counted`);
  await p.close();
});

test("real sound: recordings load and play to the end from file://", { timeout: 60000 }, async () => {
  const p = await open({ fast: false });
  await p.tap(".pal.hello");
  await p.wait(".pal.talking");
  await p.page.waitForFunction(() => !document.querySelector(".pal.talking"), { timeout: 15000 });
  assert.deepEqual((await p.said()).slice(0, 2), ["hello", "start"]);
  // An impatient child taps and taps: the last one is still heard to its end, without a silent wait
  for (let i = 0; i < 4; i++) { await p.tap(".pal.hello"); await p.settle(120); }
  await p.wait(".pal.talking");
  await p.page.waitForFunction(() => !document.querySelector(".pal.talking"), { timeout: 7000 });
  await p.close();
});

test("tracing: a hand that keeps running beside the line still gets there", { timeout: 60000 }, async () => {
  const p = await open({ store: { [LETTERS]: known("он", 4) } });
  await p.tap(".door", 0);
  await p.tap(".stone", 1);
  await p.wait(".act.trace");
  await p.tap(".act.trace");
  await p.page.waitForFunction(() => document.querySelector(".trace .show"), { timeout: 15000 });
  let tries = 0;
  const done = () => p.page.$(".pad.done, .letter .act");
  while (!(await done()) && tries++ < 30) await scrawl(p);
  assert.ok(await done(), `finished after ${tries} tries`);
  assert.ok(tries > 1, "it was not simply let through");
  await p.close();
});

test("everything a child taps is big enough and on the screen, on phones, tablets and computers", { timeout: 120000 }, async () => {
  const store = known("аонмлус");
  await Promise.all([[360, 640], [390, 844], [768, 1024], [1024, 768], [1366, 768], [844, 390]].map(async ([width, height]) => {
    const p = await open({ width, height, store: { [LETTERS]: store } });
    const check = async (what, sel, min) => {
      await p.settle(350);
      const bad = await p.page.$$eval(sel, (els, min) => els.filter((e) => e.offsetParent !== null || getComputedStyle(e).position === "absolute").map((e) => e.getBoundingClientRect())
        .filter((r) => r.width && (r.width < min || r.height < min || r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)).map((r) => [r.left, r.top, r.width, r.height].map(Math.round).join(",")), min);
      assert.deepEqual(bad, [], `${what} at ${width}x${height}`);
    };
    await check("home", ".home-screen button", 48);
    for (const [i, sel] of [[0, ".apple"], [1, ".card"], [2, ".bush"], [3, ".strip, .frame"]]) {
      await p.tap(".door", 1); await p.wait(".act"); await p.tap(".act", i); await p.wait(sel);
      await check(`game ${i + 1}`, `${sel}, .stage .round`, 44);
      await p.page.evaluate(() => { window.mnKidsBack(); window.mnKidsBack(); });
      await p.wait(".door");
    }
    for (const [a, sel] of [["meet", ".big-letter, .meet .pic"], ["trace", ".board, .show"], ["find", ".choice"], ["listen", ".choice, .speaker"], ["word", ".tile, .place, .build .pic"]]) {
      await p.tap(".door", 0); await p.wait(".stone"); await p.tap(".stone", 0); await p.wait(".act"); await p.tap(`.act.${a}`); await p.wait(sel);
      await check(a, `${sel}, .stage .round`, 44);
      await p.page.evaluate(() => { window.mnKidsBack(); window.mnKidsBack(); window.mnKidsBack(); });
      await p.wait(".door");
    }
    await p.close();
  }));
});

test("no errors on any page", () => assert.deepEqual([...new Set(errors)], []));
