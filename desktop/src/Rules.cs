// Port of src/core/rules.ts - context rules a word-by-word dictionary cannot see. Keep the two in
// lock-step: desktop/tests/parity.mjs compares both on test/rules/cases.tsv and real text.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace MongolianSpellcheck
{
    public sealed class RuleFinding
    {
        public string Rule;       // question-particle | be-ve | repeated-word | space-before-punct | space-after-punct | sentence-capital
        public string Severity;   // error | suggestion | hint
        public int Start, End;
        public string Text;
        public List<string> Replacements;
        public string Message;
    }

    public static class Rules
    {
        const string CYR = "а-яёөүА-ЯЁӨҮ";
        const string LOWER = "а-яёөү";
        const string UPPER = "А-ЯЁӨҮ";
        const RegexOptions O = RegexOptions.CultureInvariant;

        public static readonly Dictionary<string, string> Messages = new Dictionary<string, string>
        {
            { "question-particle", "Асуух сул үгийг эгшиг зохицох ёсоор бичнэ: урт эгшиг, хоёр эгшгийн дараа юу/юү, бусад үед уу/үү." },
            { "be-ve", "в, м, н үсгээр төгссөн үгийн дараа «бэ», бусад үед «вэ» гэж бичнэ." },
            { "repeated-word", "Давхардсан үг байж магадгүй." },
            { "space-before-punct", "Цэг, таслалын өмнө зай авахгүй." },
            { "space-after-punct", "Цэг, таслалын дараа зай авна." },
            { "sentence-capital", "Өгүүлбэрийн эхний үгийг том үсгээр бичнэ." },
        };
        public static readonly Dictionary<string, string> Severity = new Dictionary<string, string>
        {
            { "question-particle", "error" }, { "be-ve", "error" }, { "repeated-word", "hint" },
            { "space-before-punct", "suggestion" }, { "space-after-punct", "suggestion" }, { "sentence-capital", "suggestion" },
        };

        static readonly HashSet<string> FunctionWords = new HashSet<string>
        {
            "ба", "болон", "бөгөөд", "буюу", "эсвэл", "харин", "гэвч", "гэхдээ", "мөн", "бас", "тул", "учир", "хэрэв",
            "нь", "бол", "гэж", "гэх", "гэсэн", "байна", "байсан", "байгаа", "байх", "болно",
            "энэ", "тэр", "эдгээр", "тэдгээр", "үүнд", "түүнд", "би", "чи", "та", "бид", "тэд", "манай", "таны", "миний", "түүний",
            "дээр", "доор", "дотор", "тухай", "хүртэл", "руу", "рүү", "луу", "лүү", "үед", "бүх", "аль",
            "уу", "үү", "юу", "юү", "бэ", "вэ", "ч", "л",
        };

        static readonly Regex LongEnd = new Regex("(аа|ээ|оо|өө|уу|үү|ии|ай|ой|уй|үй|эй|ий)$", O);
        static readonly Regex Iotated = new Regex("[яёею]$", O);
        static readonly Regex AnyLowerCyr = new Regex("[а-яёөү]", O);
        static readonly Regex AnyCyr = new Regex("[" + CYR + "]", O);

        static readonly Regex ReParticle = new Regex("(?<![" + CYR + "])([" + CYR + "]+)(\\s+)(уу|үү|юу|юү)(?=\\s*[?？])", O);
        static readonly Regex ReBeVe = new Regex("(?<![" + CYR + "])([" + CYR + "]+)(\\s+)(бэ|вэ)(?![" + CYR + "])", O);
        static readonly Regex ReWord = new Regex("[" + CYR + "]+", O);
        static readonly Regex ReGap = new Regex("^[ \\t\\u00A0]+$", O);
        static readonly Regex ReSpaceBefore = new Regex("(?<=\\S)([ \\t\\u00A0]+)([,.;:!?])(?![.,])", O);
        static readonly Regex ReSpaceAfterComma = new Regex("(?<=[" + CYR + ")»\"'])([,;:])(?=[" + CYR + "])", O);
        static readonly Regex ReSpaceAfterStop = new Regex("(?<=[" + LOWER + "]{2})([.!?])(?=[" + UPPER + "][" + LOWER + "])", O);
        static readonly Regex ReAfterStop = new Regex("([.!?])(\\s+)([«\"„(]?)([" + LOWER + "][" + CYR + "]*)", O);
        static readonly Regex ReLineStart = new Regex("(^|[\\n\\r\\v])([ \\t]*)([«\"„(]?)([" + LOWER + "][" + CYR + "]*)", O);
        static readonly Regex ReTokenBefore = new Regex("(\\S*)$", O);
        static readonly Regex ReLineEnd = new Regex("[\\n\\r\\v]|$", O);
        static readonly Regex ReTrailing = new Regex("[\\s\\u0007]+$", O);
        static readonly Regex ReSentenceEnd = new Regex("[.!?]$", O);
        static readonly Regex ReSpaces = new Regex("\\s+", O);
        static readonly Regex ReHyphenNext = new Regex("^[-‐‑]", O);

        public static string ExpectedQuestionParticle(string word)
        {
            var w = word.ToLowerInvariant();
            if (Iotated.IsMatch(w)) return null;
            var h = Harmony.HarmonyOf(w);
            if (h != "back" && h != "front") return null;
            bool longEnd = LongEnd.IsMatch(w);
            return h == "back" ? (longEnd ? "юу" : "уу") : (longEnd ? "юү" : "үү");
        }

        public static string ExpectedBeVe(string word)
        {
            var last = word.ToLowerInvariant().Substring(word.Length - 1);
            if ("вмн".Contains(last)) return "бэ";
            if ("лфьъ".Contains(last) || !AnyLowerCyr.IsMatch(last)) return null;
            return "вэ";
        }

        static RuleFinding Finding(string rule, int start, string text, params string[] replacements)
        {
            return new RuleFinding { Rule = rule, Severity = Severity[rule], Start = start, End = start + text.Length, Text = text, Replacements = replacements.ToList(), Message = Messages[rule] };
        }

        static string Capitalize(string w) { return char.ToUpperInvariant(w[0]) + w.Substring(1); }
        static string At(string s, int i) { return i >= 0 && i < s.Length ? s[i].ToString() : ""; }

        static string TokenBefore(string text, int index)
        {
            int from = Math.Max(0, index - 40);
            return ReTokenBefore.Match(text.Substring(from, index - from)).Groups[1].Value;
        }

        static bool IsAbbreviationStop(string text, int punct)
        {
            if (At(text, punct) != ".") return false;
            if (At(text, punct - 1) == "." || At(text, punct + 1) == ".") return true;
            var before = TokenBefore(text, punct);
            if (before == "" || Regex.IsMatch(before, "[0-9]")) return true;
            if (before.Contains(".") || before.Length <= 2) return true;
            if (before.Contains("-") && before.Length <= 4) return true;
            return false;
        }

        static bool IsNotation(string text, int start, string word)
        {
            return word.Length < 2 || ReHyphenNext.IsMatch(text.Substring(Math.Min(text.Length, start + word.Length)));
        }

        public static List<RuleFinding> Check(string text)
        {
            var output = new List<RuleFinding>();

            foreach (Match m in ReParticle.Matches(text))
            {
                var expected = ExpectedQuestionParticle(m.Groups[1].Value);
                if (expected != null && expected != m.Groups[3].Value)
                    output.Add(Finding("question-particle", m.Index + m.Groups[1].Length + m.Groups[2].Length, m.Groups[3].Value, expected));
            }

            foreach (Match m in ReBeVe.Matches(text))
            {
                var expected = ExpectedBeVe(m.Groups[1].Value);
                if (expected != null && expected != m.Groups[3].Value)
                    output.Add(Finding("be-ve", m.Index + m.Groups[1].Length + m.Groups[2].Length, m.Groups[3].Value, expected));
            }

            var words = ReWord.Matches(text).Cast<Match>().ToList();
            for (int i = 1; i < words.Count; i++)
            {
                Match a = words[i - 1], b = words[i];
                var gap = text.Substring(a.Index + a.Length, b.Index - (a.Index + a.Length));
                var al = a.Value.ToLowerInvariant();
                if (ReGap.IsMatch(gap) && al == b.Value.ToLowerInvariant() && FunctionWords.Contains(al))
                    output.Add(Finding("repeated-word", a.Index, text.Substring(a.Index, b.Index + b.Length - a.Index), a.Value));
            }

            foreach (Match m in ReSpaceBefore.Matches(text))
            {
                if (At(text, m.Index - 1) == "~") continue; // dictionary placeholder notation
                output.Add(Finding("space-before-punct", m.Index, m.Value, m.Groups[2].Value));
            }
            foreach (Match m in ReSpaceAfterComma.Matches(text))
            {
                bool singleBefore = !AnyCyr.IsMatch(At(text, m.Index - 2));
                bool singleAfter = !AnyCyr.IsMatch(At(text, m.Index + 2));
                if (singleBefore && singleAfter) continue; // a list of letters: ж,ч,ш
                output.Add(Finding("space-after-punct", m.Index, m.Groups[1].Value, m.Groups[1].Value + " "));
            }
            foreach (Match m in ReSpaceAfterStop.Matches(text))
                if (!IsAbbreviationStop(text, m.Index)) output.Add(Finding("space-after-punct", m.Index, m.Groups[1].Value, m.Groups[1].Value + " "));

            foreach (Match m in ReAfterStop.Matches(text))
            {
                if (IsAbbreviationStop(text, m.Index)) continue;
                int start = m.Index + m.Groups[1].Length + m.Groups[2].Length + m.Groups[3].Length;
                var w = m.Groups[4].Value;
                if (IsNotation(text, start, w)) continue;
                output.Add(Finding("sentence-capital", start, w, Capitalize(w)));
            }
            foreach (Match m in ReLineStart.Matches(text))
            {
                int lineStart = m.Index + m.Groups[1].Length;
                int lineEnd = ReLineEnd.Match(text.Substring(lineStart)).Index + lineStart;
                var line = ReTrailing.Replace(text.Substring(lineStart, lineEnd - lineStart), "");
                if (!ReSentenceEnd.IsMatch(line) || ReSpaces.Split(line).Length < 4) continue;
                int start = lineStart + m.Groups[2].Length + m.Groups[3].Length;
                var w = m.Groups[4].Value;
                if (IsNotation(text, start, w)) continue;
                output.Add(Finding("sentence-capital", start, w, Capitalize(w)));
            }

            return output.OrderBy(f => f.Start).ThenBy(f => f.End).ToList();
        }
    }
}
