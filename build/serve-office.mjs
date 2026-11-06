// Static server for the Office add-in (dist/office).
//
//   node build/serve-office.mjs            HTTPS on :3000 using office-addin-dev-certs
//   node build/serve-office.mjs --http     plain HTTP (automated tests / local browser only)
//
// HTTPS certs are read from ~/.office-addin-dev-certs/localhost.{crt,key}
// (created by `npx office-addin-dev-certs install`, which installs a trusted
// developer CA - see docs/INSTALL.md). Large dictionary files are served
// gzip-compressed with long-lived caching.
import { createServer as createHttps } from "node:https";
import { createServer as createHttp } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { extname, join, normalize, resolve, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist", "office");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".map": "application/json", ".png": "image/png", ".xml": "application/xml; charset=utf-8",
  ".dic": "text/plain; charset=utf-8", ".aff": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};
const gzCache = new Map();

export async function startServer({ port = 3000, http = false, root = ROOT } = {}) {
  const handler = async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith("/")) rel += "index.html";
      const file = normalize(join(root, rel));
      if (!file.startsWith(root)) return void res.writeHead(403).end();
      const s = await stat(file).catch(() => null);
      if (!s?.isFile()) return void res.writeHead(404).end("not found");
      const ext = extname(file);
      const headers = {
        "Content-Type": TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": ext === ".dic" || ext === ".aff" ? "public, max-age=604800" : "no-cache",
        "X-Content-Type-Options": "nosniff",
      };
      let body = await readFile(file);
      if (/\bgzip\b/.test(req.headers["accept-encoding"] ?? "") && body.length > 1024 && ext !== ".png" && ext !== ".gz" && ext !== ".exe") {
        const key = `${file}:${s.mtimeMs}`;
        if (!gzCache.has(key)) gzCache.set(key, gzipSync(body, { level: 6 }));
        body = gzCache.get(key);
        headers["Content-Encoding"] = "gzip";
        headers["Vary"] = "Accept-Encoding";
      }
      res.writeHead(200, headers).end(body);
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  };
  let server;
  if (http) {
    server = createHttp(handler);
  } else {
    const dir = join(homedir(), ".office-addin-dev-certs");
    const crt = join(dir, "localhost.crt");
    const key = join(dir, "localhost.key");
    if (!existsSync(crt) || !existsSync(key)) {
      throw new Error(`No dev certificate in ${dir}. Run "npx office-addin-dev-certs install" (see docs/INSTALL.md) or use --http for local tests.`);
    }
    server = createHttps({ cert: await readFile(crt), key: await readFile(key) }, handler);
  }
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const actual = server.address().port;
  return { server, url: `${http ? "http" : "https"}://localhost:${actual}`, close: () => new Promise((r) => server.close(r)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const http = process.argv.includes("--http");
  const port = Number(process.env.PORT ?? 3000);
  const { url } = await startServer({ port, http });
  console.log(`Serving ${ROOT} at ${url}`);
  console.log(`Word manifest:    ${url}/manifests/manifest-word.xml`);
  console.log(`Outlook manifest: ${url}/manifests/manifest-outlook.xml`);
}
