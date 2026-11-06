// Parity test, desktop side: Parity.exe <dictDir> <input.txt> <output.tsv> [maxSuggestWords]
// For every input line prints the misspelled spans ("I", line, start, end, word); then, for the
// first N distinct misspelled words, the suggestions ("S", word, s1|s2|...).
// desktop/tests/parity.mjs produces the same file with the TypeScript engine and diffs them.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace MongolianSpellcheck.Tests
{
    static class Parity
    {
        /// <summary>Texts (3rd column) of test/rules/cases.tsv.</summary>
        static string[] CaseTexts(string[] lines)
        {
            var texts = new List<string>();
            foreach (var l in lines) { if (l.Trim().Length == 0 || l.StartsWith("#")) continue; var c = l.Split('	'); if (c.Length > 2) texts.Add(c[2]); }
            return texts.ToArray();
        }

        static int Main(string[] args)
        {
            if (args.Length < 3) { Console.Error.WriteLine("usage: Parity <dictDir> <input> <output> [maxSuggestWords]"); return 2; }
            var dict = args[0];
            int maxSuggest = args.Length > 3 ? int.Parse(args[3]) : 300;
            var exeDir = AppDomain.CurrentDomain.BaseDirectory;
            Hunspell.LoadNative(Path.Combine(exeDir, ".."));
            var sw = Stopwatch.StartNew();
            using (var h = new Hunspell(Path.Combine(dict, "mn_MN.aff"), Path.Combine(dict, "mn_MN.dic"), new[] { Path.Combine(dict, "supplement.dic") }))
            {
                var loadMs = sw.ElapsedMilliseconds;
                var session = new SpellSession(h);
                var lines = File.ReadAllLines(args[1], Encoding.UTF8);
                if (args[1].EndsWith(".tsv")) lines = CaseTexts(lines);
                var outp = new StringBuilder();
                var words = new List<string>();
                var seen = new HashSet<string>();
                sw.Restart();
                for (int i = 0; i < lines.Length; i++)
                {
                    foreach (var issue in session.Check(lines[i]))
                    {
                        outp.Append("I\t").Append(i).Append('\t').Append(issue.Start).Append('\t').Append(issue.End).Append('\t').Append(issue.Word).Append('\n');
                        if (seen.Add(issue.Word)) words.Add(issue.Word);
                    }
                    foreach (var r in Rules.Check(lines[i]))
                        outp.Append("R\t").Append(i).Append('\t').Append(r.Start).Append('\t').Append(r.End).Append('\t').Append(r.Rule).Append('\t').Append(r.Replacements[0]).Append('\n');
                }
                var checkMs = sw.ElapsedMilliseconds;
                sw.Restart();
                for (int i = 0; i < words.Count && i < maxSuggest; i++)
                    outp.Append("S\t").Append(words[i]).Append('\t').Append(string.Join("|", session.Suggest(words[i]))).Append('\n');
                var suggestMs = sw.ElapsedMilliseconds;
                File.WriteAllText(args[2], outp.ToString(), new UTF8Encoding(false));
                Console.WriteLine("{0}-bit: load {1} ms, check {2} lines {3} ms, suggest {4} words {5} ms",
                    Environment.Is64BitProcess ? 64 : 32, loadMs, lines.Length, checkMs, Math.Min(words.Count, maxSuggest), suggestMs);
            }
            return 0;
        }
    }
}
