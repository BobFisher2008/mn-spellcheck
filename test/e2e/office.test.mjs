/**
 * Office task panes in real Chrome against a scripted office.js stand-in.
 *
 *   npm run test:e2e        (builds dist/ first via the pretest:e2e script)
 *
 * What this verifies: the engine worker loads dict-mn over HTTP inside a
 * browser task pane; the panes list issues; Word annotations get correct
 * start/length offsets; replacements target the right occurrence; the Outlook
 * pane skips quoted replies and only writes through the user's selection.
 * What it does NOT verify: real Word/Outlook behaviour (see docs/TEST_REPORT.md).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { startServer } from "../../build/serve-office.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OFFICE = join(HERE, "..", "..", "dist", "office");
if (!existsSync(join(OFFICE, "word", "taskpane.html"))) throw new Error(`${OFFICE} is not built - run: npm run build:office (npm run test:e2e does this for you)`);
const FAKE = readFileSync(join(HERE, "fake-office.js"), "utf8");
const executablePath = process.env.BROWSER_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
let browser;
let server;
const timings = {};

before(async () => {
  server = await startServer({ port: 0, http: true });
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADLESS !== "0", args: ["--no-first-run"] });
});
after(async () => {
  await browser?.close();
  await server?.close();
  console.log("office timings(ms):", JSON.stringify(timings));
});

async function openPane(path, config) {
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warn") console.log(`[page ${m.type()}]`, m.text()); });
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().startsWith("https://appsforoffice.microsoft.com/")) {
      r.respond({ status: 200, contentType: "text/javascript", body: `window.__fakeOfficeConfig=${JSON.stringify(config)};\n${FAKE}` });
    } else r.continue();
  });
  const t0 = Date.now();
  await page.goto(`${server.url}${path}`, { waitUntil: "load" });
  return { page, t0 };
}

const listWords = (page) => page.$$eval("#issues li .word", (els) => els.map((e) => e.textContent));
const clickSuggestion = async (page, liIndex, text) => {
  await page.waitForFunction(
    (i, t) => [...document.querySelectorAll("#issues li")[i]?.querySelectorAll("button.suggestion") ?? []].some((b) => b.textContent === t && !b.disabled),
    { timeout: 5000 }, liIndex, text,
  );
  await page.evaluate((i, t) => {
    [...document.querySelectorAll("#issues li")[i].querySelectorAll("button.suggestion")].find((b) => b.textContent === t).click();
  }, liIndex, text);
};

test("Word pane: lists issues, annotates with correct offsets, replaces the right occurrence", async () => {
  const { page, t0 } = await openPane("/word/taskpane.html", {
    host: "Word",
    sets: ["WordApi 1.6", "WordApi 1.7", "WordApi 1.8"],
    paragraphs: ["Энэ бол зөв өгүүлбэр.", "алдаатаайх нь алдаатаай байна.", "Сайн байна уу."],
  });
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 2, { timeout: 15000 });
  timings.wordFirstResults = Date.now() - t0;
  assert.deepEqual(await listWords(page), ["алдаатаайх", "алдаатаай"]);
  // annotations are inserted after suggestions for the pop-up card are ready
  await page.waitForFunction(() => window.__fake.annotations.size === 2, { timeout: 5000 });

  const anns = await page.evaluate(() => [...window.__fake.annotations.values()].filter((a) => !a.deleted)
    .map((a) => ({ para: a.paraId, start: a.start, length: a.length, sugg: a.critique.popupOptions?.suggestions, title: a.critique.popupOptions?.titleResourceId })));
  assert.deepEqual(anns.map(({ sugg, ...x }) => x), [
    { para: "para-1", start: 0, length: 10, title: "MN.Title" },
    { para: "para-1", start: 14, length: 9, title: "MN.Title" },
  ]);
  assert.ok(anns[1].sugg.length <= 3 && anns[1].sugg[0] === "алдаатай", JSON.stringify(anns[1].sugg));

  // Replace the SECOND issue: "алдаатаай" occurs twice as a substring (inside
  // "алдаатаайх" first), so the occurrence index must be 1.
  await clickSuggestion(page, 1, "алдаатай");
  await page.waitForFunction(() => window.__fake.paras[1].text === "алдаатаайх нь алдаатай байна.", { timeout: 5000 });
  const log = await page.evaluate(() => window.__fake.log.filter((l) => l.op === "insertText" || l.op === "select"));
  assert.deepEqual(log, [{ op: "insertText", para: "para-1", start: 14, old: "алдаатаай", new: "алдаатай" }], "no selection change, one targeted edit");

  // re-check leaves one issue and re-annotates only that paragraph
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 1, { timeout: 5000 });
  const live = await page.evaluate(() => [...window.__fake.annotations.values()].filter((a) => !a.deleted).map((a) => [a.paraId, a.start, a.length]));
  assert.deepEqual(live, [["para-1", 0, 10]]);
  await page.close();
});

test("Word pane: a caret inside the corrected word ends up after it; a caret elsewhere is not moved", async () => {
  // "Би монгл хэлээр бичнэ." — "монгл" spans 3..8; after correction "монгол" spans 3..9.
  const cfg = { host: "Word", sets: [], paragraphs: ["Би монгл хэлээр бичнэ.", "Өөр мөр."] };

  let { page } = await openPane("/word/taskpane.html", cfg);
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 1, { timeout: 15000 });
  await page.evaluate(() => window.__fake.setSelection("para-0", 5)); // user's caret inside the word
  await clickSuggestion(page, 0, "монгол");
  await page.waitForFunction(() => window.__fake.paras[0].text === "Би монгол хэлээр бичнэ.", { timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => window.__fake.selection), { para: "para-0", start: 9, end: 9 });
  await page.close();

  ({ page } = await openPane("/word/taskpane.html", cfg));
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 1, { timeout: 15000 });
  await page.evaluate(() => window.__fake.setSelection("para-1", 2)); // caret in another paragraph
  await clickSuggestion(page, 0, "монгол");
  await page.waitForFunction(() => window.__fake.paras[0].text === "Би монгол хэлээр бичнэ.", { timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => window.__fake.selection), { para: "para-1", start: 2, end: 2 });
  assert.equal(await page.evaluate(() => window.__fake.log.filter((l) => l.op === "select").length), 0, "selection never touched");
  await page.close();
});

test("Word pane: accepting a suggestion in Word's pop-up card applies it once", async () => {
  const { page } = await openPane("/word/taskpane.html", {
    host: "Word", sets: ["WordApi 1.6", "WordApi 1.7", "WordApi 1.8"], paragraphs: ["Би монгл хэлээр бичнэ."],
  });
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 1, { timeout: 15000 });
  await page.waitForFunction(() => window.__fake.annotations.size === 1, { timeout: 5000 });
  const id = await page.evaluate(() => [...window.__fake.annotations.keys()][0]);
  await page.evaluate((id) => window.__fake.firePopup({ id, action: "Accept", critiqueSuggestion: "монгол" }), id);
  await page.waitForFunction(() => window.__fake.paras[0].text === "Би монгол хэлээр бичнэ.", { timeout: 5000 });
  // firing again (as if Word had already applied it) must not double-apply
  await page.evaluate((id) => window.__fake.firePopup({ id, action: "Accept", critiqueSuggestion: "монгол" }), id);
  assert.equal(await page.evaluate(() => window.__fake.paras[0].text), "Би монгол хэлээр бичнэ.");
  await page.close();
});

test("Word pane without WordApi 1.7: list only, no annotations attempted", async () => {
  const { page } = await openPane("/word/taskpane.html", { host: "Word", sets: [], paragraphs: ["Би монгл хэлээр бичнэ."] });
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 1, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__fake.annotations.size), 0);
  assert.equal(await page.$eval("#annotate", (e) => e.disabled), true);
  await clickSuggestion(page, 0, "монгол");
  await page.waitForFunction(() => window.__fake.paras[0].text === "Би монгол хэлээр бичнэ.", { timeout: 5000 });
  await page.close();
});

test("Outlook pane: skips quoted thread, checks subject, writes only via the user's selection", async () => {
  const { page } = await openPane("/outlook/taskpane.html", {
    host: "Outlook",
    sets: ["Mailbox 1.14"],
    subject: "Хурлын тэмдэглл",
    bodyHtml:
      '<div><p>Сайн байна уу. Би <b>алдаатаай</b> захиа бичлээ.</p><p>Баярлалаа.</p></div>' +
      '<div id="appendonsend"></div><hr><div id="divRplyFwdMsg"><b>From:</b> Бат</div>' +
      "<div><p>Өмнөх захидал доторх буруу үг: гуравдахьь.</p></div>",
  });
  await page.waitForFunction(() => document.querySelectorAll("#issues li").length === 2, { timeout: 15000 });
  assert.deepEqual(await listWords(page), ["тэмдэглл", "алдаатаай"], "quoted reply text is not checked");
  const getOpts = await page.evaluate(() => window.__fake.log.find((l) => l.op === "body.getAsync").opts);
  assert.equal(getOpts.bodyMode, "hostConfig");

  // Without a matching selection, suggestion buttons are disabled.
  assert.equal(await page.$$eval("#issues li:nth-child(2) button.suggestion", (bs) => bs.every((b) => b.disabled)), true);

  // User double-clicks the word in the body (selection includes trailing space).
  await page.evaluate(() => window.__fake.select("алдаатаай "));
  await clickSuggestion(page, 1, "алдаатай");
  await page.waitForFunction(() => window.__fake.mail.sets.length === 1, { timeout: 5000 });
  const set = await page.evaluate(() => window.__fake.mail.sets[0]);
  assert.deepEqual(set, { data: "алдаатай ", opts: { coercionType: "text" } }, "trailing space preserved, plain text into selection");

  // A selection that does not match the word is never overwritten.
  await page.evaluate(() => window.__fake.select("Баярлалаа"));
  await page.evaluate(() => {
    const li = [...document.querySelectorAll("#issues li")].find((l) => l.querySelector(".word")?.textContent === "тэмдэглл");
    li?.querySelector("button.suggestion")?.removeAttribute("disabled");
    li?.querySelector("button.suggestion")?.click();
  });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await page.evaluate(() => window.__fake.mail.sets.length), 1, "no write when selection differs");
  await page.close();
});
