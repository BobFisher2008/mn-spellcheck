// Build the Windows desktop add-in (Word + classic Outlook COM add-in):  node build/build-desktop.mjs
//
// Needs Visual Studio 2022 Build Tools (C++ "Desktop development" workload) - found via vswhere.
//   1. desktop/vendor/hunspell-1.7.3 -> dist/desktop/{x64,x86}/libhunspell.dll  (MSVC, static CRT)
//   2. desktop/src/*.cs              -> dist/desktop/MongolianSpellcheck.Desktop.dll (.NET Framework 4.8, AnyCPU)
//   3. desktop/setup/*.cs            -> dist/desktop/MongolianSpellcheckDesktopSetup.exe (per-user register/unregister)
//   4. desktop/tests/Parity.cs       -> dist/desktop/tests/Parity-{x64,x86}.exe
//   5. dictionary, icon, licences    -> dist/desktop/{dict,icons,licenses}
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist", "desktop");
const SRC = join(ROOT, "desktop");
const HUNSPELL = join(SRC, "vendor", "hunspell-1.7.3");
const DICT = join(ROOT, "dictionaries", process.env.DICT ?? "mn_MN_2018");

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

// ---- toolchain
const vswhere = "C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe";
if (!existsSync(vswhere)) throw new Error("Visual Studio Build Tools not found (vswhere.exe missing)");
const vs = run(vswhere, ["-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"]).trim();
if (!vs) throw new Error("Visual Studio C++ build tools (VC.Tools.x86.x64) not installed");
const vcvarsall = join(vs, "VC", "Auxiliary", "Build", "vcvarsall.bat");
const csc = join(vs, "MSBuild", "Current", "Bin", "Roslyn", "csc.exe");
for (const f of [vcvarsall, csc]) if (!existsSync(f)) throw new Error(`missing ${f}`);

const newest = (dir, re) => Math.max(...readdirSync(dir).filter((n) => re.test(n)).map((n) => statSync(join(dir, n)).mtimeMs));
const files = (dir, re) => readdirSync(dir).filter((n) => re.test(n)).map((n) => join(dir, n));

// ---- 1. native Hunspell (x64 + x86), rebuilt only when sources changed
const hsrc = join(HUNSPELL, "src", "hunspell");
for (const [arch, vcarg] of [["x64", "x64"], ["x86", "x64_x86"]]) {
  const dll = join(OUT, arch, "libhunspell.dll");
  if (existsSync(dll) && statSync(dll).mtimeMs > newest(hsrc, /\.(cxx|hxx|h)$/)) { console.log(`libhunspell ${arch}: up to date`); continue; }
  const obj = join(tmpdir(), `mn-hunspell-obj-${arch}`);
  rmSync(obj, { recursive: true, force: true });
  mkdirSync(obj, { recursive: true });
  mkdirSync(dirname(dll), { recursive: true });
  const script = join(obj, "build.cmd");
  writeFileSync(script, [
    "@echo off",
    `call "${vcvarsall}" ${vcarg} >nul || exit /b 1`,
    `cl /nologo /MP /O2 /GL /EHsc /MT /LD /W1 /utf-8 /DNDEBUG /DBUILDING_LIBHUNSPELL /D_CRT_SECURE_NO_WARNINGS /I"${hsrc}" "${hsrc}\\*.cxx" /Fo"${obj}\\\\" /Fe"${dll}" /link /NOLOGO /LTCG || exit /b 1`,
  ].join("\r\n"));
  run("cmd.exe", ["/d", "/c", script]);
  for (const f of ["libhunspell.exp", "libhunspell.lib"]) rmSync(join(dirname(dll), f), { force: true });
  console.log(`libhunspell ${arch}: ${dll}`);
}

// ---- 2-4. C#
const cs = (out, sources, extra = []) => {
  mkdirSync(dirname(out), { recursive: true });
  run(csc, ["/nologo", "/noconfig", "/optimize+", "/langversion:7.3", "/nowarn:1701,1702",
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", "/r:Microsoft.CSharp.dll",
    `/out:${out}`, ...extra, ...sources]);
  console.log(`C#: ${out}`);
};
const core = ["Hunspell.cs", "Tokenizer.cs", "SpellSession.cs", "Harmony.cs", "Rules.cs"].map((f) => join(SRC, "src", f));
cs(join(OUT, "MongolianSpellcheck.Desktop.dll"), files(join(SRC, "src"), /\.cs$/), ["/target:library", "/platform:anycpu"]);
if (existsSync(join(SRC, "setup")))
  cs(join(OUT, "MongolianSpellcheckDesktopSetup.exe"), files(join(SRC, "setup"), /\.cs$/), ["/target:winexe", "/platform:anycpu", `/win32icon:${join(ROOT, "assets", "icons", "app.ico")}`]);
for (const arch of ["x64", "x86"])
  cs(join(OUT, "tests", `Parity-${arch}.exe`), [join(SRC, "tests", "Parity.cs"), ...core], ["/target:exe", `/platform:${arch}`]);

// ---- 5. data
mkdirSync(join(OUT, "dict"), { recursive: true });
for (const f of ["mn_MN.aff", "mn_MN.dic", "supplement.dic", "LICENSE", "README.md", "README_mn_MN.txt"])
  if (existsSync(join(DICT, f))) cpSync(join(DICT, f), join(OUT, "dict", f));
mkdirSync(join(OUT, "icons"), { recursive: true });
for (const f of ["icon16.png", "icon32.png", "icon64.png", "app.ico"]) cpSync(join(ROOT, "assets", "icons", f), join(OUT, "icons", f));
mkdirSync(join(OUT, "licenses"), { recursive: true });
cpSync(join(ROOT, "LICENSE"), join(OUT, "licenses", "LICENSE-mn-spellcheck.txt"));
cpSync(join(ROOT, "THIRD_PARTY_NOTICES.md"), join(OUT, "licenses", "THIRD_PARTY_NOTICES.md"));
for (const f of ["COPYING", "COPYING.LESSER", "COPYING.MPL", "license.hunspell", "license.myspell", "VENDOR.md"])
  cpSync(join(HUNSPELL, f), join(OUT, "licenses", `hunspell-${f}`));
console.log(`desktop -> ${OUT}  (dictionary: ${DICT})`);
