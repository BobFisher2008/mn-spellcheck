// Port of src/core/tokenizer.ts. Keep the two in lock-step: tests/Parity compares this
// tokenizer + SpellSession with the TypeScript one on the same text and fails on any
// difference.
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace MongolianSpellcheck
{
    public enum TokenKind { Word, NumericSuffix }

    public sealed class Token
    {
        /// <summary>Text exactly as in the source (may include U+00AD).</summary>
        public string Text;
        /// <summary>Normalized form passed to the engine (soft hyphens removed).</summary>
        public string Word;
        /// <summary>UTF-16 offset of the first character.</summary>
        public int Start;
        /// <summary>UTF-16 offset one past the last character.</summary>
        public int End;
        public TokenKind Kind;
    }

    public static class Tokenizer
    {
        const string CYR = "а-яёөүА-ЯЁӨҮ";
        const string LAT = "a-zA-Z";
        const string SHY = "­";
        const string JOIN = "'’\\-‐‑"; // apostrophes and hyphens that join word parts

        static readonly string LETTERS = "[" + CYR + LAT + "](?:[" + CYR + LAT + SHY + "]*[" + CYR + LAT + "])?";
        static readonly string WORD = LETTERS + "(?:[" + JOIN + "]" + LETTERS + ")*";
        // JS "\d" is ASCII-only; .NET "\d" is any Unicode digit, so spell it out.
        static readonly string NUMERIC_SUFFIX = "[0-9]+(?:[.,][0-9]+)*%?[\\-‐‑][" + CYR + "]+";
        static readonly string LATIN_SUFFIX = "[A-Za-z][A-Za-z0-9.]*[\\-‐‑][" + CYR + "]+";
        const string SKIP = @"(?:https?://|www\.)\S+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|[@#][\p{L}\p{N}_]+";

        static readonly Regex TokenRe = new Regex(
            "(" + SKIP + "|" + LATIN_SUFFIX + ")|(" + NUMERIC_SUFFIX + ")|(" + WORD + ")",
            RegexOptions.CultureInvariant);
        static readonly Regex HasCyr = new Regex("[" + CYR + "]", RegexOptions.CultureInvariant);
        static readonly Regex HasLower = new Regex("[a-zа-яёөү]", RegexOptions.CultureInvariant);
        static readonly Regex WordChar = new Regex(@"[\p{L}\p{N}_]", RegexOptions.CultureInvariant);

        public static List<Token> Tokenize(string text, bool ignoreUppercase = true, int minLength = 1)
        {
            var tokens = new List<Token>();
            for (var m = TokenRe.Match(text); m.Success; m = m.NextMatch())
            {
                if (m.Groups[1].Success) continue; // URL / e-mail / mention / Latin+suffix
                var raw = m.Value;
                int start = m.Index, end = start + raw.Length;
                // Don't start a numeric token in the middle of a longer alphanumeric run ("abc2024-нд").
                if (start > 0 && m.Groups[2].Success && WordChar.IsMatch(text[start - 1].ToString())) continue;
                var word = raw.Replace(SHY, "");
                if (m.Groups[2].Success)
                {
                    tokens.Add(new Token { Text = raw, Word = word, Start = start, End = end, Kind = TokenKind.NumericSuffix });
                    continue;
                }
                if (!HasCyr.IsMatch(word)) continue; // pure Latin: not ours to check
                if (word.Length <= minLength) continue;
                if (ignoreUppercase && !HasLower.IsMatch(word)) continue;
                tokens.Add(new Token { Text = raw, Word = word, Start = start, End = end, Kind = TokenKind.Word });
            }
            return tokens;
        }
    }
}
