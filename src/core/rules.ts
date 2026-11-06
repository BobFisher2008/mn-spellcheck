/**
 * Context rules that a word-by-word dictionary cannot see. Owner-reviewed 2026-11-06
 * (references: toli.gov.mn, mongoltoli.mn); every rule has must-flag / must-not-flag examples in
 * test/rules/cases.tsv, which both this file and the desktop port (desktop/src/Rules.cs) must pass.
 *
 *  question-particle  уу/үү/юу/юү: юу/юү after a long vowel or diphthong, otherwise уу/үү, by vowel
 *                     harmony. Checked only right before "?" (so the pronoun "юу" and the verb
 *                     "уу" are not touched).                                             severity: error
 *  be-ve              бэ after в, м, н; вэ otherwise. Nothing flagged after л (references conflict).
 *                                                                                        severity: error
 *  repeated-word      a word written twice - repetition can be intentional (том том толь).  hint
 *  space-before-punct / space-after-punct   spacing around , . ; : ! ?               suggestion
 *  sentence-capital   a sentence starts with a capital letter (proper-name rules are not
 *                     covered: they depend on the type of name).                        suggestion
 */
import { harmonyOf } from "./harmony.ts";

export type Severity = "error" | "suggestion" | "hint";
export type RuleId = "question-particle" | "be-ve" | "repeated-word" | "space-before-punct" | "space-after-punct" | "sentence-capital";

export interface RuleFinding {
  rule: RuleId;
  severity: Severity;
  /** UTF-16 span in the checked text. */
  start: number;
  end: number;
  /** Text of the span exactly as in the source. */
  text: string;
  /** Replacement(s) for the whole span. */
  replacements: string[];
  /** Short explanation in Mongolian. */
  message: string;
}

const CYR = "а-яёөүА-ЯЁӨҮ";
const LOWER = "а-яёөү";
const UPPER = "А-ЯЁӨҮ";

const MESSAGES: Record<RuleId, string> = {
  "question-particle": "Асуух сул үгийг эгшиг зохицох ёсоор бичнэ: урт эгшиг, хоёр эгшгийн дараа юу/юү, бусад үед уу/үү.",
  "be-ve": "в, м, н үсгээр төгссөн үгийн дараа «бэ», бусад үед «вэ» гэж бичнэ.",
  "repeated-word": "Давхардсан үг байж магадгүй.",
  "space-before-punct": "Цэг, таслалын өмнө зай авахгүй.",
  "space-after-punct": "Цэг, таслалын дараа зай авна.",
  "sentence-capital": "Өгүүлбэрийн эхний үгийг том үсгээр бичнэ.",
};
export const SEVERITY: Record<RuleId, Severity> = {
  "question-particle": "error",
  "be-ve": "error",
  "repeated-word": "hint",
  "space-before-punct": "suggestion",
  "space-after-punct": "suggestion",
  "sentence-capital": "suggestion",
};

const LONG_END = /(аа|ээ|оо|өө|уу|үү|ии|ай|ой|уй|үй|эй|ий)$/;

/** The correct question particle after `word`, or null when the rules don't decide it. */
export function expectedQuestionParticle(word: string): string | null {
  const w = word.toLowerCase();
  if (/[яёею]$/.test(w)) return null; // iotated ending: not covered by the reviewed rule
  const h = harmonyOf(w);
  if (h !== "back" && h !== "front") return null;
  const long = LONG_END.test(w);
  return h === "back" ? (long ? "юу" : "уу") : long ? "юү" : "үү";
}

/**
 * "бэ" / "вэ" after `word`, or null when undecided: after л (references conflict), after ф (the
 * 2018 book itself writes «шкаф бэ?»), after ь/ъ or a non-letter.
 */
export function expectedBeVe(word: string): string | null {
  const last = word.toLowerCase().slice(-1);
  if ("вмн".includes(last)) return "бэ";
  if ("лфьъ".includes(last) || !/[а-яёөү]/.test(last)) return null;
  return "вэ";
}

/**
 * Words whose doubling is almost always a typing slip. Content words are deliberately absent:
 * Mongolian reduplicates them on purpose (байн байн, түргэн түргэн, том том) - 851 such pairs
 * in 148k words of the 2018 book's correct text. So are юм, зэрэг, бүр, гэдэг (юм юм руу,
 * зэрэг зэрэг унагах), which are therefore not listed either.
 */
const FUNCTION_WORDS = new Set([
  "ба", "болон", "бөгөөд", "буюу", "эсвэл", "харин", "гэвч", "гэхдээ", "мөн", "бас", "тул", "учир", "хэрэв",
  "нь", "бол", "гэж", "гэх", "гэсэн", "байна", "байсан", "байгаа", "байх", "болно",
  "энэ", "тэр", "эдгээр", "тэдгээр", "үүнд", "түүнд", "би", "чи", "та", "бид", "тэд", "манай", "таны", "миний", "түүний",
  "дээр", "доор", "дотор", "тухай", "хүртэл", "руу", "рүү", "луу", "лүү", "үед", "бүх", "аль",
  "уу", "үү", "юу", "юү", "бэ", "вэ", "ч", "л",
]);

const RE_PARTICLE = new RegExp(`(?<![${CYR}])([${CYR}]+)(\\s+)(уу|үү|юу|юү)(?=\\s*[?？])`, "gu");
const RE_BEVE = new RegExp(`(?<![${CYR}])([${CYR}]+)(\\s+)(бэ|вэ)(?![${CYR}])`, "gu");
const RE_WORD = new RegExp(`[${CYR}]+`, "gu");
const RE_SPACE_BEFORE = /(?<=\S)([ \t ]+)([,.;:!?])(?![.,])/gu;
const RE_SPACE_AFTER_COMMA = new RegExp(`(?<=[${CYR})»"'])([,;:])(?=[${CYR}])`, "gu");
const RE_SPACE_AFTER_STOP = new RegExp(`(?<=[${LOWER}]{2})([.!?])(?=[${UPPER}][${LOWER}])`, "gu");
const RE_AFTER_STOP = new RegExp(`([.!?])(\\s+)([«"„(]?)([${LOWER}][${CYR}]*)`, "gu");
const RE_LINE_START = new RegExp(`(^|[\\n\\r\\v])([ \\t]*)([«"„(]?)([${LOWER}][${CYR}]*)`, "gu");

function finding(rule: RuleId, start: number, text: string, replacements: string[]): RuleFinding {
  return { rule, severity: SEVERITY[rule], start, end: start + text.length, text, replacements, message: MESSAGES[rule] };
}

const capitalize = (w: string) => w[0]!.toUpperCase() + w.slice(1);

/** A sentence-start candidate that is really a letter or a stem being discussed (х, бэлгэ-). */
const isNotation = (text: string, start: number, word: string) => word.length < 2 || /^[-‐‑]/.test(text.slice(start + word.length));

/** The token (non-space run) that ends right before `index`. */
const tokenBefore = (text: string, index: number) => /(\S*)$/.exec(text.slice(Math.max(0, index - 40), index))?.[1] ?? "";

function isAbbreviationStop(text: string, punctIndex: number): boolean {
  if (text[punctIndex] !== ".") return false;
  if (text[punctIndex - 1] === "." || text[punctIndex + 1] === ".") return true; // ellipsis
  const before = tokenBefore(text, punctIndex);
  if (before === "" || /\d/.test(before)) return true; // "1." list numbers, dates
  if (before.includes(".") || before.length <= 2) return true; // г.м., т.х., single initials
  if (before.includes("-") && before.length <= 4) return true; // д-р
  return false;
}

export function checkRules(text: string): RuleFinding[] {
  const out: RuleFinding[] = [];

  for (const m of text.matchAll(RE_PARTICLE)) {
    const expected = expectedQuestionParticle(m[1]!);
    if (expected && expected !== m[3]) out.push(finding("question-particle", m.index! + m[1]!.length + m[2]!.length, m[3]!, [expected]));
  }

  for (const m of text.matchAll(RE_BEVE)) {
    const expected = expectedBeVe(m[1]!);
    if (expected && expected !== m[3]) out.push(finding("be-ve", m.index! + m[1]!.length + m[2]!.length, m[3]!, [expected]));
  }

  const words = [...text.matchAll(RE_WORD)];
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1]!, b = words[i]!;
    const gap = text.slice(a.index! + a[0].length, b.index);
    if (/^[ \t ]+$/.test(gap) && a[0].toLowerCase() === b[0].toLowerCase() && FUNCTION_WORDS.has(a[0].toLowerCase()))
      out.push(finding("repeated-word", a.index!, text.slice(a.index!, b.index! + b[0].length), [a[0]]));
  }

  for (const m of text.matchAll(RE_SPACE_BEFORE)) {
    if (text[m.index! - 1] === "~") continue; // dictionary placeholder notation
    out.push(finding("space-before-punct", m.index!, m[0], [m[2]!]));
  }
  for (const m of text.matchAll(RE_SPACE_AFTER_COMMA)) {
    const singleBefore = !/[а-яёөүА-ЯЁӨҮ]/.test(text[m.index! - 2] ?? "");
    const singleAfter = !/[а-яёөүА-ЯЁӨҮ]/.test(text[m.index! + 2] ?? "");
    if (singleBefore && singleAfter) continue; // a list of letters: ж,ч,ш
    out.push(finding("space-after-punct", m.index!, m[1]!, [m[1]! + " "]));
  }
  for (const m of text.matchAll(RE_SPACE_AFTER_STOP)) {
    if (!isAbbreviationStop(text, m.index!)) out.push(finding("space-after-punct", m.index!, m[1]!, [m[1]! + " "]));
  }

  for (const m of text.matchAll(RE_AFTER_STOP)) {
    if (isAbbreviationStop(text, m.index!)) continue;
    const start = m.index! + m[1]!.length + m[2]!.length + m[3]!.length;
    if (isNotation(text, start, m[4]!)) continue;
    out.push(finding("sentence-capital", start, m[4]!, [capitalize(m[4]!)]));
  }
  for (const m of text.matchAll(RE_LINE_START)) {
    // Only prose paragraphs: ends like a sentence and has at least 4 words. Lists, table cells,
    // headings and dictionary-style fragments often start in lower case on purpose.
    const lineStart = m.index! + m[1]!.length;
    const lineEnd = text.slice(lineStart).search(/[\n\r\v]|$/) + lineStart;
    const line = text.slice(lineStart, lineEnd).replace(/[\s\u0007]+$/, "");
    if (!/[.!?]$/.test(line) || line.split(/\s+/).length < 4) continue;
    const start = lineStart + m[2]!.length + m[3]!.length;
    if (isNotation(text, start, m[4]!)) continue;
    out.push(finding("sentence-capital", start, m[4]!, [capitalize(m[4]!)]));
  }

  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}
