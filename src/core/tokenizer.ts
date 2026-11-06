/**
 * Mongolian (Cyrillic) tokenizer.
 *
 * Finds the spans of text that should be spell-checked and reports them as
 * UTF-16 offsets into the original string, so hosts (DOM ranges, Word ranges,
 * textarea selection) can map results back without re-searching the text.
 *
 * Rules (derived from dict-mn's .aff and the reference check_mn.py):
 *  - A word is a run of letters, optionally joined by internal hyphens or
 *    apostrophes ("сайн-сайхан"). Soft hyphens (U+00AD) inside a word are kept
 *    in the span but stripped before lookup (the .aff declares IGNORE U+00AD).
 *  - Only tokens containing at least one Cyrillic letter are checked. Pure Latin
 *    tokens (English words, code) are skipped. Mixed Cyrillic/Latin tokens are
 *    checked on purpose: Latin look-alikes typed inside Mongolian words ("мoнгол"
 *    with a Latin "o") are a common real error, and dict-mn's REP table
 *    suggests the Cyrillic replacements.
 *  - A suffix attached with a hyphen to a number ("2024-нд") is returned as one
 *    token including the number, because dict-mn validates numeral+suffix
 *    agreement. A suffix on a Latin word or initialism ("Outlook-д", "USB-ийн")
 *    is skipped: the dictionary cannot know how a foreign word is pronounced.
 *  - URLs, e-mail addresses, @mentions and #hashtags are skipped.
 */

export interface Token {
  /** Text exactly as it appears in the source (may include U+00AD). */
  text: string;
  /** Normalized form passed to the engine (soft hyphens removed). */
  word: string;
  /** UTF-16 offset of the first character. */
  start: number;
  /** UTF-16 offset one past the last character. */
  end: number;
  kind: "word" | "numeric-suffix";
}

export interface TokenizeOptions {
  /** Skip tokens written entirely in capitals (abbreviations). Default true. */
  ignoreUppercase?: boolean;
  /** Skip tokens of this length or shorter. Default 1 (single letters). */
  minLength?: number;
}

const CYR = "а-яёөүА-ЯЁӨҮ";
const LAT = "a-zA-Z";
const SHY = "­";
const JOIN = "'’\\-‐‑"; // apostrophes and hyphens that join word parts

// letters (Cyrillic or Latin) with soft hyphens allowed inside
const LETTERS = `[${CYR}${LAT}](?:[${CYR}${LAT}${SHY}]*[${CYR}${LAT}])?`;
const WORD = `${LETTERS}(?:[${JOIN}]${LETTERS})*`;
// number (with optional decimal part / percent) + hyphen + Cyrillic suffix: checked,
// because dict-mn encodes which suffix agrees with each numeral ("5-ын" ✓, "5-ийн" ✗)
const NUMERIC_SUFFIX = `\\d+(?:[.,]\\d+)*%?[\\-‐‑][${CYR}]+`;
// Latin word / initialism + hyphen + Cyrillic suffix ("Outlook-д", "USB-ийн"): skipped —
// the dictionary has no data on how foreign words are pronounced, so it cannot judge the suffix
const LATIN_SUFFIX = `[A-Za-z][A-Za-z0-9.]*[\\-‐‑][${CYR}]+`;

const SKIP = String.raw`(?:https?:\/\/|www\.)\S+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|[@#][\p{L}\p{N}_]+`;

const TOKEN_RE = new RegExp(`(${SKIP}|${LATIN_SUFFIX})|(${NUMERIC_SUFFIX})|(${WORD})`, "gu");
const HAS_CYR = new RegExp(`[${CYR}]`, "u");
const HAS_LOWER = /[a-zа-яёөү]/u;

export function tokenize(text: string, options: TokenizeOptions = {}): Token[] {
  const ignoreUppercase = options.ignoreUppercase ?? true;
  const minLength = options.minLength ?? 1;
  const tokens: Token[] = [];
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    if (m[1] !== undefined) continue; // URL / e-mail / mention
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    // Don't start a token in the middle of a longer alphanumeric run ("abc2024-нд").
    if (start > 0 && /[\p{L}\p{N}_]/u.test(text[start - 1]!)) {
      if (m[2] !== undefined) continue;
    }
    const word = raw.split(SHY).join("");
    if (m[2] !== undefined) {
      tokens.push({ text: raw, word, start, end, kind: "numeric-suffix" });
      continue;
    }
    if (!HAS_CYR.test(word)) continue; // pure Latin: not ours to check
    if (word.length <= minLength) continue;
    if (ignoreUppercase && !HAS_LOWER.test(word)) continue;
    tokens.push({ text: raw, word, start, end, kind: "word" });
  }
  return tokens;
}
