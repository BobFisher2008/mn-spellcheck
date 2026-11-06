/**
 * Browser-side loader: fetches dictionary files that ship with the extension /
 * add-in (same origin, no third-party network).
 *
 * With `gzip: true` it first tries "<url>.gz" and decompresses it in the
 * browser (DecompressionStream). Static hosts such as GitHub Pages do not
 * compress unknown file types, so this turns an 18 MB download into ~1.8 MB.
 * Falls back to the plain file if the .gz is missing or the API is unavailable.
 */
import type { SpellEngine } from "../core/engine.ts";
import { createHunspellEngine } from "./hunspell.ts";

export interface EngineUrls {
  affUrl: string;
  /** First is required; later ones are optional supplements (404 is tolerated). */
  dicUrls: string[];
  /** Try "<url>.gz" first (see module comment). */
  gzip?: boolean;
}

async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  // Some servers already decoded it (Content-Encoding: gzip): no gzip magic -> use as is.
  if (data[0] !== 0x1f || data[1] !== 0x8b) return data;
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function bytes(url: string, optional: boolean, gzip: boolean): Promise<Uint8Array | null> {
  if (gzip && typeof DecompressionStream !== "undefined") {
    try {
      const res = await fetch(`${url}.gz`);
      if (res.ok) return await gunzip(new Uint8Array(await res.arrayBuffer()));
    } catch {
      /* fall back to the uncompressed file */
    }
  }
  const res = await fetch(url);
  if (!res.ok) {
    if (optional) return null;
    throw new Error(`failed to load ${url}: HTTP ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function loadEngine(urls: EngineUrls): Promise<SpellEngine> {
  const gz = urls.gzip ?? false;
  const [aff, ...dics] = await Promise.all([
    bytes(urls.affUrl, false, gz),
    ...urls.dicUrls.map((u, i) => bytes(u, i > 0, gz && i === 0)),
  ]);
  return createHunspellEngine({
    aff: aff!,
    dics: dics.filter((d): d is Uint8Array => d !== null),
  });
}
