/**
 * End-to-end tests of the built extension in a real Chromium-based browser.
 *
 *   npm run test:e2e        (builds dist/ first via the pretest:e2e script)
 *
 * Env: BROWSER=chrome|edge (default chrome), BROWSER_PATH=<exe>, HEADLESS=0 to watch.
 *
 * The fixture is served *as* https://mail.google.com/... through request
 * interception, so the content script is injected by the real manifest rules.
 * A throwaway browser profile is used; the user's profile is never touched.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const EXT = join(HERE, "..", "..", "dist", "extension");
// dist/ is gitignored; without this check Chrome only reports "File path cannot be resolved".
if (!existsSync(join(EXT, "manifest.json"))) throw new Error(`${EXT} is not built - run: npm run build:extension (npm run test:e2e does this for you)`);
const FIXTURE = readFileSync(join(HERE, "fixture.html"), "utf8");
const BROWSERS = {
  chrome: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  edge: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
};
const executablePath = process.env.BROWSER_PATH ?? BROWSERS[process.env.BROWSER ?? "chrome"];
const FIXTURE_URL = "https://mail.google.com/mn-spell-e2e";

let browser;
let extensionId;
const timings = {};

before(async () => {
  browser = await puppeteer.launch({
    executablePath,
    headless: process.env.HEADLESS !== "0",
    pipe: true,
    enableExtensions: [EXT],
    args: ["--no-first-run", "--no-default-browser-check", "--lang=mn"],
  });
  const sw = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("/background.js"), { timeout: 15000 });
  extensionId = new URL(sw.url()).host;
});

after(async () => {
  await browser?.close();
  console.log("timings(ms):", JSON.stringify(timings));
});

async function openFixture() {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().startsWith(FIXTURE_URL)) {
      r.respond({ status: 200, contentType: "text/html; charset=utf-8", body: FIXTURE });
    } else if (r.url().startsWith("https://mail.google.com/")) {
      r.respond({ status: 404, body: "" });
    } else r.continue();
  });
  await page.goto(FIXTURE_URL, { waitUntil: "load" });
  await page.waitForSelector("mn-spell-layer", { timeout: 10000 });
  return page;
}

/** Ranges currently registered under the extension's highlight name, as text. */
const highlightTexts = (page) =>
  page.evaluate(() => {
    const h = CSS.highlights.get("mn-spell-error");
    return h ? [...h].map((r) => r.toString()) : [];
  });

const mirrorErrors = (page) =>
  page.evaluate(() => {
    const root = document.querySelector("mn-spell-layer")?.shadowRoot;
    return root ? [...root.querySelectorAll(".mirror .err")].map((e) => e.textContent) : [];
  });

/** Center of the first occurrence of `word` inside element `sel` (rich text). */
const wordPoint = (page, sel, word) =>
  page.evaluate(
    (sel, word) => {
      const root = document.querySelector(sel);
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const i = n.data.indexOf(word);
        if (i >= 0) {
          const r = document.createRange();
          r.setStart(n, i + 1);
          r.setEnd(n, i + 2);
          const b = r.getBoundingClientRect();
          return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        }
      }
      return null;
    },
    sel,
    word,
  );

const cardButtons = (page) =>
  page.evaluate(() => {
    const root = document.querySelector("mn-spell-layer")?.shadowRoot;
    const card = root?.querySelector(".card");
    if (!card) return null;
    return [...card.querySelectorAll("button")].map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent, cls: b.className, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  });

async function waitForCard(page, minSuggestions = 1) {
  await page.waitForFunction(
    (n) => {
      const card = document.querySelector("mn-spell-layer")?.shadowRoot?.querySelector(".card");
      return card && card.querySelectorAll("button.suggestion").length >= n;
    },
    { timeout: 5000 },
    minSuggestions,
  );
  return cardButtons(page);
}

test("rich editor (contenteditable): misspelling is underlined via CSS highlights", async () => {
  const page = await openFixture();
  await page.focus("#ce");
  const t0 = Date.now();
  await page.keyboard.type("Монгол хэлний зөв бичих дүрэм. Энэ өгүүлбэрт алдаатаай үг бий.");
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size > 0, { timeout: 15000 });
  timings.coldFirstHighlight = Date.now() - t0;
  assert.deepEqual(await highlightTexts(page), ["алдаатаай"]);

  // warm path: another typo, measure keystroke -> underline
  const t1 = Date.now();
  await page.keyboard.type(" Сайхн");
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size === 2, { timeout: 5000 });
  timings.warmUpdate = Date.now() - t1;
  assert.deepEqual(await highlightTexts(page), ["алдаатаай", "Сайхн"]);
  await page.close();
});

test("rich editor: correction keeps formatting, caret, other text, and native undo", async () => {
  const page = await openFixture();
  await page.evaluate(() => {
    document.querySelector("#ce").innerHTML =
      "<p>Энэ бол <b>алдаатаай</b> үг.</p><p>Хоёр дахь <i>мөр</i>.</p>";
  });
  await page.focus("#ce");
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size === 1, { timeout: 15000 });

  const p = await wordPoint(page, "#ce", "алдаатаай");
  await page.mouse.click(p.x, p.y);
  const buttons = await waitForCard(page);
  assert.equal(buttons[0].text, "алдаатай");
  await page.evaluate(() => (window.__inputs.length = 0));
  await page.mouse.click(buttons[0].x, buttons[0].y);

  await page.waitForFunction(() => document.querySelector("#ce b")?.textContent === "алдаатай", { timeout: 3000 });
  const html = await page.evaluate(() => document.querySelector("#ce").innerHTML);
  assert.equal(html, "<p>Энэ бол <b>алдаатай</b> үг.</p><p>Хоёр дахь <i>мөр</i>.</p>");

  // caret was inside the word -> now right after the corrected word, still in <b>
  const caret = await page.evaluate(() => {
    const s = getSelection();
    return { collapsed: s.isCollapsed, inBold: s.anchorNode.parentElement.tagName, offset: s.anchorOffset, text: s.anchorNode.data };
  });
  assert.deepEqual(caret, { collapsed: true, inBold: "B", offset: "алдаатай".length, text: "алдаатай" });

  // the page's editor saw a trusted input event, like a user edit
  const inputs = await page.evaluate(() => window.__inputs);
  assert.ok(inputs.some((e) => e.id === "ce" && e.type === "insertText" && e.trusted), JSON.stringify(inputs));

  // underline cleared after re-check
  await page.waitForFunction(() => !CSS.highlights.get("mn-spell-error")?.size, { timeout: 3000 });

  // native undo restores the original word
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyZ");
  await page.keyboard.up("Control");
  await page.waitForFunction(() => document.querySelector("#ce b")?.textContent === "алдаатаай", { timeout: 3000 });
  await page.close();
});

test("textarea: mirror overlay underline, correction, caret and undo", async () => {
  const page = await openFixture();
  await page.focus("#ta");
  await page.keyboard.type("Сайн байна уу. Би алдаатаай бичлээ. Өнөөдөр сайхан өдөр байна.");
  await page.waitForFunction(
    () => document.querySelector("mn-spell-layer").shadowRoot.querySelectorAll(".mirror .err").length > 0,
    { timeout: 15000 },
  );
  assert.deepEqual(await mirrorErrors(page), ["алдаатаай"]);

  // overlay span must sit exactly over the word in the textarea
  const geo = await page.evaluate(() => {
    const ta = document.querySelector("#ta");
    const span = document.querySelector("mn-spell-layer").shadowRoot.querySelector(".mirror .err");
    const s = span.getBoundingClientRect();
    const t = ta.getBoundingClientRect();
    return { inside: s.left >= t.left && s.right <= t.right && s.top >= t.top && s.bottom <= t.bottom, x: s.left + 4, y: s.top + s.height / 2 };
  });
  assert.ok(geo.inside, "underline inside textarea bounds");

  await page.mouse.click(geo.x, geo.y); // click lands on the textarea (overlay is pointer-events:none)
  const caretBefore = await page.$eval("#ta", (t) => t.selectionStart);
  assert.ok(caretBefore >= 18 && caretBefore <= 27, `caret in word: ${caretBefore}`);
  const buttons = await waitForCard(page);
  await page.mouse.click(buttons[0].x, buttons[0].y);
  await page.waitForFunction(() => document.querySelector("#ta").value.includes("Би алдаатай бичлээ"), { timeout: 3000 });
  const after = await page.$eval("#ta", (t) => ({ v: t.value, s: t.selectionStart, e: t.selectionEnd }));
  assert.equal(after.v, "Сайн байна уу. Би алдаатай бичлээ. Өнөөдөр сайхан өдөр байна.");
  assert.equal(after.s, after.v.indexOf("алдаатай") + "алдаатай".length);
  assert.equal(after.s, after.e);
  await page.waitForFunction(
    () => document.querySelector("mn-spell-layer").shadowRoot.querySelectorAll(".mirror .err").length === 0,
    { timeout: 3000 },
  );

  await page.keyboard.down("Control");
  await page.keyboard.press("KeyZ");
  await page.keyboard.up("Control");
  assert.match(await page.$eval("#ta", (t) => t.value), /алдаатаай/);
  await page.close();
});

test("caret elsewhere in a textarea is preserved when a correction is applied", async () => {
  const page = await openFixture();
  await page.focus("#ta");
  await page.keyboard.type("Би алдаатаай бичлээ. Дараагийн өгүүлбэр.");
  await page.waitForFunction(
    () => document.querySelector("mn-spell-layer").shadowRoot.querySelectorAll(".mirror .err").length === 1,
    { timeout: 15000 },
  );
  // Open the card on the word, then (as a keyboard user might) the caret stays
  // in the word; we verify the generic shift logic by selecting text *after* it.
  const span = await page.evaluate(() => {
    const r = document.querySelector("mn-spell-layer").shadowRoot.querySelector(".mirror .err").getBoundingClientRect();
    return { x: r.left + 4, y: r.top + r.height / 2 };
  });
  await page.mouse.click(span.x, span.y);
  const buttons = await waitForCard(page);
  // Move the selection to the word "Дараагийн" without closing the card.
  await page.$eval("#ta", (t) => {
    const i = t.value.indexOf("Дараагийн");
    t.setSelectionRange(i, i + "Дараагийн".length);
  });
  await page.mouse.click(buttons[0].x, buttons[0].y);
  await page.waitForFunction(() => document.querySelector("#ta").value.startsWith("Би алдаатай"), { timeout: 3000 });
  const sel = await page.$eval("#ta", (t) => t.value.slice(t.selectionStart, t.selectionEnd));
  assert.equal(sel, "Дараагийн");
  await page.close();
});

test("sensitive and opted-out fields are never checked", async () => {
  const page = await openFixture();
  for (const sel of ["#pw", "#otp", "#code"]) {
    await page.focus(sel);
    await page.keyboard.type("алдаатаай");
  }
  await new Promise((r) => setTimeout(r, 1500));
  const mirrors = await page.evaluate(() => document.querySelector("mn-spell-layer").shadowRoot.querySelectorAll(".mirror").length);
  assert.equal(mirrors, 0, "no overlay created for password / one-time-code fields");
  assert.deepEqual(await highlightTexts(page), [], "spellcheck=false editor not highlighted");
  await page.close();
});

test("Ignore hides the word on this page only; Add to dictionary persists", async () => {
  let page = await openFixture();
  await page.focus("#ce");
  await page.keyboard.type("Зөвбичигч болон Шалгуурчин");
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size === 2, { timeout: 15000 });

  // Ignore "Шалгуурчин"
  let p = await wordPoint(page, "#ce", "Шалгуурчин");
  await page.mouse.click(p.x, p.y);
  let buttons = await waitForCard(page, 0);
  await page.waitForFunction(() => document.querySelector("mn-spell-layer").shadowRoot.querySelector(".card .suggestions button, .card .none"), { timeout: 5000 });
  buttons = await cardButtons(page);
  const ignore = buttons.find((b) => b.text === "Алгасах");
  await page.mouse.click(ignore.x, ignore.y);
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size === 1, { timeout: 3000 });
  assert.deepEqual(await highlightTexts(page), ["Зөвбичигч"]);

  // Add "Зөвбичигч" to the personal dictionary
  p = await wordPoint(page, "#ce", "Зөвбичигч");
  await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => document.querySelector("mn-spell-layer").shadowRoot.querySelector(".card"), { timeout: 5000 });
  buttons = await cardButtons(page);
  const add = buttons.find((b) => b.text === "Толинд нэмэх");
  await page.mouse.click(add.x, add.y);
  await page.waitForFunction(() => !CSS.highlights.get("mn-spell-error")?.size, { timeout: 3000 });
  await page.close();

  // New page: the added word stays accepted, the ignored one is flagged again.
  page = await openFixture();
  await page.focus("#ce");
  await page.keyboard.type("Зөвбичигч болон Шалгуурчин");
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size === 1, { timeout: 15000 });
  assert.deepEqual(await highlightTexts(page), ["Шалгуурчин"]);
  await page.close();

  // The options page lists the personal word.
  const opts = await browser.newPage();
  await opts.goto(`chrome-extension://${extensionId}/options.html?tab`);
  await opts.waitForFunction(() => document.querySelectorAll("#words li").length > 0, { timeout: 5000 });
  const words = await opts.$$eval("#words li span", (els) => els.map((e) => e.textContent));
  assert.deepEqual(words, ["Зөвбичигч"]);
  await opts.close();
});

test("large document stays responsive", async () => {
  const page = await openFixture();
  const para = "Монгол Улс Үндсэн хуулиараа Монгол хэл бол төрийн албан ёсны хэл мөн хэмээн зарлан тунхагласан. ";
  await page.evaluate((html) => {
    document.querySelector("#ce").innerHTML = html;
  }, Array.from({ length: 400 }, (_, i) => `<p>${para}${i % 50 === 0 ? "алдаатаай " : ""}</p>`).join(""));
  const t0 = Date.now();
  await page.focus("#ce");
  await page.waitForFunction(() => CSS.highlights.get("mn-spell-error")?.size === 8, { timeout: 15000 });
  timings.check400Paragraphs = Date.now() - t0;
  const chars = await page.evaluate(() => document.querySelector("#ce").textContent.length);
  timings.check400ParagraphsChars = chars;
  await page.close();
});
