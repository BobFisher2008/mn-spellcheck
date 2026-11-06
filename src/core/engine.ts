/**
 * Engine contract shared by every host integration.
 *
 * The concrete implementation is Hunspell compiled to WebAssembly
 * (src/engine/hunspell.ts). Hosts never talk to Hunspell directly; they use
 * SpellSession (session.ts), usually through the worker RPC (protocol.ts).
 */
export interface SpellEngine {
  /** true if the word is correctly spelled according to the loaded dictionaries. */
  spell(word: string): boolean;
  /** Ranked correction candidates (may be empty). */
  suggest(word: string): string[];
  /** Add a word to the in-memory dictionary for this run (personal dictionary). */
  add(word: string): void;
  /** Remove a previously added word. */
  remove(word: string): void;
  dispose(): void;
}
