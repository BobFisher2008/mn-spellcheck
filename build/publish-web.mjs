// Publishes the kids' game as a web app on the public download site:
//   npm run publish:web
//
// Builds the game page (with its manifest, icons and offline copy, see build/build.mjs) and puts it
// in app/ of the public repository (default <owner of origin>/zov-biche-app, or
// ZOV_BICHE_REPO=owner/name), which GitHub Pages serves at
//   https://<owner>.github.io/zov-biche-app/app/
// Opened there, the game can be saved to the home screen ("Add to Home screen" / "Install app")
// and then plays with no internet. Phones pick up a new version the next time the game is opened
// online. Uses the gh CLI and git; the code repository itself stays private.
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", encoding: "utf8", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.status ?? r.error})`);
  return r;
};

const origin = spawnSync("git", ["remote", "get-url", "origin"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
const owner = origin.match(/github\.com[:/]([^/]+)\//)?.[1];
const repo = process.env.ZOV_BICHE_REPO ?? (owner && `${owner}/zov-biche-app`);
if (!repo) throw new Error("Set ZOV_BICHE_REPO=owner/name");

run(process.execPath, [join(ROOT, "build", "build.mjs"), "games"]);

const work = await mkdtemp(join(tmpdir(), "zov-biche-web-"));
try {
  run("gh", ["repo", "clone", repo, work, "--", "--depth", "1", "--quiet"]);
  const app = join(work, "app");
  await rm(app, { recursive: true, force: true });
  await cp(join(ROOT, "dist", "games"), app, { recursive: true, filter: (src) => !src.endsWith(".map") && !src.endsWith("bank.json") });
  // The link back to the spellchecker site does not belong on the download site
  const page = join(app, "index.html");
  await writeFile(page, (await readFile(page, "utf8")).replace(/\s*<a class="weblink" href="\.\.\/">[^<]*<\/a>/g, ""));

  const git = (...a) => run("git", ["-C", work, ...a], { stdio: ["ignore", "pipe", "inherit"] }).stdout;
  git("add", "-A", "app");
  if (!git("status", "--porcelain").trim()) { console.log("web app: no changes"); process.exit(0); }
  const commit = spawnSync("git", ["-C", ROOT, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim();
  git("-c", "user.name=Claude", "-c", "user.email=noreply@anthropic.com", "commit", "-q", "-m", `Web app from ${commit}`);
  git("push", "-q", "origin", "HEAD");
  console.log(`published: https://${repo.split("/")[0].toLowerCase()}.github.io/${repo.split("/")[1]}/app/ (live in 1-2 minutes)`);
} finally {
  await rm(work, { recursive: true, force: true });
}
