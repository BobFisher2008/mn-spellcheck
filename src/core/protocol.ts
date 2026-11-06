/**
 * Message protocol between a host UI (content script, task pane) and the
 * process that owns the spell engine (Web Worker / offscreen document).
 *
 * Only the text that must be checked crosses this boundary, and only inside
 * the user's own browser/Office process. Nothing here performs network I/O.
 */
import type { Issue } from "./session.ts";

export type Request =
  | { method: "check"; params: { text: string } }
  | { method: "checkMany"; params: { texts: string[] } }
  | { method: "suggest"; params: { word: string } }
  | { method: "addWord"; params: { word: string } }
  | { method: "removeWord"; params: { word: string } }
  | { method: "setPersonalWords"; params: { words: string[] } }
  | { method: "ignore"; params: { word: string } }
  | { method: "configure"; params: { ignoreUppercase: boolean } }
  | { method: "status"; params: Record<string, never> };

export interface ResultMap {
  check: Issue[];
  checkMany: Issue[][];
  suggest: string[];
  addWord: true;
  removeWord: true;
  setPersonalWords: true;
  ignore: true;
  configure: true;
  status: EngineStatus;
}

export interface EngineStatus {
  ready: boolean;
  loadMs?: number;
  dictionary?: string;
  error?: string;
}

export type Method = Request["method"];
export type ParamsOf<M extends Method> = Extract<Request, { method: M }>["params"];

export interface RpcRequest<M extends Method = Method> {
  id: number;
  method: M;
  params: ParamsOf<M>;
}

export type RpcResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

import type { SpellSession } from "./session.ts";

/** Execute one request against a session. Shared by every engine host. */
export function dispatch(session: SpellSession, req: Request): unknown {
  switch (req.method) {
    case "check":
      return session.check(req.params.text);
    case "checkMany":
      return req.params.texts.map((t) => session.check(t));
    case "suggest":
      return session.suggest(req.params.word);
    case "addWord":
      session.addWord(req.params.word);
      return true;
    case "removeWord":
      session.removeWord(req.params.word);
      return true;
    case "setPersonalWords":
      session.setPersonalWords(req.params.words);
      return true;
    case "ignore":
      session.ignore(req.params.word);
      return true;
    case "configure":
      session.configure(req.params);
      return true;
    case "status":
      return { ready: true };
  }
}

/** Typed client over any postMessage-like transport. */
export class RpcClient {
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private readonly send: (msg: RpcRequest) => void;

  constructor(send: (msg: RpcRequest) => void) {
    this.send = send;
  }

  /** Feed every response received from the transport into this. */
  receive(msg: RpcResponse): void {
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error));
  }

  call<M extends Method>(method: M, params: ParamsOf<M>): Promise<ResultMap[M]> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.send({ id, method, params } as RpcRequest);
    });
  }
}
