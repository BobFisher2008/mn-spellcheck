// One spell-checking engine per Office process. The 18 MB dictionary is loaded on a background
// thread right after Word/Outlook finish starting, so the ribbon button is instant later and the
// host's startup time (which Office measures, and uses to disable slow add-ins) is unaffected.
//
// Privacy: no document text is stored or sent anywhere. Only words the user explicitly adds go
// to %APPDATA%\MongolianSpellcheck\personal-words.txt.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;

namespace MongolianSpellcheck
{
    public static class Log
    {
        static readonly object gate = new object();
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MongolianSpellcheck");
        static readonly string FilePath = Path.Combine(Dir, "desktop.log");

        public static void Write(string message)
        {
            try
            {
                lock (gate)
                {
                    Directory.CreateDirectory(Dir);
                    var fi = new FileInfo(FilePath);
                    if (fi.Exists && fi.Length > 512 * 1024) fi.Delete();
                    File.AppendAllText(FilePath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " [" + System.Diagnostics.Process.GetCurrentProcess().ProcessName + "] " + message + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch { /* logging must never break the host */ }
        }

        public static void Error(string where, Exception e) { Write("ERROR " + where + ": " + e); }
    }

    public static class EngineHost
    {
        static readonly object gate = new object();
        static Hunspell hunspell;
        static SpellSession session;
        static Exception loadError;
        static Thread loader;
        static readonly ManualResetEvent ready = new ManualResetEvent(false);

        public static readonly string InstallDir = Path.GetDirectoryName(typeof(EngineHost).Assembly.Location);
        static readonly string PersonalFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "MongolianSpellcheck", "personal-words.txt");

        public static bool IsReady { get { return ready.WaitOne(0); } }
        public static Exception LoadError { get { return loadError; } }

        /// <summary>Start loading in the background (idempotent).</summary>
        public static void WarmUp()
        {
            lock (gate)
            {
                if (loader != null) return;
                loader = new Thread(Load) { IsBackground = true, Name = "MnSpell dictionary loader" };
                loader.Start();
            }
        }

        static void Load()
        {
            var t0 = DateTime.Now;
            try
            {
                Hunspell.LoadNative(InstallDir);
                var dict = Path.Combine(InstallDir, "dict");
                var h = new Hunspell(Path.Combine(dict, "mn_MN.aff"), Path.Combine(dict, "mn_MN.dic"), new[] { Path.Combine(dict, "supplement.dic") });
                var s = new SpellSession(h);
                foreach (var w in ReadPersonal()) s.AddWord(w);
                lock (gate) { hunspell = h; session = s; }
                Log.Write("dictionary loaded in " + (int)(DateTime.Now - t0).TotalMilliseconds + " ms (" + (Environment.Is64BitProcess ? "x64" : "x86") + ")");
            }
            catch (Exception e)
            {
                loadError = e;
                Log.Error("dictionary load", e);
            }
            finally { ready.Set(); }
        }

        /// <summary>Run an action with exclusive access to the session (Hunspell is not thread-safe).</summary>
        public static T With<T>(Func<SpellSession, T> f)
        {
            WarmUp();
            ready.WaitOne();
            if (session == null) throw new InvalidOperationException("Толь ачаалагдсангүй: " + (loadError != null ? loadError.Message : "?"));
            lock (gate) return f(session);
        }

        static readonly HashSet<string> ignoredRules = new HashSet<string>();

        /// <summary>"Алгасах" on a rule finding: hide this rule for this exact text until the host restarts.</summary>
        public static void IgnoreRule(string rule, string text) { lock (gate) ignoredRules.Add(rule + "\u0001" + text); }
        public static bool IsRuleIgnored(string rule, string text) { lock (gate) return ignoredRules.Contains(rule + "\u0001" + text); }

        public static void AddPersonalWord(string word)
        {
            With(s => { s.AddWord(word); return 0; });
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(PersonalFile));
                var words = new SortedSet<string>(ReadPersonal(), StringComparer.Ordinal) { word };
                File.WriteAllLines(PersonalFile, words, new UTF8Encoding(false));
            }
            catch (Exception e) { Log.Error("save personal word", e); }
        }

        static IEnumerable<string> ReadPersonal()
        {
            try
            {
                return File.Exists(PersonalFile)
                    ? File.ReadAllLines(PersonalFile, Encoding.UTF8).Select(l => l.Trim()).Where(l => l.Length > 0).ToList()
                    : new List<string>();
            }
            catch (Exception e) { Log.Error("read personal words", e); return new List<string>(); }
        }
    }
}
