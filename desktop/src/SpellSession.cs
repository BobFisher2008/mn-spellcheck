// Port of src/core/session.ts: tokenizer + engine + "ignore all" + personal dictionary.
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace MongolianSpellcheck
{
    public sealed class Issue
    {
        public int Start, End;
        /// <summary>Text exactly as in the source.</summary>
        public string Text;
        /// <summary>Normalized word that was looked up.</summary>
        public string Word;
    }

    public sealed class SpellSession
    {
        readonly Hunspell engine;
        readonly Dictionary<string, bool> cache = new Dictionary<string, bool>();
        readonly HashSet<string> ignored = new HashSet<string>();
        readonly HashSet<string> personal = new HashSet<string>();
        const int CacheSize = 50000;
        static readonly Regex Hyphen = new Regex("[-‐‑]");

        public bool IgnoreUppercase = true;
        public int MinLength = 1;
        public int MaxSuggestions = 6;

        public SpellSession(Hunspell engine) { this.engine = engine; }

        /// <summary>Spell-check a block of plain text; returns misspelled spans in order.</summary>
        public List<Issue> Check(string text)
        {
            var issues = new List<Issue>();
            foreach (var t in Tokenizer.Tokenize(text, IgnoreUppercase, MinLength))
                if (!IsCorrect(t)) issues.Add(new Issue { Start = t.Start, End = t.End, Text = t.Text, Word = t.Word });
            return issues;
        }

        public List<string> Suggest(string word)
        {
            var output = new List<string>();
            var merged = Harmony.Merge(word, engine.Suggest(word), Harmony.Candidates(word, engine.Spell));
            foreach (var s in merged)
            {
                if (!output.Contains(s)) output.Add(s);
                if (output.Count >= MaxSuggestions) break;
            }
            return output;
        }

        /// <summary>"Ignore all" for the lifetime of this session (not persisted).</summary>
        public void Ignore(string word) { ignored.Add(word); }

        public void AddWord(string word)
        {
            if (!personal.Add(word)) return;
            engine.Add(word);
            cache.Remove(word);
        }

        public IEnumerable<string> PersonalWords => personal.OrderBy(w => w, System.StringComparer.Ordinal);

        bool IsCorrect(Token t)
        {
            if (Lookup(t.Word)) return true;
            // dict-mn sets "BREAK 0": accept a hyphenated word when every part is correct.
            // Numeric-suffix tokens are excluded (the suffix must agree with the numeral).
            if (t.Kind == TokenKind.Word && Hyphen.IsMatch(t.Word))
            {
                var parts = Hyphen.Split(t.Word);
                return parts.All(p => p.Length > 0 && Lookup(p));
            }
            return false;
        }

        bool Lookup(string w)
        {
            if (ignored.Contains(w) || personal.Contains(w)) return true;
            bool hit;
            if (cache.TryGetValue(w, out hit)) return hit;
            var ok = engine.Spell(w);
            if (cache.Count >= CacheSize) cache.Clear(); // simple bound; results don't depend on it
            cache[w] = ok;
            return ok;
        }
    }
}
