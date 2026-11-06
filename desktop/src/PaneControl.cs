// The side panel ("custom task pane") shown in Word and Outlook. Office hosts it as an ActiveX
// control, so it is a COM-visible WinForms UserControl registered per user (see desktop/setup).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace MongolianSpellcheck
{
    [ComVisible(true)]
    [Guid(PaneControl.ClassGuid)]
    [ProgId(PaneControl.ProgIdName)]
    [ClassInterface(ClassInterfaceType.AutoDispatch)]
    public class PaneControl : UserControl
    {
        public const string ClassGuid = "E6CEB5DE-08BD-4E18-9D37-9EACE9A1A94B";
        public const string ProgIdName = "MongolianSpellcheck.Pane";

        static readonly Color Accent = Color.FromArgb(0x1F, 0x4E, 0x8C);
        static readonly Color ErrorRed = Color.FromArgb(0xC4, 0x2B, 0x1C);
        static readonly Color Muted = Color.FromArgb(0x60, 0x60, 0x60);

        ITarget target;
        List<Finding> findings = new List<Finding>();
        readonly Dictionary<string, List<string>> suggestionCache = new Dictionary<string, List<string>>();
        readonly Label status;
        readonly Button recheck;
        readonly FlowLayoutPanel list;
        readonly Timer fillTimer = new Timer { Interval = 15 };
        readonly Timer waitTimer = new Timer { Interval = 200 };
        readonly List<Tuple<Finding, FlowLayoutPanel>> pendingFill = new List<Tuple<Finding, FlowLayoutPanel>>();
        string lastError;

        public PaneControl()
        {
            Font = new Font("Segoe UI", 9f);
            AutoScaleMode = AutoScaleMode.Font;
            BackColor = SystemColors.Window;

            var header = new Panel { Dock = DockStyle.Top, Height = 92, Padding = new Padding(10, 8, 10, 6) };
            var title = new Label { Text = "Монгол үг шалгагч", Font = new Font("Segoe UI Semibold", 11f), ForeColor = Accent, AutoSize = true, Location = new Point(10, 8) };
            status = new Label { Text = "", ForeColor = Muted, AutoSize = true, Location = new Point(10, 34) };
            recheck = new Button { Text = "Дахин шалгах", Location = new Point(10, 56), Width = 140, Height = 28, FlatStyle = FlatStyle.System };
            recheck.Click += (s, e) => RunCheck();
            header.Controls.AddRange(new Control[] { title, status, recheck });

            list = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoScroll = true, Padding = new Padding(6, 0, 6, 6) };
            var footer = new Label { Dock = DockStyle.Bottom, Height = 34, ForeColor = Muted, Padding = new Padding(10, 2, 10, 2), Font = new Font("Segoe UI", 7.5f),
                Text = "Бүх шалгалт энэ компьютер дээр явагдана; бичвэр хаашаа ч илгээгдэхгүй." };
            Controls.Add(list);
            Controls.Add(footer);
            Controls.Add(header);

            fillTimer.Tick += (s, e) => FillNext();
            waitTimer.Tick += (s, e) => { if (EngineHost.IsReady) { waitTimer.Stop(); RunCheck(); } };
            list.Resize += (s, e) => { foreach (Control c in list.Controls) c.Width = ItemWidth; };
        }

        int ItemWidth { get { return Math.Max(120, list.ClientSize.Width - list.Padding.Horizontal - SystemInformation.VerticalScrollBarWidth); } }

        internal void Bind(ITarget t) { target = t; }

        // ------------------------------------------------------------------ checking
        public void RunCheck()
        {
            fillTimer.Stop();
            pendingFill.Clear();
            if (target == null) { SetStatus("Энэ цонхонд шалгах бичвэр алга."); return; }
            if (!EngineHost.IsReady)
            {
                EngineHost.WarmUp();
                SetStatus("Толь ачаалж байна…");
                waitTimer.Start();
                return;
            }
            if (EngineHost.LoadError != null) { SetStatus("Толь ачаалагдсангүй: " + EngineHost.LoadError.Message); return; }
            try
            {
                SetStatus("Шалгаж байна…");
                Application.DoEvents();
                findings = DocChecker.Scan(target);
                lastError = null;
                Render();
            }
            catch (Exception e)
            {
                lastError = e.Message;
                Log.Error("check", e);
                SetStatus("Шалгаж чадсангүй: " + e.Message);
            }
        }

        void SetStatus(string s) { status.Text = s; }

        void Render()
        {
            list.SuspendLayout();
            foreach (Control c in list.Controls) c.Dispose();
            list.Controls.Clear();
            int rules = findings.Count(f => f.Rule != null), spelling = findings.Count - rules;
            var cap = findings.Count >= DocChecker.MaxFindings ? " (эхний " + DocChecker.MaxFindings + ")" : "";
            if (findings.Count == 0) SetStatus("Алдаа олдсонгүй.");
            else if (rules == 0) SetStatus(spelling + " алдаа олдлоо" + cap);
            else SetStatus(spelling + " үгийн алдаа, " + rules + " дүрмийн санал" + cap);
            foreach (var f in findings.Take(150)) list.Controls.Add(MakeItem(f));
            if (findings.Count > 150) list.Controls.Add(new Label { Text = "…засвар хийгээд «Дахин шалгах» дарвал үлдсэнийг харуулна.", AutoSize = true, ForeColor = Muted, Margin = new Padding(4, 8, 4, 4) });
            list.ResumeLayout();
            if (pendingFill.Count > 0) fillTimer.Start();
        }

        static readonly Dictionary<string, string> RuleTitles = new Dictionary<string, string>
        {
            { "question-particle", "Асуух сул үг" }, { "be-ve", "бэ / вэ" }, { "repeated-word", "Давхардсан үг?" },
            { "space-before-punct", "Цэг таслал" }, { "space-after-punct", "Цэг таслал" }, { "sentence-capital", "Том үсэг" },
        };

        static string ReplacementLabel(Finding f, string replacement)
        {
            switch (f.Rule)
            {
                case "space-before-punct": return "Зайг арилгах";
                case "space-after-punct": return "Зай нэмэх";
                case "repeated-word": return "Нэг удаа үлдээх";
                default: return replacement;
            }
        }

        Control MakeRuleItem(Finding f)
        {
            var color = f.Severity == "error" ? ErrorRed : f.Severity == "suggestion" ? Accent : Muted;
            var item = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Width = ItemWidth, Margin = new Padding(0, 6, 0, 6) };
            string title;
            RuleTitles.TryGetValue(f.Rule, out title);
            var head = new LinkLabel
            {
                Text = (f.Source == "subject" ? "Гарчиг · " : "") + (title ?? f.Rule) + ": «" + f.Issue.Text.Trim() + "»", AutoSize = true, MaximumSize = new Size(ItemWidth - 8, 0),
                Font = new Font("Segoe UI Semibold", 9.5f), LinkColor = color, ActiveLinkColor = color, LinkBehavior = LinkBehavior.HoverUnderline, Margin = new Padding(2, 0, 2, 0),
            };
            head.LinkClicked += (s, e) => Safe("select", () => DocChecker.Select(target, f));
            var why = new Label { Text = f.Message, AutoSize = true, MaximumSize = new Size(ItemWidth - 8, 0), ForeColor = Muted, Margin = new Padding(2, 0, 2, 0) };
            var context = new Label { Text = f.Context, AutoSize = true, MaximumSize = new Size(ItemWidth - 8, 0), ForeColor = Muted, Font = new Font("Segoe UI", 8f, FontStyle.Italic), Margin = new Padding(2, 0, 2, 2) };
            var buttons = new FlowLayoutPanel { FlowDirection = FlowDirection.LeftToRight, WrapContents = true, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, MaximumSize = new Size(ItemWidth, 0), Margin = new Padding(0) };
            foreach (var rep in f.Suggestions)
            {
                var b = MakeButton(ReplacementLabel(f, rep), true);
                var replacement = rep;
                b.Click += (o, e) => DoApply(f, replacement);
                buttons.Controls.Add(b);
            }
            var ignore = MakeButton("Алгасах", false);
            ignore.Click += (o, e) => Safe("ignore rule", () => { EngineHost.IgnoreRule(f.Rule, f.Issue.Text); RunCheck(); });
            buttons.Controls.Add(ignore);
            item.Controls.AddRange(new Control[] { head, why, context, buttons });
            return item;
        }

        Control MakeItem(Finding f)
        {
            if (f.Rule != null) return MakeRuleItem(f);
            var item = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Width = ItemWidth, Margin = new Padding(0, 6, 0, 6) };
            var word = new LinkLabel { Text = (f.Source == "subject" ? "Гарчиг · " : "") + f.Issue.Text, AutoSize = true, Font = new Font("Segoe UI Semibold", 10f), LinkColor = ErrorRed, ActiveLinkColor = ErrorRed, LinkBehavior = LinkBehavior.HoverUnderline, Margin = new Padding(2, 0, 2, 0) };
            word.LinkClicked += (s, e) => Safe("select", () => DocChecker.Select(target, f));
            var context = new Label { Text = f.Context, AutoSize = true, MaximumSize = new Size(ItemWidth - 8, 0), ForeColor = Muted, Margin = new Padding(2, 0, 2, 2) };
            var buttons = new FlowLayoutPanel { FlowDirection = FlowDirection.LeftToRight, WrapContents = true, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, MaximumSize = new Size(ItemWidth, 0), Margin = new Padding(0) };
            buttons.Controls.Add(new Label { Text = "…", AutoSize = true, ForeColor = Muted, Margin = new Padding(4, 6, 4, 0) });
            item.Controls.AddRange(new Control[] { word, context, buttons });
            pendingFill.Add(Tuple.Create(f, buttons));
            return item;
        }

        void FillNext()
        {
            if (pendingFill.Count == 0) { fillTimer.Stop(); return; }
            var next = pendingFill[0];
            pendingFill.RemoveAt(0);
            var f = next.Item1;
            var panel = next.Item2;
            if (panel.IsDisposed) return;
            try
            {
                List<string> sugg;
                if (!suggestionCache.TryGetValue(f.Issue.Word, out sugg))
                {
                    sugg = EngineHost.With(s => s.Suggest(f.Issue.Word));
                    suggestionCache[f.Issue.Word] = sugg;
                }
                f.Suggestions = sugg;
                panel.SuspendLayout();
                panel.Controls.Clear();
                if (sugg.Count == 0) panel.Controls.Add(new Label { Text = "Санал болгох үг алга", AutoSize = true, ForeColor = Muted, Margin = new Padding(4, 6, 4, 0) });
                foreach (var s in sugg)
                {
                    var b = MakeButton(s, true);
                    var replacement = s;
                    b.Click += (o, e) => DoApply(f, replacement);
                    panel.Controls.Add(b);
                }
                var ignore = MakeButton("Алгасах", false);
                ignore.Click += (o, e) => Safe("ignore", () => { EngineHost.With(x => { x.Ignore(f.Issue.Word); return 0; }); RunCheck(); });
                var add = MakeButton("Толинд нэмэх", false);
                add.Click += (o, e) => Safe("add", () => { EngineHost.AddPersonalWord(f.Issue.Word); RunCheck(); });
                panel.Controls.Add(ignore);
                panel.Controls.Add(add);
                panel.ResumeLayout();
            }
            catch (Exception e) { Log.Error("suggest", e); }
        }

        static Button MakeButton(string text, bool primary)
        {
            return new Button
            {
                Text = text, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(2), Padding = new Padding(2, 0, 2, 0),
                FlatStyle = FlatStyle.Flat, BackColor = primary ? Color.FromArgb(0xEA, 0xF1, 0xFB) : SystemColors.Window,
                ForeColor = primary ? Accent : Muted, Font = primary ? new Font("Segoe UI Semibold", 9f) : new Font("Segoe UI", 8.5f), Cursor = Cursors.Hand,
            };
        }

        void DoApply(Finding f, string replacement)
        {
            Safe("apply", () =>
            {
                if (!DocChecker.Apply(target, f, replacement)) SetStatus("Баримт өөрчлөгдсөн байна — дахин шалгаж байна…");
                RunCheck();
            });
        }

        void Safe(string what, Action a)
        {
            try { a(); }
            catch (Exception e) { Log.Error(what, e); SetStatus("Алдаа: " + e.Message); }
        }

        // ------------------------------------------------------------------ automation (tests)
        /// <summary>Tab-separated lines: index, source, word, occurrence, suggestions (|-joined).</summary>
        public string FindingsText()
        {
            var sb = new StringBuilder();
            sb.Append("status\t").Append(status.Text).Append('\n');
            if (lastError != null) sb.Append("error\t").Append(lastError).Append('\n');
            for (int i = 0; i < findings.Count; i++)
            {
                var f = findings[i];
                if (f.Suggestions == null) f.Suggestions = EngineHost.With(s => s.Suggest(f.Issue.Word));
                sb.Append(i).Append('\t').Append(f.Source).Append('\t').Append(f.Issue.Text).Append('\t').Append(f.Occurrence).Append('\t').Append(string.Join("|", f.Suggestions)).Append('\t').Append(f.Rule ?? "spelling").Append('\n');
            }
            return sb.ToString();
        }

        public string ApplyFinding(int index, string replacement)
        {
            if (index < 0 || index >= findings.Count) return "no such finding";
            bool ok = DocChecker.Apply(target, findings[index], replacement);
            RunCheck();
            return ok ? "applied" : "document changed";
        }

        public void WaitUntilReady()
        {
            EngineHost.WarmUp();
            while (!EngineHost.IsReady) { Application.DoEvents(); System.Threading.Thread.Sleep(50); }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { fillTimer.Dispose(); waitTimer.Dispose(); }
            base.Dispose(disposing);
        }
    }
}
