// Publishes the Android app as a GitHub release in the public download repository:
//   npm run release:android            (builds a signed release APK first)
//
// The code repository is private; the APK goes to a separate public repository (default
// <owner of origin>/zov-biche-app, or ZOV_BICHE_REPO=owner/name), whose page links to
//   https://github.com/<repo>/releases/latest/download/zov-biche.apk
// so the install link never changes. Each release needs a new versionCode / versionName in
// android/app/build.gradle.kts, its news in android/whats-new.json, and the same keystore
// (android/keystore.properties), or phones will refuse to install the update over the old version.
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.status ?? r.error})`);
  return r;
};

if (!existsSync(join(ROOT, "android", "keystore.properties")))
  throw new Error("android/keystore.properties is missing: a release must be signed with the app's key (docs/ANDROID.md).");

const gradle = readFileSync(join(ROOT, "android", "app", "build.gradle.kts"), "utf8");
const version = gradle.match(/versionName\s*=\s*"([^"]+)"/)?.[1];
const code = gradle.match(/versionCode\s*=\s*(\d+)/)?.[1];
if (!version || !code) throw new Error("versionName / versionCode not found in android/app/build.gradle.kts");

const news = JSON.parse(readFileSync(join(ROOT, "android", "whats-new.json"), "utf8"))[version];
if (!news) throw new Error(`android/whats-new.json says nothing about ${version}`);

const origin = spawnSync("git", ["remote", "get-url", "origin"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
const owner = origin.match(/github\.com[:/]([^/]+)\//)?.[1];
const repo = process.env.ZOV_BICHE_REPO ?? (owner && `${owner}/zov-biche-app`);
if (!repo) throw new Error("Set ZOV_BICHE_REPO=owner/name");

const tag = `v${version}`;
if (spawnSync("gh", ["release", "view", tag, "--repo", repo], { stdio: "ignore" }).status === 0)
  throw new Error(`${repo} already has ${tag}: raise versionCode and versionName in android/app/build.gradle.kts`);

run(process.execPath, [join(ROOT, "build", "build-android.mjs"), "release"]);
const apk = join(ROOT, "dist", "android", "zov-biche.apk");
copyFileSync(join(ROOT, "dist", "android", "zov-biche-release.apk"), apk);

const notes = `«Зөв бичье!» ${version} (код ${code}). Android 7.0 ба түүнээс шинэ утсанд. Интернэт хэрэггүй.\n\nШинэ зүйл: ${news}\n\nСуулгах: zov-biche.apk файлыг утсандаа татаж аваад нээнэ. Хуучин хувилбарыг бүү устгаарай: устгавал цуглуулсан од арилна.`;
run("gh", ["release", "create", tag, apk, "--repo", repo, "--title", `Зөв бичье! ${version}`, "--notes", notes, "--latest"]);
console.log(`published: https://github.com/${repo}/releases/latest/download/zov-biche.apk`);
