// The spelling game on its own page (spelling.html) in real Chrome, opened from file:// as the Android app opens it:
// placement test (no age: levels from answers), a level round that opens the next level, two weak
// rounds that move the child back one level, wrong answers, the back button hook.
//   npm run build:games && node --test test/e2e/games.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAGE = join(ROOT, "dist", "games", "spelling.html");
const SHOTS = process.env.SHOTS; // folder for screenshots, optional
const executablePath = process.env.BROWSER_PATH ?? [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "Application", "chrome.exe"),
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => existsSync(p));

let browser, page;
const errors = [];
before(async () => {
  assert.ok(existsSync(PAGE), "run npm run build:games first");
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADLESS !== "0", args: ["--no-first-run", "--autoplay-policy=no-user-gesture-required", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
  page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
  // The favicon lives on the web site (../icons/), outside the game folder: not part of the app
  page.on("requestfailed", (r) => { if (!r.url().endsWith("/icons/icon32.png")) errors.push(`${r.url()}: ${r.failure()?.errorText}`); });
  await page.goto(pathToFileURL(PAGE).href + "?app=1");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});
after(() => browser?.close());

const shot = async (name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};
const visible = (id) => page.$eval(`#${id}`, (e) => !e.hidden);

/** Answers the question on screen: right first time, or with `wrongFirst` one wrong tap before. */
async function answer(wrongFirst = false) {
  await page.waitForFunction(() => !document.getElementById("play").hidden && document.querySelector("#opts .opt:not(:disabled)"));
  const plan = await page.evaluate((wrongFirst) => {
    const word = document.getElementById("pic").getAttribute("aria-label");
    const buttons = [...document.querySelectorAll("#opts .opt")];
    const shown = buttons.map((b) => b.textContent);
    const tiles = !document.getElementById("slots").hidden;
    const items = Object.values(window.MN_KIDS_BANK.games).flat().filter((i) => i.word === word);
    if (tiles) {
      // the word as built, first tile a capital letter (from the bank, not re-typed here)
      const letters = [...items.find((i) => i.options.length === shown.length && i.answer.toLowerCase() === word).answer];
      const order = [];
      const used = new Set();
      for (const l of letters) { const k = shown.findIndex((s, j) => s === l && !used.has(j)); used.add(k); order.push(k); }
      const wrong = shown.findIndex((s) => s !== letters[0]);
      return wrongFirst && wrong >= 0 ? [wrong, ...order] : order;
    }
    const item = items.find((i) => shown.every((s) => i.options.includes(s)) && shown.includes(i.answer));
    const right = shown.indexOf(item.answer);
    const wrong = shown.findIndex((s) => s !== item.answer);
    return wrongFirst ? [wrong, right] : [right];
  }, wrongFirst);
  for (const k of plan) {
    const buttons = await page.$$("#opts .opt");
    await buttons[k].click();
  }
  await page.waitForFunction(() => document.getElementById("say").classList.contains("ok"));
}

const levelOnScreen = () => page.$eval("#play", (e) => Number(e.dataset.level));

test("first visit: no age asked; the placement test starts at level 3 and follows the answers", async () => {
  assert.equal(await visible("welcome"), true);
  assert.equal(await page.$eval("#welcome .home", (e) => e.hidden), true, "no home button on its own page");
  await shot("1-welcome");
  await page.click("#begin");
  assert.equal(await page.$eval("#mode", (e) => e.textContent), "Түвшин тогтоох");
  assert.equal(await levelOnScreen(), 2, "starts at level 3");
  await shot("2-placement");
  // A child who can do levels 1-4 but not 5 and up: right first time up to level 4, wrong first after
  const seen = [];
  while (await visible("play")) {
    const level = await levelOnScreen();
    seen.push(level + 1);
    await answer(level >= 4);
    await page.waitForFunction(() => !document.getElementById("placed").hidden || !!document.querySelector("#opts .opt:not(:disabled)"), { timeout: 5000 });
  }
  assert.match(await page.$eval("#placed-level", (e) => e.textContent), /^Түвшин 5: /, `levels asked: ${seen.join(" ")}`);
  assert.ok(seen.length <= 30, `${seen.length} questions`);
  await shot("3-placed");
});

test("a round with 4 of 5 right gives 2 stars and opens the next level", async () => {
  await page.click("#placed-go");
  assert.equal(await visible("intro"), true);
  await shot("4-intro");
  await page.click("#start");
  await answer(true);
  await shot("5-question");
  for (let i = 0; i < 4; i++) await answer(false);
  await page.waitForFunction(() => !document.getElementById("done").hidden, { timeout: 5000 });
  assert.equal(await page.$$eval("#stars span:not(.off)", (s) => s.length), 2);
  assert.equal(await visible("unlock"), true);
  assert.match(await page.$eval("#unlock-name", (e) => e.textContent), /^Түвшин 6: /);
  await shot("6-done");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mn-spellcheck-kids-v2")));
  assert.equal(saved.unlocked, 5);
  assert.equal(saved.current, 5);
  assert.equal(saved.best[4], 2);
});

test("the level map shows passed, open and locked levels; tile game spells a word", async () => {
  await page.click("#menu");
  assert.equal(await visible("map"), true);
  const nodes = await page.$$eval("#path .node", (n) => n.map((b) => ({ locked: b.disabled, now: b.classList.contains("now") })));
  assert.equal(nodes.length, 10);
  assert.deepEqual(nodes.map((n) => n.locked), [false, false, false, false, false, false, true, true, true, true]);
  assert.equal(nodes.findIndex((n) => n.now), 5);
  await shot("7-map");
  await (await page.$$("#path .node"))[4].click(); // level 5: build longer words
  await page.click("#start");
  await answer(true);
  await shot("8-tiles");
  assert.equal(await page.evaluate(() => window.mnKidsBack()), true, "back leaves the game");
  assert.equal(await visible("map"), true);
  assert.equal(await page.evaluate(() => window.mnKidsBack()), false, "back on the map closes the app");
});

test("two weak rounds in a row at a level move the child back one level", async () => {
  await (await page.$$("#path .node"))[5].click(); // level 6
  for (let round = 0; round < 2; round++) {
    await page.click(round === 0 ? "#start" : "#again");
    for (let i = 0; i < 5; i++) await answer(i >= 2); // 2 of 5 right first time
    await page.waitForFunction(() => !document.getElementById("done").hidden, { timeout: 5000 });
    assert.equal(await visible("down"), round === 1, `round ${round + 1}`);
  }
  assert.match(await page.$eval("#down-name", (e) => e.textContent), /^Түвшин 5: /);
  assert.equal(await page.$eval("#next", (e) => e.textContent), "Түвшин 5 ▶");
  await shot("8b-down");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mn-spellcheck-kids-v2")));
  assert.equal(saved.current, 4, "the trail marker moves back to level 5");
  assert.equal(saved.unlocked, 5, "level 6 stays open: the child can come back to it");
  await page.click("#next");
  assert.equal(await page.$eval("#intro-level", (e) => e.textContent), "Түвшин 5");
  await page.evaluate(() => window.mnKidsBack());
});

test("every level can be played on this page without errors", async () => {
  await page.evaluate(() => {
    localStorage.setItem("mn-spellcheck-kids-v2", JSON.stringify({ unlocked: 9, best: {}, placed: true, muted: true }));
  });
  await page.reload();
  for (let i = 0; i < 10; i++) {
    await (await page.$$("#path .node"))[i].click();
    await page.click("#start");
    await answer(false);
    if (i === 9) await shot("9-capital");
    await page.evaluate(() => window.mnKidsBack());
  }
  assert.deepEqual(errors, []);
});
