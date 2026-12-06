// Publish the Office add-in to GitHub Pages.
//
//   gh auth login                      (once)
//   node build/deploy-pages.mjs [--repo owner/name] [--dry-run]
//
// What gets published (public!): the BUILT add-in only — dist/office without source
// maps, a landing page, the two manifests, the Windows installer configured for
// this site, and the spelling games at /games/. Source code is not pushed. Text checked by users never reaches the site.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const repoArg = args[args.indexOf("--repo") + 1];

function sh(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: "utf8", ...opts });
  if (r.status !== 0 && !opts.allowFail) throw new Error(`${cmd} ${argv.join(" ")} failed:\n${r.stderr || r.stdout}`);
  return r;
}
const gh = (...a) => sh("gh", a);

// ---- target repository and site URL
const me = JSON.parse(gh("api", "user").stdout);
const repo = args.includes("--repo") ? repoArg : `${me.login}/mn-spellcheck-addin`;
const [owner, name] = repo.split("/");
const base = `https://${owner.toLowerCase()}.github.io/${name}`;
console.log(`site: ${base}\nrepo: ${repo}`);

// ---- build the add-in and an installer that points at this site
sh(process.execPath, [join(ROOT, "build", "build.mjs"), "office"], { stdio: "inherit", env: { ...process.env, ADDIN_BASE_URL: base } });
const iniSrc = readFileSync(join(ROOT, "installer", "installer.ini"), "utf8");
const ini = /^addin_base_url=.*$/m.test(iniSrc) ? iniSrc.replace(/^addin_base_url=.*$/m, `addin_base_url=${base}`) : `${iniSrc}\naddin_base_url=${base}\n`;
const site = join(ROOT, "dist", "pages");
rmSync(site, { recursive: true, force: true });
mkdirSync(join(site, "download"), { recursive: true });
const iniPath = join(ROOT, "dist", "installer-pages.ini");
writeFileSync(iniPath, ini);
sh(process.execPath, [join(ROOT, "build", "build-installer.mjs"), iniPath, join(site, "download", "MongolianSpellcheckSetup.exe")], { stdio: "inherit" });

// ---- assemble the site (no source maps)
const copy = (from, to) => {
  for (const n of readdirSync(from)) {
    const p = join(from, n);
    if (statSync(p).isDirectory()) { mkdirSync(join(to, n), { recursive: true }); copy(p, join(to, n)); }
    else if (!n.endsWith(".map")) cpSync(p, join(to, n));
  }
};
copy(join(ROOT, "dist", "office"), site);
// Spelling games at /games/ (each deploy replaces the whole site, so they must be built here too)
sh(process.execPath, [join(ROOT, "build", "build.mjs"), "games"], { stdio: "inherit" });
mkdirSync(join(site, "games"), { recursive: true });
copy(join(ROOT, "dist", "games"), join(site, "games"));
writeFileSync(join(site, ".nojekyll"), ""); // serve files as-is
console.log(`site assembled in ${site}`);
if (dryRun) process.exit(0);

// ---- repository (public: required for free GitHub Pages)
const exists = sh("gh", ["repo", "view", repo, "--json", "name"], { allowFail: true }).status === 0;
if (!exists) {
  gh("repo", "create", repo, "--public", "--description", "Mongolian (Cyrillic) spellcheck add-in for Word and Outlook — hosted files (GitHub Pages)");
  console.log(`created ${repo}`);
}

// ---- commit the site to gh-pages (fresh history each deploy) and push with gh's credentials
const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
const git = (...a) => sh("git", ["-C", site, ...a]);
git("init", "-q", "-b", "gh-pages");
git("config", "user.name", me.name || me.login);
git("config", "user.email", `${me.id}+${me.login}@users.noreply.github.com`); // no personal e-mail in the public history
git("add", "-A");
git("commit", "-q", "-m", `Deploy Mongolian Spellcheck add-in ${version}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`);
sh("git", ["-C", site, "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "push", "-q", "--force", `https://github.com/${repo}.git`, "gh-pages"]);
console.log("pushed gh-pages");

// ---- enable Pages (idempotent) and wait for the build
const pages = sh("gh", ["api", `repos/${repo}/pages`], { allowFail: true });
if (pages.status !== 0) {
  gh("api", "-X", "POST", `repos/${repo}/pages`, "-f", "source[branch]=gh-pages", "-f", "source[path]=/");
  console.log("GitHub Pages enabled");
}
const deadline = Date.now() + 10 * 60_000;
for (;;) {
  const r = sh("gh", ["api", `repos/${repo}/pages/builds/latest`], { allowFail: true });
  const status = r.status === 0 ? JSON.parse(r.stdout).status : "pending";
  if (status === "built") break;
  if (status === "errored") throw new Error("GitHub Pages build failed");
  if (Date.now() > deadline) throw new Error("timed out waiting for GitHub Pages");
  await new Promise((res) => setTimeout(res, 10_000));
}
for (const p of ["/", "/word/taskpane.html", "/dict/mn_MN.dic.gz", "/manifests/manifest-word.xml", "/games/", "/games/bank.json"]) {
  let ok = false;
  for (let i = 0; i < 30 && !ok; i++) {
    ok = (await fetch(base + p, { method: "HEAD" }).catch(() => null))?.ok ?? false;
    if (!ok) await new Promise((res) => setTimeout(res, 10_000));
  }
  console.log(`${ok ? "OK  " : "FAIL"} ${base}${p}`);
}

// ---- remember the address for future installer builds
if (!/^addin_base_url=\S/m.test(iniSrc)) {
  writeFileSync(join(ROOT, "installer", "installer.ini"), ini);
  console.log("installer/installer.ini: addin_base_url set");
}
console.log(`\nLive: ${base}/`);
