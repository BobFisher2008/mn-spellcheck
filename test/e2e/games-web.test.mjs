// The kids' game as a web app, served over HTTP as on the public download site: it offers to be
// installed (manifest, icons, service worker), keeps an offline copy, and opens with no network.
//   npm run build:games && node --test test/e2e/games-web.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = join(ROOT, "dist", "games");
const executablePath = process.env.BROWSER_PATH ?? [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "Application", "chrome.exe"),
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => existsSync(p));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".mp3": "audio/mpeg", ".css": "text/css", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8" };

let server, browser, page, base;
before(async () => {
  assert.ok(existsSync(join(DIR, "sw.js")), "run npm run build:games first");
  // The game under /app/, as on the download site (localhost counts as a secure origin)
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!path.startsWith("/app/")) { res.writeHead(404).end(); return; }
    let file = normalize(join(DIR, path.slice(5)));
    if (!file.startsWith(DIR)) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://localhost:${server.address().port}/app/`;
  browser = await puppeteer.launch({ executablePath, headless: process.env.HEADLESS !== "0", args: ["--no-first-run", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
  page = await browser.newPage();
});
after(async () => { await browser?.close(); server?.close(); });

test("the page is an installable web app: manifest with icons, service worker in control", async () => {
  await page.goto(base);
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]').href;
    return (await fetch(href)).json();
  });
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.deepEqual(manifest.icons.map((i) => i.sizes), ["192x192", "512x512"]);
  for (const i of manifest.icons) assert.equal((await page.evaluate(async (src) => (await fetch(src)).status, i.src)), 200, i.src);
  await page.evaluate(() => navigator.serviceWorker.ready); // installed: every file is in the offline copy
  await page.reload();
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), "service worker controls the page");
});

test("with no network the saved copy opens and the game plays", async () => {
  await page.setOfflineMode(true);
  try {
    await page.reload({ waitUntil: "load" });
    assert.equal(await page.evaluate(() => !!window.MN_KIDS_BANK), true, "question bank from the offline copy");
    assert.equal(await page.$$eval(".door", (d) => d.length), 4, "home screen");
    if (existsSync(join(DIR, "audio"))) assert.equal(await page.evaluate(async () => { const a = new Audio("audio/line-hello.mp3"); await new Promise((ok, no) => { a.onloadedmetadata = ok; a.onerror = no; }); return a.duration > 0.5; }), true, "voice from the offline copy");
    await (await page.$$(".door"))[3].click();
    assert.equal(await page.$eval("#welcome", (e) => !e.hidden), true);
    await page.click("#begin");
    await page.waitForFunction(() => !document.getElementById("play").hidden && document.querySelector("#opts .opt"));
    assert.ok((await page.$$("#opts .opt")).length >= 2);
  } finally {
    await page.setOfflineMode(false);
  }
});
