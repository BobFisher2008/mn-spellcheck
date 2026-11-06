// Build the Windows installer: dist/installer/MongolianSpellcheckSetup.exe
//
//   npm run build:installer                 uses installer/installer.ini
//   node build/build-installer.mjs <ini> <out.exe>   (tests use a different ini/output)
//
// Uses only what ships with Windows: the .NET Framework 4.8 C# compiler (csc.exe).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { deflateRawSync, crc32 } from "node:zlib";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const iniPath = resolve(process.argv[2] ?? join(ROOT, "installer", "installer.ini"));
const outExe = resolve(process.argv[3] ?? join(ROOT, "dist", "installer", "MongolianSpellcheckSetup.exe"));
const work = join(dirname(outExe), "build");
mkdirSync(work, { recursive: true });

const CSC = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
if (!existsSync(CSC)) throw new Error(`C# compiler not found at ${CSC} (.NET Framework 4.8 ships with Windows 10/11)`);

// ---- config
const ini = readFileSync(iniPath, "utf8");
const cfg = Object.fromEntries(
  ini.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
writeFileSync(join(work, "installer.ini"), ini.replace(/^product_version=.*$/m, "") + `\nproduct_version=${version}\n`);

// ---- extension build (only when not parked); Office manifests are generated here from
// the templates so that they point at addin_base_url (dist/office is left untouched).
const includeBrowser = (cfg.include_browser_extension ?? "").toLowerCase() === "true";
if (includeBrowser) {
  const r = spawnSync(process.execPath, [join(ROOT, "build", "build.mjs"), "extension"], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("extension build failed");
}
const base = (cfg.addin_base_url || "https://localhost:3000").replace(/\/$/, "");
mkdirSync(join(work, "office"), { recursive: true });
for (const m of ["manifest-word.xml", "manifest-outlook.xml"]) {
  writeFileSync(join(work, "office", m), readFileSync(join(ROOT, "src", "office", "manifests", m), "utf8").replaceAll("{{BASE_URL}}", base));
}

// ---- payload.zip (extension without source maps + Office manifests)
const files = [];
const walk = (dir, prefix) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, `${prefix}${name}/`);
    else if (!name.endsWith(".map")) files.push({ name: `${prefix}${name}`, path: p });
  }
};
if (includeBrowser) walk(join(ROOT, "dist", "extension"), "extension/");
for (const m of ["manifest-word.xml", "manifest-outlook.xml"]) files.push({ name: `office/${m}`, path: join(work, "office", m) });
files.push({ name: "LICENSE.txt", path: join(ROOT, "LICENSE") }, { name: "THIRD_PARTY_NOTICES.md", path: join(ROOT, "THIRD_PARTY_NOTICES.md") });
writeFileSync(join(work, "payload.zip"), zip(files));

/** Minimal ZIP writer (deflate, UTF-8 names) — avoids any third-party tool. */
function zip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const data = readFileSync(e.path);
    const comp = deflateRawSync(data, { level: 9 });
    const name = Buffer.from(e.name, "utf8");
    const crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, name, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

// ---- compile
mkdirSync(dirname(outExe), { recursive: true });
const args = [
  "/nologo", "/target:winexe", "/codepage:65001", "/optimize+", "/platform:anycpu",
  `/out:${outExe}`,
  `/win32icon:${join(ROOT, "assets", "icons", "app.ico")}`,
  `/win32manifest:${join(ROOT, "installer", "app.manifest")}`,
  "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", "/r:System.IO.Compression.dll", "/r:System.IO.Compression.FileSystem.dll",
  `/resource:${join(work, "payload.zip")},MnSpell.payload.zip`,
  `/resource:${join(work, "installer.ini")},MnSpell.installer.ini`,
  join(ROOT, "installer", "MnSpellSetup.cs"),
];
const r = spawnSync(CSC, args, { encoding: "utf8" });
process.stdout.write(r.stdout ?? "");
if (r.status !== 0) throw new Error(`csc failed (${r.status})\n${r.stderr}`);
const exe = readFileSync(outExe);
console.log(`installer -> ${relative(ROOT, outExe)}  ${(exe.length / 2 ** 20).toFixed(1)} MB  sha256 ${createHash("sha256").update(exe).digest("hex")}`);
console.log(`mode: browser=${includeBrowser ? `chrome:${cfg.chrome_extension_id ? "store" : "pilot"},edge:${cfg.edge_extension_id ? "store" : "pilot"}` : "parked"} word=${cfg.word_marketplace_asset_id ? "marketplace" : cfg.addin_base_url ? "pilot" : "off"} outlook=${cfg.addin_base_url ? "guided" : "off"}`);
