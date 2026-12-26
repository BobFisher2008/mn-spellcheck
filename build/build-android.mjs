// Android app of the kids' spelling game: node build/build-android.mjs [debug|release]
//
// 1. builds the game page (build/build.mjs games) and copies it to dist/android-assets/games,
// 2. runs Gradle in android/ (JDK: JAVA_HOME or Android Studio's bundled one; SDK: ANDROID_HOME
//    or the default Android Studio location, written to android/local.properties),
// 3. copies the APK to dist/android/.
// A release build is signed only when android/keystore.properties exists (see docs/ANDROID.md).
import { cp, mkdir, rm, readdir } from "node:fs/promises";
import { statSync, writeFileSync } from "node:fs";

// statSync, not existsSync: existsSync checks access rights and can miss folders under Program Files
const existsSync = (p) => { try { statSync(p); return true; } catch { return false; } };
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const type = process.argv[2] ?? "debug";
if (!["debug", "release"].includes(type)) throw new Error("usage: node build/build-android.mjs [debug|release]");
const win = process.platform === "win32";

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: win && /\.(bat|cmd)$/.test(cmd), ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.status ?? r.error})`);
};

// 1. the game page
run(process.execPath, [join(ROOT, "build", "build.mjs"), "games"]);
const assets = join(ROOT, "dist", "android-assets", "games");
await rm(join(ROOT, "dist", "android-assets"), { recursive: true, force: true });
await mkdir(assets, { recursive: true });
await cp(join(ROOT, "dist", "games"), assets, {
  recursive: true,
  filter: (src) => !src.endsWith(".map") && !src.endsWith("bank.json"), // the app loads bank.js
});

// 2. Gradle
const local = process.env.LOCALAPPDATA ?? "";
const javaHome = process.env.JAVA_HOME || [
  "C:/Program Files/Android/Android Studio/jbr",
  "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
  "/opt/android-studio/jbr",
].find((p) => existsSync(p));
if (!javaHome) throw new Error("No JDK found: set JAVA_HOME (JDK 17 or newer), or install Android Studio.");
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || [
  join(local, "Android", "Sdk"),
  join(process.env.HOME ?? "", "Library", "Android", "sdk"),
  join(process.env.HOME ?? "", "Android", "Sdk"),
].find((p) => existsSync(p));
if (!sdk) throw new Error("No Android SDK found: set ANDROID_HOME, or install Android Studio.");
const androidDir = join(ROOT, "android");
writeFileSync(join(androidDir, "local.properties"), `sdk.dir=${sdk.replaceAll("\\", "/")}\n`);
const task = type === "release" ? "assembleRelease" : "assembleDebug";
run(join(androidDir, win ? "gradlew.bat" : "gradlew"), [task, "--console=plain"], {
  cwd: androidDir,
  env: { ...process.env, JAVA_HOME: javaHome },
});

// 3. the APK
const apkDir = join(androidDir, "app", "build", "outputs", "apk", type);
const apks = (await readdir(apkDir)).filter((f) => f.endsWith(".apk"));
if (!apks.length) throw new Error(`no APK in ${apkDir}`);
const outDir = join(ROOT, "dist", "android");
await mkdir(outDir, { recursive: true });
for (const f of apks) {
  const name = f.replace(/^app-/, "zov-biche-");
  await cp(join(apkDir, f), join(outDir, name));
  console.log("android ->", join(outDir, name));
}
