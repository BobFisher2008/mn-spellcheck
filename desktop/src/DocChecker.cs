// Word object-model side of checking: used for Word documents and for Outlook's message editor
// (Inspector.WordEditor is a Word document too). Late-bound (dynamic) so no interop assemblies
// are needed and it works with any Office 2013+ version.
//
// Correction rules (same as the web add-in):
//  - only the characters of the misspelled word are replaced; Word keeps the run's formatting;
//  - the change is one undo step;
//  - a caret inside / at the end of the word ends up after the corrected word; a caret elsewhere
//    is left where it is (Word adjusts it for the length change).
using System;
using System.Collections.Generic;
using System.Linq;

namespace MongolianSpellcheck
{
    public interface ITarget
    {
        /// <summary>The Word document that holds the text (Word document or Outlook message body).</summary>
        dynamic Document { get; }
        dynamic Selection { get; }
        /// <summary>Character position where checking stops (Outlook: start of the quoted original).</summary>
        int ScopeEnd(dynamic doc);
        /// <summary>Message subject for Outlook items; null when there is none.</summary>
        string Subject { get; set; }
        bool IsAlive { get; }
    }

    public sealed class Finding
    {
        public string Source = "body";       // "body" | "subject"
        public int ParaStart, ParaEnd;       // document positions of the paragraph (body)
        public string ParaRaw;               // paragraph (or subject) text exactly as read
        public string ParaText;              // normalized text that was checked
        public Issue Issue;
        public int Occurrence;               // index among boundary-valid occurrences of Issue.Text
        public string Context;
        public List<string> Suggestions;     // spelling: filled lazily; rules: the rule's replacements
        public string Rule;                  // null for spelling errors (see Rules.cs)
        public string Severity = "error";    // error | suggestion | hint
        public string Message;
        public bool WholeWord = true;        // spelling spans are whole words; rule spans may include spaces/punctuation
    }

    public static class DocChecker
    {
        public const int MaxFindings = 300;

        /// <summary>Word stores an optional hyphen as U+001F and a non-breaking hyphen as U+001E.</summary>
        public static string Normalize(string s)
        {
            return (s ?? "").Replace('\u001F', '­').Replace('\u001E', '‑');
        }

        static bool Wordish(char c) { return char.IsLetterOrDigit(c) || c == '_' || c == '­' || c == '\u001F'; }

        static bool BoundaryOk(string text, int s, int e)
        {
            return (s == 0 || !Wordish(text[s - 1])) && (e >= text.Length || !Wordish(text[e]));
        }

        static int OccurrenceIndex(string text, Issue issue, bool wholeWord = true)
        {
            int n = 0;
            for (int i = text.IndexOf(issue.Text, StringComparison.Ordinal); i >= 0 && i < issue.Start; i = text.IndexOf(issue.Text, i + 1, StringComparison.Ordinal))
                if (!wholeWord || BoundaryOk(text, i, i + issue.Text.Length)) n++;
            return n;
        }

        static Finding FromRule(RuleFinding r, string source, int ps, int pe, string raw, string text, string context)
        {
            var issue = new Issue { Start = r.Start, End = r.End, Text = r.Text, Word = r.Text };
            return new Finding
            {
                Source = source, ParaStart = ps, ParaEnd = pe, ParaRaw = raw, ParaText = text, Issue = issue,
                Occurrence = OccurrenceIndex(text, issue, false), Context = context,
                Suggestions = r.Replacements, Rule = r.Rule, Severity = r.Severity, Message = r.Message, WholeWord = false,
            };
        }

        static IEnumerable<RuleFinding> RuleFindings(string text)
        {
            foreach (var r in Rules.Check(text))
                if (!EngineHost.IsRuleIgnored(r.Rule, r.Text)) yield return r;
        }

        static string Snippet(string text, Issue issue)
        {
            int a = Math.Max(0, issue.Start - 40), b = Math.Min(text.Length, issue.End + 40);
            var s = text.Substring(a, b - a).Replace('\r', ' ').Replace('\a', ' ').Replace('\n', ' ').Replace('\v', ' ').Trim();
            return (a > 0 ? "…" : "") + s + (b < text.Length ? "…" : "");
        }

        public static List<Finding> Scan(ITarget t)
        {
            var findings = new List<Finding>();
            var subject = t.Subject;
            if (!string.IsNullOrEmpty(subject))
            {
                var inSubject = new List<Finding>();
                foreach (var issue in EngineHost.With(s => s.Check(subject)))
                    inSubject.Add(new Finding { Source = "subject", ParaRaw = subject, ParaText = subject, Issue = issue, Occurrence = OccurrenceIndex(subject, issue), Context = subject });
                foreach (var r in RuleFindings(subject)) inSubject.Add(FromRule(r, "subject", 0, 0, subject, subject, subject));
                findings.AddRange(inSubject.OrderBy(f => f.Issue.Start));
            }

            dynamic doc = t.Document;
            if (doc == null) return findings;
            int scopeEnd = t.ScopeEnd(doc);
            dynamic scope = doc.Range(0, scopeEnd);
            foreach (dynamic p in scope.Paragraphs)
            {
                dynamic pr = p.Range;
                int ps = pr.Start, pe = pr.End;
                if (ps >= scopeEnd) break;
                if (pe > scopeEnd) { pe = scopeEnd; pr = doc.Range(ps, pe); }
                string raw = pr.Text ?? "";
                string text = Normalize(raw);
                var inPara = new List<Finding>();
                foreach (var issue in EngineHost.With(s => s.Check(text)))
                    inPara.Add(new Finding { ParaStart = ps, ParaEnd = pe, ParaRaw = raw, ParaText = text, Issue = issue, Occurrence = OccurrenceIndex(text, issue), Context = Snippet(text, issue) });
                foreach (var r in RuleFindings(text))
                    inPara.Add(FromRule(r, "body", ps, pe, raw, text, Snippet(text, new Issue { Start = r.Start, End = r.End, Text = r.Text })));
                foreach (var f in inPara.OrderBy(x => x.Issue.Start))
                {
                    findings.Add(f);
                    if (findings.Count >= MaxFindings) return findings;
                }
            }
            return findings;
        }

        static string FindText(string raw)
        {
            // Word Find special characters: ^ itself, optional hyphen ^-, non-breaking hyphen ^~
            return raw.Replace("^", "^^").Replace("\u001F", "^-").Replace("­", "^-").Replace("\u001E", "^~");
        }

        /// <summary>The document range of a body finding, or null if the paragraph changed since the check.</summary>
        public static dynamic Locate(ITarget t, Finding f)
        {
            dynamic doc = t.Document;
            if (doc == null) return null;
            dynamic para = doc.Range(f.ParaStart, f.ParaEnd);
            string raw = para.Text ?? "";
            if (raw != f.ParaRaw) return null;
            string find = FindText(f.ParaRaw.Substring(f.Issue.Start, f.Issue.End - f.Issue.Start));
            int from = f.ParaStart, seen = -1;
            for (int guard = 0; guard < 1000; guard++)
            {
                dynamic r = doc.Range(from, f.ParaEnd);
                dynamic fnd = r.Find;
                fnd.ClearFormatting();
                bool ok = fnd.Execute(FindText: find, MatchCase: true, MatchWholeWord: false, MatchWildcards: false,
                    MatchSoundsLike: false, MatchAllWordForms: false, Forward: true, Wrap: 0, Format: false);
                if (!ok) return null;
                int s = r.Start, e = r.End;
                if (s < f.ParaStart || e > f.ParaEnd || e <= s) return null;
                if ((!f.WholeWord || BoundaryOk(f.ParaText, s - f.ParaStart, e - f.ParaStart)) && ++seen == f.Occurrence) return r;
                from = e;
            }
            return null;
        }

        /// <summary>Replace the finding with <paramref name="replacement"/>. False if the text changed since the check.</summary>
        public static bool Apply(ITarget t, Finding f, string replacement)
        {
            if (f.Source == "subject")
            {
                var subj = t.Subject;
                if (subj != f.ParaRaw) return false;
                t.Subject = subj.Substring(0, f.Issue.Start) + replacement + subj.Substring(f.Issue.End);
                return true;
            }
            dynamic r = Locate(t, f);
            if (r == null) return false;
            dynamic doc = t.Document;
            int rs = r.Start, re = r.End, ss = -1, se = -1;
            bool selInBody = false;
            dynamic sel = null;
            try { sel = t.Selection; selInBody = (int)sel.StoryType == 1; ss = sel.Start; se = sel.End; } catch { sel = null; }
            bool moveCaret = sel != null && selInBody && ((ss < re && se > rs) || (ss == re && se == re));

            dynamic undo = null;
            try { undo = doc.Application.UndoRecord; undo.StartCustomRecord("Монгол үг засах"); } catch { undo = null; }
            try { r.Text = replacement; }
            finally { try { if (undo != null) undo.EndCustomRecord(); } catch { } }

            if (moveCaret)
            {
                int pos = rs + replacement.Length;
                try { sel.SetRange(pos, pos); } catch (Exception e) { Log.Error("restore caret", e); }
            }
            return true;
        }

        public static void Select(ITarget t, Finding f)
        {
            if (f.Source == "subject") return;
            dynamic r = Locate(t, f);
            if (r != null) r.Select();
        }
    }
}
