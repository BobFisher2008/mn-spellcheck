import type { SpellEngine } from "./engine.ts";
import { harmonyCandidates, harmonyDistance } from "./harmony.ts";
import { tokenize, type Token, type TokenizeOptions } from "./tokenizer.ts";

/**
 * Combine Hunspell's suggestions with dictionary-validated vowel-harmony candidates
 * (see harmony.ts). The best harmony candidate goes first only when it is strictly closer to
 * what was typed under the harmony-weighted distance (о↔ө, у↔ү, а↔э slips are cheap); otherwise
 * it goes second. Split suggestions ("хүүхэд аар") never outrank a harmony candidate.
 * Measured with tools/eval/suggest_bench.ts.
 */
export function mergeSuggestions(word: string, hunspell: string[], harmony: string[]): string[] {
  if (harmony.length === 0) return hunspell;
  const top = hunspell[0];
  const dTop = top === undefined || top.includes(" ") ? Infinity : harmonyDistance(word, top);
  const merged = harmonyDistance(word, harmony[0]!) < dTop ? [...harmony, ...hunspell] : [top!, ...harmony, ...hunspell.slice(1)];
  return [...new Set(merged)];
}

export interface Issue {
  start: number;
  end: number;
  /** Text exactly as in the source. */
  text: string;
  /** Normalized word that was looked up. */
  word: string;
}

export interface SessionOptions extends TokenizeOptions {
  /** Max cached lookups (LRU). Default 50 000. */
  cacheSize?: number;
  /** Max suggestions returned. Default 6. */
  maxSuggestions?: number;
}

/**
 * Stateful spell-checking session shared by all hosts.
 *
 * Holds the personal dictionary and the "ignore all" list. Nothing in here
 * stores document text: only individual words the user explicitly added or
 * ignored, plus an in-memory lookup cache that dies with the session.
 */
export class SpellSession {
  private readonly engine: SpellEngine;
  private readonly opts: Required<SessionOptions>;
  private readonly cache = new Map<string, boolean>();
  private readonly ignored = new Set<string>();
  private readonly personal = new Set<string>();

  constructor(engine: SpellEngine, options: SessionOptions = {}) {
    this.engine = engine;
    this.opts = {
      ignoreUppercase: options.ignoreUppercase ?? true,
      minLength: options.minLength ?? 1,
      cacheSize: options.cacheSize ?? 50_000,
      maxSuggestions: options.maxSuggestions ?? 6,
    };
  }

  configure(options: Pick<SessionOptions, "ignoreUppercase">): void {
    if (options.ignoreUppercase !== undefined) this.opts.ignoreUppercase = options.ignoreUppercase;
  }

  /** Spell-check a block of plain text; returns misspelled spans in order. */
  check(text: string): Issue[] {
    const issues: Issue[] = [];
    for (const t of tokenize(text, this.opts)) {
      if (!this.isCorrect(t)) {
        issues.push({ start: t.start, end: t.end, text: t.text, word: t.word });
      }
    }
    return issues;
  }

  isCorrectWord(word: string): boolean {
    return this.isCorrect({ word, text: word, start: 0, end: word.length, kind: "word" });
  }

  suggest(word: string): string[] {
    const out: string[] = [];
    const merged = mergeSuggestions(word, this.engine.suggest(word), harmonyCandidates(word, (w) => this.engine.spell(w)));
    for (const s of merged) {
      if (!out.includes(s)) out.push(s);
      if (out.length >= this.opts.maxSuggestions) break;
    }
    return out;
  }

  /** "Ignore all" for the lifetime of this session (not persisted). */
  ignore(word: string): void {
    this.ignored.add(word);
  }

  /** Personal dictionary add. Persistence is the host's job (see setPersonalWords). */
  addWord(word: string): void {
    if (this.personal.has(word)) return;
    this.personal.add(word);
    this.engine.add(word);
    this.cache.delete(word);
  }

  removeWord(word: string): void {
    if (!this.personal.delete(word)) return;
    this.engine.remove(word);
    this.cache.delete(word);
  }

  /** Replace the personal dictionary wholesale (e.g. after loading from storage). */
  setPersonalWords(words: Iterable<string>): void {
    const next = new Set(words);
    for (const w of this.personal) if (!next.has(w)) this.removeWord(w);
    for (const w of next) this.addWord(w);
  }

  personalWords(): string[] {
    return [...this.personal].sort();
  }

  private isCorrect(t: Token): boolean {
    if (this.lookup(t.word)) return true;
    // dict-mn sets "BREAK 0", so Hunspell never splits "сайн-сайхан" at the
    // hyphen and rejects any hyphenated pair that is not listed verbatim.
    // Accept the token when every hyphen-separated part is itself correct.
    // Numeric-suffix tokens ("5-ийн") are excluded: their suffix must agree
    // with the numeral, which only the whole-token lookup can verify.
    if (t.kind === "word" && /[-‐‑]/.test(t.word)) {
      const parts = t.word.split(/[-‐‑]/);
      return parts.every((p) => p.length > 0 && this.lookup(p));
    }
    return false;
  }

  private lookup(w: string): boolean {
    if (this.ignored.has(w) || this.personal.has(w)) return true;
    const hit = this.cache.get(w);
    if (hit !== undefined) {
      // refresh LRU position
      this.cache.delete(w);
      this.cache.set(w, hit);
      return hit;
    }
    const ok = this.engine.spell(w);
    this.cache.set(w, ok);
    if (this.cache.size > this.opts.cacheSize) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    return ok;
  }
}
