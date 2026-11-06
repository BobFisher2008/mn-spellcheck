/// <reference lib="webworker" />
/**
 * Web Worker that owns the spell engine inside an Office task pane.
 * Dictionary files are fetched from the add-in's own origin; document and
 * e-mail text arrive only via postMessage from the task pane in the same
 * webview and are never sent anywhere else.
 */
import { dispatch, type Request, type RpcRequest, type RpcResponse } from "../core/protocol.ts";
import { SpellSession } from "../core/session.ts";
import { loadEngine } from "../engine/load.ts";

const base = new URL("../dict/", self.location.href);
const ready: Promise<SpellSession> = loadEngine({
  affUrl: new URL("mn_MN.aff", base).href,
  dicUrls: [new URL("mn_MN.dic", base).href, new URL("supplement.dic", base).href],
  gzip: true, // static hosting (GitHub Pages) does not compress .dic/.aff
}).then((engine) => new SpellSession(engine));

self.onmessage = async (ev: MessageEvent<RpcRequest>) => {
  const { id } = ev.data;
  let reply: RpcResponse;
  try {
    const session = await ready;
    reply = { id, ok: true, result: dispatch(session, ev.data as unknown as Request) };
  } catch (e) {
    reply = { id, ok: false, error: String(e) };
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply);
};
