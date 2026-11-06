/**
 * Installer tests (Windows only). Runs real MnSpellSetup.exe builds silently with every
 * write redirected:  files -> a temp folder,  registry -> HKCU\Software\MnSpellTest\<case>.
 * Nothing touches the real Chrome/Office/"Apps & features" keys.
 *
 *   npm run build:installer && npm run test:installer
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// built from installer/installer.ini (INSTALLER_EXE overrides, e.g. while the default file is in use)
const DEFAULT_EXE = process.env.INSTALLER_EXE ?? join(ROOT, "dist", "installer", "MongolianSpellcheckSetup.exe");
const TMP = mkdtempSync(join(tmpdir(), "mnspell-installer-"));
const TEST_ROOT = "Software\\MnSpellTest";
const WORD_ID = "8c375bd5-4eab-446d-b547-b76a95bd9d57";

after(() => {
  spawnSync("reg", ["delete", `HKCU\\${TEST_ROOT}`, "/f"], { encoding: "utf8" });
  rmSync(TMP, { recursive: true, force: true });
});

const run = (exe, ...args) => spawnSync(exe, args, { encoding: "utf8", timeout: 120000 }).status;
function regValue(path, name) {
  const r = spawnSync("reg", ["query", `HKCU\\${path}`, "/v", name], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const line = r.stdout.split(/\r?\n/).find((l) => l.trim().startsWith(name));
  return line ? line.trim().split(/\s{2,}|\t/).slice(2).join(" ") : null;
}
const regKeyExists = (path) => spawnSync("reg", ["query", `HKCU\\${path}`], { encoding: "utf8" }).status === 0;
const officeInstalled = regKeyExists("Software\\Microsoft\\Office\\16.0");
const files = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)).map((f) => `${n}/${f}`) : [n]));
const uninstallKey = (root) => `${root}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MongolianSpellcheck`;

function buildVariant(name, ini) {
  const iniPath = join(TMP, `${name}.ini`);
  writeFileSync(iniPath, ini);
  const exe = join(TMP, name, "MongolianSpellcheckSetup.exe");
  const r = spawnSync(process.execPath, [join(ROOT, "build", "build-installer.mjs"), iniPath, exe], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  return exe;
}

test("build without an add-in host (browser parked): installs nothing, exits 3, writes nothing", () => {
  const exe = buildVariant("nohost", "include_browser_extension=false\naddin_base_url=\n");
  const dir = join(TMP, "default");
  const root = `${TEST_ROOT}\\default`;
  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 3);
  assert.equal(existsSync(dir), false);
  assert.equal(regKeyExists(root), false);
});

test("Office pilot build: Word sideload key + Outlook manifest, licence shipped, no extension; clean uninstall", { skip: !officeInstalled && "Office not installed" }, () => {
  const exe = buildVariant("office", "include_browser_extension=false\naddin_base_url=https://spell.example.invalid/addin\n");
  const dir = join(TMP, "office-install");
  const root = `${TEST_ROOT}\\office`;
  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 0);

  const installed = files(dir);
  for (const f of ["MongolianSpellcheckSetup.exe", "install.log", "LICENSE.txt", "THIRD_PARTY_NOTICES.md", "office/manifest-word.xml", "office/manifest-outlook.xml"]) {
    assert.ok(installed.includes(f), `missing ${f}`);
  }
  assert.ok(!installed.some((f) => f.startsWith("extension/")), "parked extension is not shipped");
  assert.match(readFileSync(join(dir, "LICENSE.txt"), "utf8"), /^MIT License/);

  const devKey = `${root}\\Software\\Microsoft\\Office\\16.0\\WEF\\Developer`;
  const manifest = regValue(devKey, WORD_ID);
  assert.equal(manifest, join(dir, "office", "manifest-word.xml"));
  assert.match(readFileSync(manifest, "utf8"), /https:\/\/spell\.example\.invalid\/addin\/word\/taskpane\.html/);
  assert.match(readFileSync(join(dir, "office", "manifest-outlook.xml"), "utf8"), /https:\/\/spell\.example\.invalid\/addin\/outlook\/taskpane\.html/);
  assert.equal(regKeyExists(`${root}\\Software\\Google`), false, "no browser keys");
  assert.match(regValue(uninstallKey(root), "DisplayName") ?? "", /Mongolian Spellcheck/);
  assert.match(regValue(uninstallKey(root), "UninstallString") ?? "", /MongolianSpellcheckSetup\.exe" \/uninstall$/);

  assert.equal(run(exe, "/uninstall", "/silent", `/dir:${dir}`, `/regroot:${root}`), 0);
  assert.equal(regValue(devKey, WORD_ID), null);
  assert.equal(regKeyExists(uninstallKey(root)), false);
  assert.equal(regKeyExists(`${root}\\Software\\MongolianSpellcheck`), false, "journal removed");
  assert.equal(existsSync(dir), false);
});

test("Marketplace build: Word AutoInstallAddins key; removed on uninstall", { skip: !officeInstalled && "Office not installed" }, () => {
  const exe = buildVariant("marketplace", "addin_base_url=https://spell.example.invalid/addin/\nword_marketplace_asset_id=WA200000001\n");
  const dir = join(TMP, "marketplace-install");
  const root = `${TEST_ROOT}\\marketplace`;
  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 0);
  const wordKey = `${root}\\Software\\Microsoft\\Office\\16.0\\Wef\\AutoInstallAddins\\Word\\MongolianSpellcheck`;
  assert.equal(regValue(wordKey, "AssetIds"), "WA200000001");
  assert.equal(regValue(`${root}\\Software\\Microsoft\\Office\\16.0\\WEF\\Developer`, WORD_ID), null, "no dev sideload when Marketplace ID is set");
  assert.equal(run(exe, "/uninstall", "/silent", `/dir:${dir}`, `/regroot:${root}`), 0);
  assert.equal(regKeyExists(wordKey), false);
  assert.equal(existsSync(dir), false);
});

test("browser extension still available when un-parked; re-install restores our files and keeps foreign ones", () => {
  const exe = buildVariant("browser", "include_browser_extension=true\nchrome_extension_id=abcdefghijklmnopabcdefghijklmnop\n");
  const dir = join(TMP, "browser-install");
  const root = `${TEST_ROOT}\\browser`;
  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 0);
  const installed = files(dir);
  for (const f of ["extension/manifest.json", "extension/background.js", "extension/dict/mn_MN.dic", "extension/licenses/LICENSE-mn-spellcheck.txt"]) {
    assert.ok(installed.includes(f), `missing ${f}`);
  }
  assert.ok(!installed.some((f) => f.endsWith(".map")), "no source maps shipped");
  const chromeKey = `${root}\\Software\\Google\\Chrome\\Extensions\\abcdefghijklmnopabcdefghijklmnop`;
  assert.equal(regValue(chromeKey, "update_url"), "https://clients2.google.com/service/update2/crx");

  const manifestPath = join(dir, "extension", "manifest.json");
  const original = readFileSync(manifestPath, "utf8");
  writeFileSync(manifestPath, "damaged");                          // one of our files, modified
  writeFileSync(join(dir, "extension", "notes.txt"), "user file");  // a file we did not create
  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 0);
  assert.equal(readFileSync(manifestPath, "utf8"), original, "our file restored on re-install");
  assert.equal(readFileSync(join(dir, "extension", "notes.txt"), "utf8"), "user file", "foreign file kept");

  assert.equal(run(exe, "/uninstall", "/silent", `/dir:${dir}`, `/regroot:${root}`), 0);
  assert.equal(regKeyExists(chromeKey), false);
  assert.equal(existsSync(manifestPath), false, "our files removed");
  assert.equal(readFileSync(join(dir, "extension", "notes.txt"), "utf8"), "user file", "foreign file survives uninstall");
  rmSync(dir, { recursive: true, force: true });
  assert.equal(existsSync(dir), false);
});

const regAdd = (path, name, data) =>
  assert.equal(spawnSync("reg", ["add", `HKCU\\${path}`, "/v", name, "/d", data, "/f"], { encoding: "utf8" }).status, 0);

test("never touches another program's files or registry values (regression: the 'MnSpell' name collision)", { skip: !officeInstalled && "Office not installed" }, () => {
  const exe = buildVariant("collision", "addin_base_url=https://spell.example.invalid/addin\n");
  const dir = join(TMP, "collision-install");
  const root = `${TEST_ROOT}\\collision`;
  // A foreign program already lives in the install folder.
  mkdirSync(join(dir, "lib"), { recursive: true });
  writeFileSync(join(dir, "Other.exe"), "foreign");
  writeFileSync(join(dir, "lib", "other.dll"), "foreign");
  // Foreign registry values next to ours, and one exactly where ours goes.
  const devKey = `${root}\\Software\\Microsoft\\Office\\16.0\\WEF\\Developer`;
  regAdd(`${root}\\Software\\MongolianSpellcheck`, "Foreign", "keep");
  regAdd(devKey, "other-addin", "C:\\other.xml");
  regAdd(devKey, WORD_ID, "C:\\previous.xml");

  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 0);
  assert.equal(regValue(devKey, WORD_ID), join(dir, "office", "manifest-word.xml"));
  assert.equal(run(exe, "/uninstall", "/silent", `/dir:${dir}`, `/regroot:${root}`), 0);

  assert.equal(readFileSync(join(dir, "Other.exe"), "utf8"), "foreign");
  assert.equal(readFileSync(join(dir, "lib", "other.dll"), "utf8"), "foreign");
  assert.equal(existsSync(join(dir, "office")), false, "our files removed");
  assert.equal(existsSync(join(dir, "MongolianSpellcheckSetup.exe")), false);
  assert.equal(regValue(`${root}\\Software\\MongolianSpellcheck`, "Foreign"), "keep", "foreign value in our parent key kept");
  assert.equal(regValue(devKey, "other-addin"), "C:\\other.xml", "neighbouring value kept");
  assert.equal(regValue(devKey, WORD_ID), "C:\\previous.xml", "replaced value restored, not deleted");
});

test("refuses to take over an uninstall entry that belongs to another program", { skip: !officeInstalled && "Office not installed" }, () => {
  const exe = buildVariant("conflict", "addin_base_url=https://spell.example.invalid/addin\n");
  const dir = join(TMP, "conflict-install");
  const root = `${TEST_ROOT}\\conflict`;
  regAdd(uninstallKey(root), "DisplayName", "Someone else");
  assert.equal(run(exe, "/silent", "/nobrowser", `/dir:${dir}`, `/regroot:${root}`), 2);
  assert.equal(regValue(uninstallKey(root), "DisplayName"), "Someone else");
  assert.equal(existsSync(dir), false, "nothing installed");
});

test("GUI renders offscreen (build from installer/installer.ini)", () => {
  assert.ok(existsSync(DEFAULT_EXE), "run npm run build:installer first");
  const png = join(ROOT, "dist", "installer", "screenshot.png");
  assert.equal(run(DEFAULT_EXE, `/screenshot:${png}`, `/regroot:${TEST_ROOT}\\gui`), 0);
  assert.ok(statSync(png).size > 5000);
});
