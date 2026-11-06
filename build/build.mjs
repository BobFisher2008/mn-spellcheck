// Build script: node build/build.mjs [extension|office|all]
import * as esbuild from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2] ?? "all";
// Dictionary variant: mn_MN_2018 (default; 2018 «журамласан толь» standard, built by
// tools/dict/build-2018.ts) or mn_MN (upstream dict-mn, Damdinsüren 1983 base).
const DICT_VARIANT = process.env.DICT ?? "mn_MN_2018";
const DICT = join(ROOT, "dictionaries", DICT_VARIANT);

const common = {
  bundle: true,
  format: "esm",
  target: ["chrome116", "edge116", "firefox128", "safari16"],
  loader: { ".css": "text" },
  sourcemap: "linked",
  logLevel: "warning",
  legalComments: "eof",
};

async function copyDictionary(dest) {
  await mkdir(dest, { recursive: true });
  for (const f of ["mn_MN.aff", "mn_MN.dic", "supplement.dic", "LICENSE", "README_mn_MN.txt", "README.md"]) {
    if (existsSync(join(DICT, f))) await cp(join(DICT, f), join(dest, f));
  }
  console.log("dictionary:", DICT_VARIANT);
}

// Hunspell's WASM is embedded in @farscrl/hunspell-wasm's JS glue and bundled by
// esbuild, so only the license notices need copying.
async function copyLicenses(dest) {
  await mkdir(dest, { recursive: true });
  await cp(join(ROOT, "LICENSE"), join(dest, "LICENSE-mn-spellcheck.txt")); // MIT: notice must ship with copies
  await cp(join(ROOT, "THIRD_PARTY_NOTICES.md"), join(dest, "THIRD_PARTY_NOTICES.md"));
  await cp(join(ROOT, "node_modules", "@farscrl", "hunspell-wasm", "LICENSE"), join(dest, "LICENSE-hunspell-wasm-wrapper.txt"));
}

async function buildExtension() {
  const out = join(ROOT, "dist", "extension");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const src = join(ROOT, "src", "extension");
  await esbuild.build({
    ...common,
    entryPoints: {
      background: join(src, "background.ts"),
      offscreen: join(src, "offscreen.ts"),
      options: join(src, "options.ts"),
    },
    outdir: out,
  });
  // Content scripts are classic scripts (not modules): bundle as IIFE.
  await esbuild.build({ ...common, format: "iife", entryPoints: { content: join(src, "content", "main.ts") }, outdir: out });
  for (const f of ["manifest.json", "offscreen.html", "options.html", "options.css"]) await cp(join(src, f), join(out, f));
  await cp(join(src, "content", "content.css"), join(out, "content.css"));
  await cp(join(ROOT, "assets", "icons"), join(out, "icons"), { recursive: true });
  await copyDictionary(join(out, "dict"));
  await copyLicenses(join(out, "licenses"));
  console.log("extension ->", out);
}

async function buildOffice() {
  const out = join(ROOT, "dist", "office");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const src = join(ROOT, "src", "office");
  await esbuild.build({
    ...common,
    entryPoints: {
      "word/taskpane": join(src, "word", "taskpane.ts"),
      "outlook/taskpane": join(src, "outlook", "taskpane.ts"),
      "engine/worker": join(src, "engine-worker.ts"),
    },
    outdir: out,
  });
  for (const f of ["index.html", "word/taskpane.html", "outlook/taskpane.html", "commands.html", "shared.css"]) {
    await mkdir(dirname(join(out, f)), { recursive: true });
    await cp(join(src, f), join(out, f));
  }
  // Manifests: substitute the HTTPS origin the add-in is served from.
  const base = (process.env.ADDIN_BASE_URL ?? "https://localhost:3000").replace(/\/$/, "");
  await mkdir(join(out, "manifests"), { recursive: true });
  for (const f of ["manifest-word.xml", "manifest-outlook.xml"]) {
    const xml = (await readFile(join(src, "manifests", f), "utf8")).replaceAll("{{BASE_URL}}", base);
    await writeFile(join(out, "manifests", f), xml);
  }
  await cp(join(ROOT, "assets", "icons"), join(out, "icons"), { recursive: true });
  await copyDictionary(join(out, "dict"));
  // Pre-compressed copies for static hosts that do not gzip .dic/.aff (GitHub Pages).
  for (const f of ["mn_MN.dic", "mn_MN.aff"]) {
    await writeFile(join(out, "dict", `${f}.gz`), gzipSync(await readFile(join(out, "dict", f)), { level: 9 }));
  }
  await copyLicenses(join(out, "licenses"));
  console.log("office ->", out);
}

if (target === "extension" || target === "all") await buildExtension();
if (target === "office" || target === "all") await buildOffice();
