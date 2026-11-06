// Port of src/core/harmony.ts (vowel-harmony suggestion candidates) and mergeSuggestions from
// src/core/session.ts. tests/parity.mjs compares the results with the TypeScript version.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace MongolianSpellcheck
{
    public static class Harmony
    {
        static readonly Regex Back = new Regex("[аоуяё]"), Front = new Regex("[эөүе]"), Word = new Regex("^[а-яёөү]+$");
        static readonly string[,] ClassMap = { { "а", "у" }, { "о", "у" }, { "э", "ү" }, { "ө", "ү" } };
        static readonly Dictionary<char, char> RoundPair = new Dictionary<char, char> { { 'о', 'ө' }, { 'ө', 'о' }, { 'у', 'ү' }, { 'ү', 'у' } };
        const string Deletable = "аоуэөүи";
        const string Vowels = "аоуэөүиыяёеюй";
        const int MaxTogglePositions = 8;

        /// <summary>"back" | "front" | "mixed" | "unknown" (see harmony.ts).</summary>
        public static string HarmonyOf(string word)
        {
            var w = word.ToLowerInvariant();
            bool back = Back.IsMatch(w), front = Front.IsMatch(w);
            if (back && !front) return "back";
            if (front && !back) return "front";
            if (back && front) return "mixed";
            if (w.Contains("ю")) return "unknown";
            return Regex.IsMatch(w, "[иый]") ? "front" : "unknown";
        }

        public static int Levenshtein(string a, string b)
        {
            var d = new int[b.Length + 1];
            for (int j = 0; j <= b.Length; j++) d[j] = j;
            for (int i = 1; i <= a.Length; i++)
            {
                int prev = d[0];
                d[0] = i;
                for (int j = 1; j <= b.Length; j++)
                {
                    int tmp = d[j];
                    d[j] = Math.Min(Math.Min(d[j] + 1, d[j - 1] + 1), prev + (a[i - 1] == b[j - 1] ? 0 : 1));
                    prev = tmp;
                }
            }
            return d[b.Length];
        }

        static double SubstitutionCost(char x, char y)
        {
            if (x == y) return 0;
            var p = x < y ? new string(new[] { x, y }) : new string(new[] { y, x });
            if (p == "оө" || p == "уү" || p == "аэ") return 0.25;
            if (p == "ао" || p == "эө") return 0.5;
            if (p == "аө" || p == "оэ") return 0.75;
            return 1;
        }

        public static double HarmonyDistance(string a, string b)
        {
            a = a.ToLowerInvariant();
            b = b.ToLowerInvariant();
            var d = new double[b.Length + 1];
            for (int j = 0; j <= b.Length; j++) d[j] = j;
            for (int i = 1; i <= a.Length; i++)
            {
                double prev = d[0];
                d[0] = i;
                for (int j = 1; j <= b.Length; j++)
                {
                    double tmp = d[j];
                    d[j] = Math.Min(Math.Min(d[j] + 1, d[j - 1] + 1), prev + SubstitutionCost(a[i - 1], b[j - 1]));
                    prev = tmp;
                }
            }
            return d[b.Length];
        }

        static string MatchCase(string original, string lower)
        {
            if (original == original.ToUpperInvariant() && original != original.ToLowerInvariant() && original.Length > 1) return lower.ToUpperInvariant();
            return original[0] != char.ToLowerInvariant(original[0]) ? char.ToUpperInvariant(lower[0]) + lower.Substring(1) : lower;
        }

        static void AddOrdered(List<string> list, HashSet<string> seen, string s) { if (seen.Add(s)) list.Add(s); }

        public static List<string> Candidates(string word, Func<string, bool> isWord)
        {
            var lower = word.ToLowerInvariant();
            if (!Word.IsMatch(lower) || lower.Length < 2) return new List<string>();
            var bases = new List<string>();
            var baseSeen = new HashSet<string>();
            AddOrdered(bases, baseSeen, lower);
            for (int k = 0; k < ClassMap.GetLength(0); k++)
            {
                char aoeo = ClassMap[k, 0][0], u = ClassMap[k, 1][0];
                AddOrdered(bases, baseSeen, new string(lower.Select(c => "аоэө".IndexOf(c) >= 0 ? aoeo : "уү".IndexOf(c) >= 0 ? u : c).ToArray()));
            }
            var toggles = Enumerable.Range(0, lower.Length).Where(i => RoundPair.ContainsKey(lower[i])).ToList();
            if (toggles.Count <= MaxTogglePositions)
                for (int m = 1; m < 1 << toggles.Count; m++)
                {
                    var c = lower.ToCharArray();
                    for (int b = 0; b < toggles.Count; b++) if ((m & (1 << b)) != 0) c[toggles[b]] = RoundPair[c[toggles[b]]];
                    AddOrdered(bases, baseSeen, new string(c));
                }
            var all = new List<string>(bases);
            var allSeen = new HashSet<string>(bases);
            foreach (var b in bases)
                for (int i = 1; i < b.Length - 1; i++)
                {
                    char c = b[i];
                    if (Deletable.IndexOf(c) < 0 || b[i - 1] == c || b[i + 1] == c) continue;
                    if (Vowels.IndexOf(b[i - 1]) >= 0 || Vowels.IndexOf(b[i + 1]) >= 0) continue;
                    AddOrdered(all, allSeen, b.Remove(i, 1));
                }
            all.Remove(lower);
            var output = all.Select(c => MatchCase(word, c)).Where(isWord).ToList();
            return output.Select((c, i) => new { c, h = HarmonyDistance(lower, c), d = Levenshtein(lower, c.ToLowerInvariant()), i })
                         .OrderBy(x => x.h).ThenBy(x => x.d).ThenBy(x => x.i).Select(x => x.c).ToList();
        }

        /// <summary>Same as mergeSuggestions in src/core/session.ts.</summary>
        public static List<string> Merge(string word, List<string> hunspell, List<string> harmony)
        {
            if (harmony.Count == 0) return hunspell;
            var top = hunspell.Count > 0 ? hunspell[0] : null;
            double dTop = top == null || top.Contains(" ") ? double.PositiveInfinity : HarmonyDistance(word, top);
            var merged = HarmonyDistance(word, harmony[0]) < dTop
                ? harmony.Concat(hunspell)
                : new[] { top }.Concat(harmony).Concat(hunspell.Skip(1));
            var seen = new HashSet<string>();
            return merged.Where(s => seen.Add(s)).ToList();
        }
    }
}
