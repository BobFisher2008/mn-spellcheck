/**
 * SpellEngine backed by real Hunspell (C++) compiled to WebAssembly.
 *
 * Uses @farscrl/hunspell-wasm (MIT wrapper; Hunspell 1.7.3, MPL/LGPL/GPL
 * tri-licensed; WASM embedded in the JS glue, no network fetch, no eval).
 * Hunspell >= 1.7.3 matters for dict-mn: it fixes CHECKCOMPOUNDCASE treating
 * digits as upper case in UTF-8 dictionaries (hunspell#715), which affects
 * dict-mn's numeral+suffix compounds.
 */
import { HUNSPELL_VERSION, loadModule } from "@farscrl/hunspell-wasm";
import type { SpellEngine } from "../core/engine.ts";

export { HUNSPELL_VERSION };

export interface DictionaryFiles {
  aff: Uint8Array;
  /** Main .dic first, then optional supplements merged with Hunspell::add_dic. */
  dics: Uint8Array[];
}

/** SpellEngine plus Hunspell's stemmer (used by the dictionary build tools). */
export interface HunspellEngine extends SpellEngine {
  stem(word: string): string[];
}

export async function createHunspellEngine(files: DictionaryFiles): Promise<HunspellEngine> {
  const [mainDic, ...extra] = files.dics;
  if (!mainDic) throw new Error("at least one .dic is required");
  const factory = await loadModule();
  const affPath = factory.mountBuffer(files.aff, "dict.aff");
  const dicPath = factory.mountBuffer(mainDic, "dict.dic");
  const h = factory.create(affPath, dicPath);
  factory.unmount(dicPath);
  // Hunspell::add_dic re-reads the .aff (for the FLAG type), so the .aff must
  // stay mounted until every supplement has been merged.
  try {
    for (const [i, dic] of extra.entries()) {
      const p = factory.mountBuffer(dic, `extra${i}.dic`);
      const ok = h.addDictionary(p);
      factory.unmount(p);
      if (!ok) throw new Error(`failed to merge supplementary dictionary #${i + 1}`);
    }
  } finally {
    // Everything is parsed into Hunspell's own memory; drop the virtual-FS copy.
    factory.unmount(affPath);
  }
  // Sanity check: a dictionary that failed to parse accepts nothing.
  if (!h.spell("монгол")) throw new Error("dictionary did not load (sanity word rejected)");
  return {
    spell: (w) => h.spell(w),
    suggest: (w) => h.suggest(w),
    stem: (w) => h.stem(w),
    add: (w) => h.addWord(w),
    remove: (w) => h.removeWord(w),
    dispose: () => h.dispose(),
  };
}
