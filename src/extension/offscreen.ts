/**
 * Offscreen document: hosts the spell engine for the whole browser profile.
 * Loads the WebAssembly engine and dict-mn from the extension package itself
 * (chrome-extension:// URLs); no network access is involved.
 */
import { dispatch, type Request } from "../core/protocol.ts";
import { SpellSession } from "../core/session.ts";
import { loadEngine } from "../engine/load.ts";
import type { Reply } from "./messages.ts";

const t0 = performance.now();
const ready: Promise<SpellSession> = loadEngine({
  affUrl: chrome.runtime.getURL("dict/mn_MN.aff"),
  dicUrls: [chrome.runtime.getURL("dict/mn_MN.dic"), chrome.runtime.getURL("dict/supplement.dic")],
}).then((engine) => {
  console.info(`[mn-spell] engine ready in ${Math.round(performance.now() - t0)} ms`);
  return new SpellSession(engine);
});

chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
  const m = msg as { target?: string } & Request;
  if (m?.target !== "engine") return false;
  ready.then(
    (session) => {
      try {
        sendResponse({ ok: true, result: dispatch(session, m) } satisfies Reply);
      } catch (e) {
        sendResponse({ ok: false, error: String(e) } satisfies Reply);
      }
    },
    (e: unknown) => sendResponse({ ok: false, error: `engine failed to load: ${String(e)}` } satisfies Reply),
  );
  return true;
});
