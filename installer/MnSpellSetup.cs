// Mongolian Spellcheck — per-user Windows installer (no administrator rights needed).
//
// Built with the C# 5 compiler that ships with Windows (.NET Framework 4.8):
//   npm run build:installer        (see build/build-installer.mjs)
//
// What it may do is limited by Chrome/Edge/Office policy for unmanaged PCs:
//  * Browser extension: once published, register the Chrome Web Store ID so Chrome
//    asks the user to enable it, and open the store pages. Before publication,
//    "pilot mode": copy the extension and guide the user through Load unpacked.
//  * Word: Microsoft Marketplace AutoInstallAddins key (supported), or for pilots the
//    developer sideload key pointing to a manifest on the configured HTTPS host.
//  * Outlook: no registry route exists; open "Add-ins for Outlook" and guide the user.
// Every registry value and file it writes is recorded and removed by /uninstall.
//
// Command line: /silent  /uninstall  /nobrowser  /dir:<path>  /regroot:<HKCU subkey>
// (/dir and /regroot redirect all writes; they exist for automated tests.)

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Монгол үг шалгагч — суулгагч")]
[assembly: AssemblyDescription("Mongolian Spellcheck setup")]
[assembly: AssemblyProduct("Mongolian Spellcheck")]
[assembly: AssemblyCompany("mn-spellcheck")]
[assembly: AssemblyCopyright("Copyright (c) 2026 The mn-spellcheck authors. MIT License.")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

namespace MnSpell.Setup
{
    sealed class Options
    {
        public bool Silent, Uninstall, NoBrowser;
        public string Dir, RegRoot = "", Screenshot;

        public static Options Parse(string[] args)
        {
            var o = new Options();
            foreach (var a in args)
            {
                var s = a.Trim();
                var l = s.ToLowerInvariant();
                if (l == "/silent" || l == "-silent") o.Silent = true;
                else if (l == "/uninstall" || l == "-uninstall") o.Uninstall = true;
                else if (l == "/nobrowser") o.NoBrowser = true;
                else if (l.StartsWith("/dir:")) o.Dir = s.Substring(5);
                else if (l.StartsWith("/regroot:")) o.RegRoot = s.Substring(9).TrimEnd('\\') + "\\";
                else if (l.StartsWith("/screenshot:")) o.Screenshot = s.Substring(12);
            }
            return o;
        }
    }

    sealed class Config
    {
        readonly Dictionary<string, string> values = new Dictionary<string, string>();

        public static Config Load()
        {
            var c = new Config();
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("MnSpell.installer.ini"))
            using (var r = new StreamReader(s, Encoding.UTF8))
            {
                string line;
                while ((line = r.ReadLine()) != null)
                {
                    line = line.Trim();
                    if (line.Length == 0 || line.StartsWith("#")) continue;
                    int i = line.IndexOf('=');
                    if (i > 0) c.values[line.Substring(0, i).Trim()] = line.Substring(i + 1).Trim();
                }
            }
            return c;
        }

        public string Get(string key)
        {
            string v;
            return values.TryGetValue(key, out v) ? v : "";
        }

        public string ChromeId { get { return Get("chrome_extension_id"); } }
        public string EdgeId { get { return Get("edge_extension_id"); } }
        public string AddinBaseUrl { get { return Get("addin_base_url"); } }
        public string WordAssetId { get { return Get("word_marketplace_asset_id"); } }
        public string Version { get { return Get("product_version"); } }
        public bool IncludeBrowser { get { return Get("include_browser_extension").ToLowerInvariant() == "true"; } }
    }

    /// Registry access under HKCU with an optional test prefix.
    ///
    /// Safety rules (an earlier build used the name "MnSpell", collided with another
    /// program of that name and overwrote its keys — never again):
    ///  * every value written is journaled WITH the value it replaced; undo restores
    ///    that previous value instead of deleting it;
    ///  * a key is journaled as ours only if it did not exist before, and is removed
    ///    only when it is empty again;
    ///  * nothing that is not in the journal is ever deleted.
    sealed class Reg
    {
        public const string Parent = @"Software\MongolianSpellcheck";
        public const string StateKey = Parent + @"\Setup";
        readonly string root;
        readonly List<string> journal = new List<string>();

        public Reg(string root) { this.root = root; }

        public bool KeyExists(string path)
        {
            using (var k = Registry.CurrentUser.OpenSubKey(root + path)) return k != null;
        }

        public void Set(string path, string name, object value, RegistryValueKind kind)
        {
            // Journal every key level we are about to create (outermost first).
            var created = new List<string>();
            for (var p = path; !string.IsNullOrEmpty(p) && !KeyExists(p); p = ParentOf(p)) created.Insert(0, p);
            using (var k = Registry.CurrentUser.CreateSubKey(root + path))
            {
                var prev = k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                var prevEnc = prev == null ? "" : Encode(k.GetValueKind(name), prev);
                foreach (var c in created) journal.Add("newkey|" + c);
                journal.Add("value|" + path + "|" + name + "|" + prevEnc);
                k.SetValue(name, value, kind);
            }
        }

        public void SetString(string path, string name, string value) { Set(path, name, value, RegistryValueKind.String); }
        public void SetDword(string path, string name, int value) { Set(path, name, value, RegistryValueKind.DWord); }

        public void SaveJournal(IEnumerable<string> files)
        {
            using (var k = Registry.CurrentUser.CreateSubKey(root + StateKey))
            {
                k.SetValue("Actions", journal.ToArray(), RegistryValueKind.MultiString);
                k.SetValue("Files", new List<string>(files).ToArray(), RegistryValueKind.MultiString);
            }
        }

        public string[] Load(string name)
        {
            using (var k = Registry.CurrentUser.OpenSubKey(root + StateKey))
            {
                var v = k == null ? null : k.GetValue(name) as string[];
                return v ?? new string[0];
            }
        }

        /// Undo journaled actions in reverse order: restore replaced values, then drop
        /// keys we created if they are empty again. Finally remove our own state key.
        public void Undo(StringBuilder log)
        {
            var actions = new List<string>(Load("Actions"));
            actions.Reverse();
            foreach (var a in actions)
            {
                var p = a.Split('|');
                try
                {
                    if (p[0] == "value")
                    {
                        using (var k = Registry.CurrentUser.OpenSubKey(root + p[1], true))
                        {
                            if (k == null) continue;
                            if (p.Length < 4 || p[3] == "") k.DeleteValue(p[2], false);
                            else { RegistryValueKind kind; var data = Decode(p[3], out kind); k.SetValue(p[2], data, kind); }
                        }
                    }
                    else if (p[0] == "newkey") DeleteIfEmpty(p[1]);
                    log.AppendLine("undone " + a);
                }
                catch (Exception e) { log.AppendLine("could not undo " + a + ": " + e.Message); }
            }
            Registry.CurrentUser.DeleteSubKey(root + StateKey, false);
            DeleteIfEmpty(Parent);
        }

        void DeleteIfEmpty(string path)
        {
            using (var k = Registry.CurrentUser.OpenSubKey(root + path))
            {
                if (k == null || k.ValueCount > 0 || k.SubKeyCount > 0) return;
            }
            Registry.CurrentUser.DeleteSubKey(root + path, false);
        }

        static string ParentOf(string path)
        {
            int i = path.LastIndexOf('\\');
            return i < 0 ? null : path.Substring(0, i);
        }

        static string Encode(RegistryValueKind kind, object v)
        {
            byte[] bytes;
            if (v is string) bytes = Encoding.UTF8.GetBytes((string)v);
            else if (v is string[]) bytes = Encoding.UTF8.GetBytes(string.Join("\0", (string[])v));
            else if (v is byte[]) bytes = (byte[])v;
            else bytes = Encoding.UTF8.GetBytes(Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture));
            return kind.ToString() + ":" + Convert.ToBase64String(bytes);
        }

        static object Decode(string enc, out RegistryValueKind kind)
        {
            int i = enc.IndexOf(':');
            kind = (RegistryValueKind)Enum.Parse(typeof(RegistryValueKind), enc.Substring(0, i));
            var bytes = Convert.FromBase64String(enc.Substring(i + 1));
            switch (kind)
            {
                case RegistryValueKind.Binary: return bytes;
                case RegistryValueKind.MultiString: return Encoding.UTF8.GetString(bytes).Split('\0');
                case RegistryValueKind.DWord: return int.Parse(Encoding.UTF8.GetString(bytes), System.Globalization.CultureInfo.InvariantCulture);
                case RegistryValueKind.QWord: return long.Parse(Encoding.UTF8.GetString(bytes), System.Globalization.CultureInfo.InvariantCulture);
                default: return Encoding.UTF8.GetString(bytes);
            }
        }

        public static string FindExe(string exe)
        {
            foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
            {
                using (var k = hive.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                {
                    var v = k == null ? null : k.GetValue("") as string;
                    if (!string.IsNullOrEmpty(v) && File.Exists(v.Trim('"'))) return v.Trim('"');
                }
            }
            return null;
        }

        public static bool OfficeInstalled()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Office\16.0"))
                if (k != null) return true;
            using (var k = Registry.LocalMachine.OpenSubKey(@"Software\Microsoft\Office\ClickToRun"))
                if (k != null) return true;
            return FindExe("winword.exe") != null;
        }
    }

    enum Part { Chrome, Edge, Word, Outlook }

    sealed class Installer
    {
        public const string Product = "Монгол үг шалгагч";
        const string WordAddinId = "8c375bd5-4eab-446d-b547-b76a95bd9d57";
        // Distinct names: "MnSpell" is already used by another program on some PCs.
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MongolianSpellcheck";
        const string FolderName = "MongolianSpellcheck";
        const string ExeName = "MongolianSpellcheckSetup.exe";
        public readonly Config Cfg;
        public readonly Options Opt;
        public readonly string Dir;
        public readonly string ChromeExe = Reg.FindExe("chrome.exe");
        public readonly string EdgeExe = Reg.FindExe("msedge.exe");
        public readonly bool Office = Reg.OfficeInstalled();

        public Installer(Config cfg, Options opt)
        {
            Cfg = cfg;
            Opt = opt;
            Dir = opt.Dir ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", FolderName);
        }

        public string ExtensionDir { get { return Path.Combine(Dir, "extension"); } }
        public string OfficeDir { get { return Path.Combine(Dir, "office"); } }
        bool Pilot(Part p) { return p == Part.Chrome ? Cfg.ChromeId == "" : Cfg.EdgeId == ""; }

        /// Components this build offers at all (the browser extension can be parked).
        public List<Part> Offered()
        {
            var list = new List<Part>();
            foreach (Part p in Enum.GetValues(typeof(Part)))
                if (Cfg.IncludeBrowser || (p != Part.Chrome && p != Part.Edge)) list.Add(p);
            return list;
        }

        /// Components that can actually be installed on this PC with this build.
        public List<Part> Installable()
        {
            var list = new List<Part>();
            foreach (var p in Offered()) if (Unavailable(p) == null) list.Add(p);
            return list;
        }

        /// null = available; otherwise the reason it cannot be installed here.
        public string Unavailable(Part p)
        {
            switch (p)
            {
                case Part.Chrome: return ChromeExe == null ? "Google Chrome олдсонгүй" : null;
                case Part.Edge: return EdgeExe == null ? "Microsoft Edge олдсонгүй" : null;
                case Part.Word:
                    if (!Office) return "Microsoft Office олдсонгүй";
                    if (Cfg.WordAssetId == "" && Cfg.AddinBaseUrl == "") return "нэмэлтийн хост (addin_base_url) тохируулаагүй";
                    return null;
                default:
                    return Cfg.AddinBaseUrl == "" ? "нэмэлтийн хост (addin_base_url) тохируулаагүй" : null;
            }
        }

        public string Label(Part p)
        {
            switch (p)
            {
                case Part.Chrome: return "Google Chrome  (Gmail, Outlook web, бусад сайт)" + (Pilot(p) ? "  — туршилтын горим" : "");
                case Part.Edge: return "Microsoft Edge  (Gmail, Outlook web, бусад сайт)" + (Pilot(p) ? "  — туршилтын горим" : "");
                case Part.Word: return "Microsoft Word" + (Cfg.WordAssetId == "" ? "  — туршилтын горим" : "");
                // Outlook web add-ins only run for Exchange-based mailboxes; POP/IMAP accounts never show them.
                default: return "Outlook  (Microsoft 365 / Outlook.com шуудантай үед; POP, IMAP-д ажиллахгүй)";
            }
        }

        public string Install(ICollection<Part> parts)
        {
            var reg = new Reg(Opt.RegRoot);
            var guide = new StringBuilder();
            var log = new StringBuilder();

            // Never take over an "Apps & features" entry that some other program owns.
            bool ours = Array.Exists(reg.Load("Actions"), a => a.StartsWith("value|" + UninstallKey + "|"));
            if (reg.KeyExists(UninstallKey) && !ours)
                throw new InvalidOperationException("Another program already uses the uninstall entry \"" + UninstallKey + "\". Nothing was changed.");

            // Re-install: undo whatever a previous version wrote, and remove only the files it installed.
            var previousFiles = reg.Load("Files");
            reg.Undo(log);
            var selfPath = Path.GetFullPath(Assembly.GetExecutingAssembly().Location);
            RemoveFiles(previousFiles, selfPath);

            var files = new List<string>();
            Directory.CreateDirectory(Dir);
            var fullDir = Path.GetFullPath(Dir).TrimEnd('\\') + "\\";
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("MnSpell.payload.zip"))
            using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
            {
                foreach (var e in zip.Entries)
                {
                    if (e.FullName.EndsWith("/") || e.FullName.EndsWith("\\")) continue;
                    var rel = e.FullName.Replace('/', '\\');
                    var target = Path.GetFullPath(Path.Combine(Dir, rel));
                    if (!target.StartsWith(fullDir, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("bad payload path " + e.FullName);
                    if (File.Exists(target) && Array.IndexOf(previousFiles, rel) < 0)
                        throw new InvalidOperationException("Refusing to overwrite a file this installer did not create: " + target);
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    e.ExtractToFile(target, true);
                    files.Add(rel);
                }
            }
            var installedExe = Path.Combine(Dir, ExeName);
            if (!string.Equals(selfPath, Path.GetFullPath(installedExe), StringComparison.OrdinalIgnoreCase))
            {
                if (File.Exists(installedExe) && Array.IndexOf(previousFiles, ExeName) < 0)
                    throw new InvalidOperationException("Refusing to overwrite a file this installer did not create: " + installedExe);
                File.Copy(selfPath, installedExe, true);
            }
            files.Add(ExeName);
            var logPath = Path.Combine(Dir, "install.log");
            bool writeLog = !File.Exists(logPath);
            if (writeLog) files.Add("install.log");
            log.AppendLine("files -> " + Dir);

            int step = 1;
            foreach (var p in new[] { Part.Chrome, Part.Edge })
            {
                if (!parts.Contains(p)) continue;
                var name = p == Part.Chrome ? "Chrome" : "Edge";
                var id = p == Part.Chrome ? Cfg.ChromeId : Cfg.EdgeId;
                if (!Pilot(p))
                {
                    if (p == Part.Chrome)
                    {
                        // Chromium reads HKCU external-extension keys (store-hosted IDs only);
                        // Chrome then asks the user to enable the extension on next start.
                        reg.SetString(@"Software\Google\Chrome\Extensions\" + id, "update_url", "https://clients2.google.com/service/update2/crx");
                    }
                    var url = p == Part.Chrome ? "https://chromewebstore.google.com/detail/" + id : "https://microsoftedge.microsoft.com/addons/detail/" + id;
                    guide.AppendLine(string.Format("{0}. {1}: нээгдсэн дэлгүүрийн хуудсанд «Add to {1}» / «Get» товчийг дарна.", step++, name));
                    Open(p == Part.Chrome ? ChromeExe : EdgeExe, url);
                }
                else
                {
                    var page = p == Part.Chrome ? "chrome://extensions" : "edge://extensions";
                    guide.AppendLine(string.Format("{0}. {1} (туршилтын горим) — нээгдсэн {2} хуудсанд:", step++, name, page));
                    guide.AppendLine("   а) баруун дээд (Edge: зүүн доод) буланд «Developer mode / Хөгжүүлэгчийн горим»-ыг асаана;");
                    guide.AppendLine("   б) «Load unpacked» товчийг дарна;");
                    guide.AppendLine("   в) энэ хавтсыг сонгоно (доорх товчоор хуулж болно):");
                    guide.AppendLine("      " + ExtensionDir);
                    Open(p == Part.Chrome ? ChromeExe : EdgeExe, page);
                }
                log.AppendLine(name + (Pilot(p) ? " pilot" : " store " + id));
            }

            if (parts.Contains(Part.Word))
            {
                if (Cfg.WordAssetId != "")
                {
                    // Supported per-user route for Marketplace add-ins (Office build 18227+).
                    reg.SetString(@"Software\Microsoft\Office\16.0\Wef\AutoInstallAddins\Word\MongolianSpellcheck", "AssetIds", Cfg.WordAssetId);
                    guide.AppendLine(string.Format("{0}. Word: дараагийн удаа Word-ыг нээхэд нэмэлтийг зөвшөөрнө үү.", step++));
                }
                else
                {
                    // Pilot: developer sideload key -> local copy of the manifest (served from addin_base_url).
                    var manifest = Path.Combine(OfficeDir, "manifest-word.xml");
                    reg.SetString(@"Software\Microsoft\Office\16.0\WEF\Developer", WordAddinId, manifest);
                    // Verified in real Word 16.0.20527 (2026-11-06): the registry key alone adds
                    // no ribbon button; the add-in is listed under Home > Add-ins > "Developer
                    // Add-ins", and activating it opens the pane and adds the button — but only
                    // until Word restarts. A persistent button needs Microsoft Marketplace
                    // (word_marketplace_asset_id) or admin deployment.
                    guide.AppendLine(string.Format("{0}. Word (туршилтын горим): Word-ыг нээх БҮРТ", step++));
                    guide.AppendLine("   Нүүр (Home) таб → Add-ins → «Developer Add-ins» хэсгээс «Mongolian Spellcheck»-ийг сонгоно.");
                    guide.AppendLine("   Шалгах самбар нээгдэнэ. Word-ыг хаахад товч алга болдог (туршилтын горимын хязгаар).");
                }
                log.AppendLine("Word " + (Cfg.WordAssetId != "" ? "marketplace" : "pilot sideload"));
            }

            if (parts.Contains(Part.Outlook))
            {
                var manifest = Path.Combine(OfficeDir, "manifest-outlook.xml");
                guide.AppendLine(string.Format("{0}. Outlook: нээгдсэн «Add-ins for Outlook» цонхонд My add-ins → Custom Addins →", step++));
                guide.AppendLine("   «Add a custom add-in» → «Add from File» → энэ файлыг сонгоно:");
                guide.AppendLine("      " + manifest);
                Open(null, "https://aka.ms/olksideload");
                log.AppendLine("Outlook guided");
            }

            // "Apps & features" entry
            reg.SetString(UninstallKey, "DisplayName", Product + " (Mongolian Spellcheck)");
            reg.SetString(UninstallKey, "DisplayVersion", Cfg.Version == "" ? "0.1.0" : Cfg.Version);
            reg.SetString(UninstallKey, "Publisher", "mn-spellcheck");
            reg.SetString(UninstallKey, "InstallLocation", Dir);
            reg.SetString(UninstallKey, "DisplayIcon", installedExe);
            reg.SetString(UninstallKey, "UninstallString", "\"" + installedExe + "\" /uninstall");
            reg.SetString(UninstallKey, "QuietUninstallString", "\"" + installedExe + "\" /uninstall /silent");
            reg.SetDword(UninstallKey, "NoModify", 1);
            reg.SetDword(UninstallKey, "NoRepair", 1);
            reg.SaveJournal(files);

            if (writeLog) File.WriteAllText(logPath, log.ToString(), Encoding.UTF8);
            if (guide.Length == 0) guide.AppendLine("Суулгах хэсэг сонгоогүй байна.");
            guide.AppendLine();
            guide.AppendLine("Бүх шалгалт энэ компьютер дээр явагдана; бичвэрийг хаашаа ч илгээхгүй.");
            return guide.ToString();
        }

        public string Uninstall()
        {
            var reg = new Reg(Opt.RegRoot);
            var log = new StringBuilder();
            var files = reg.Load("Files");
            reg.Undo(log);
            var self = Path.GetFullPath(Assembly.GetExecutingAssembly().Location);
            bool selfPending = RemoveFiles(files, self);
            if (selfPending)
            {
                // A running exe cannot delete itself: delete it after we exit, then remove
                // the folder only if it is empty (plain rmdir fails on anything left over).
                var psi = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 > nul & del /f /q \"" + self + "\" & rmdir \"" + Dir + "\"");
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                Process.Start(psi);
            }
            return log.ToString();
        }

        /// Delete the listed files (paths relative to Dir) and the directories that become
        /// empty, never anything outside Dir and never a file not in the list. Returns true
        /// if `skip` (the running exe) was listed and still has to be deleted after exit.
        bool RemoveFiles(IEnumerable<string> rels, string skip)
        {
            bool skipped = false;
            var fullDir = Path.GetFullPath(Dir).TrimEnd('\\') + "\\";
            var dirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var rel in rels)
            {
                var f = Path.GetFullPath(Path.Combine(Dir, rel));
                if (!f.StartsWith(fullDir, StringComparison.OrdinalIgnoreCase)) continue;
                if (skip != null && string.Equals(f, skip, StringComparison.OrdinalIgnoreCase)) { skipped = true; continue; }
                if (File.Exists(f)) File.Delete(f);
                for (var d = Path.GetDirectoryName(f); d != null && (d + "\\").StartsWith(fullDir, StringComparison.OrdinalIgnoreCase); d = Path.GetDirectoryName(d))
                    dirs.Add(d);
            }
            var ordered = new List<string>(dirs);
            ordered.Sort((a, b) => b.Length.CompareTo(a.Length)); // deepest first; the install folder last
            foreach (var d in ordered)
                if (Directory.Exists(d) && Directory.GetFileSystemEntries(d).Length == 0) Directory.Delete(d);
            return skipped;
        }

        void Open(string exe, string url)
        {
            if (Opt.NoBrowser || Opt.Silent) return;
            try
            {
                if (exe != null) Process.Start(exe, url);
                else Process.Start(url);
            }
            catch { /* the guide text still tells the user what to open */ }
        }
    }

    sealed class SetupForm : Form
    {
        readonly Installer inst;
        readonly Dictionary<Part, CheckBox> boxes = new Dictionary<Part, CheckBox>();
        readonly Panel page = new Panel();

        public SetupForm(Installer inst)
        {
            this.inst = inst;
            Text = Installer.Product + " — суулгах";
            Font = new Font("Segoe UI", 9.5f);
            ClientSize = new Size(600, 470);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch { }

            var title = new Label { Text = Installer.Product, Font = new Font("Segoe UI", 15f, FontStyle.Bold), AutoSize = true, Location = new Point(20, 16) };
            var sub = new Label { Text = "Монгол хэлний зөв бичих дүрмийн журамласан толь (2018)-ийн дагуу · бүрэн офлайн", AutoSize = true, ForeColor = Color.DimGray, Location = new Point(22, 52) };
            page.Location = new Point(20, 84);
            page.Size = new Size(560, 370);
            Controls.AddRange(new Control[] { title, sub, page });
            ShowChoices();
        }

        void ShowChoices()
        {
            page.Controls.Clear();
            var group = new GroupBox { Text = "Суулгах хэсгүүд", Location = new Point(0, 0), Size = new Size(560, 200) };
            int y = 26;
            foreach (var p in inst.Offered())
            {
                var why = inst.Unavailable(p);
                var cb = new CheckBox { Text = inst.Label(p), AutoSize = true, Location = new Point(16, y), Enabled = why == null, Checked = why == null };
                group.Controls.Add(cb);
                boxes[p] = cb;
                if (why != null)
                    group.Controls.Add(new Label { Text = "    " + why, AutoSize = true, ForeColor = Color.Gray, Location = new Point(34, y + 20) });
                y += why != null ? 42 : 30;
            }
            bool anything = inst.Installable().Count > 0;
            var noteText = "";
            if (inst.Cfg.IncludeBrowser)
                noteText += "«Туршилтын горим»: өргөтгөл хараахан дэлгүүрт нийтлэгдээгүй тул суулгагч таныг\r\n" +
                            "хөтлөх 3 алхмаар (Developer mode → Load unpacked) суулгана.\r\n\r\n";
            if (!anything)
                noteText += "Энэ хувилбарт суулгах хэсэг алга: Word/Outlook нэмэлт ажиллахын тулд байгууллагын\r\n" +
                            "HTTPS хаяг (addin_base_url) тохируулж суулгагчийг дахин бүтээх шаардлагатай.\r\n\r\n";
            noteText += "Нууцлал: бичвэрийг зөвхөн таны компьютер дээр шалгана, хаашаа ч илгээхгүй.\r\n" +
                        "Администраторын эрх шаардахгүй; «Apps & features»-ээс устгаж болно.";
            var note = new Label
            {
                Text = noteText,
                AutoSize = true, ForeColor = Color.DimGray, Location = new Point(2, 214), UseMnemonic = false
            };
            var install = new Button { Text = "Суулгах", Size = new Size(120, 34), Location = new Point(300, 330), Enabled = anything };
            var cancel = new Button { Text = "Болих", Size = new Size(120, 34), Location = new Point(436, 330) };
            install.Click += delegate { DoInstall(); };
            cancel.Click += delegate { Close(); };
            AcceptButton = install;
            CancelButton = cancel;
            page.Controls.AddRange(new Control[] { group, note, install, cancel });
        }

        void DoInstall()
        {
            var parts = new List<Part>();
            foreach (var kv in boxes) if (kv.Value.Enabled && kv.Value.Checked) parts.Add(kv.Key);
            Cursor = Cursors.WaitCursor;
            string guide;
            try { guide = inst.Install(parts); }
            catch (Exception e)
            {
                Cursor = Cursors.Default;
                MessageBox.Show(this, "Суулгах үед алдаа гарлаа:\r\n" + e.Message, Installer.Product, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            Cursor = Cursors.Default;
            page.Controls.Clear();
            var head = new Label { Text = "Суулгалаа. Дараах алхмуудыг гүйцэтгэнэ үү:", Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), AutoSize = true, Location = new Point(0, 0) };
            var text = new TextBox
            {
                Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Location = new Point(0, 30), Size = new Size(560, 290),
                Text = guide.Replace("\n", "\r\n").Replace("\r\r\n", "\r\n"), BackColor = SystemColors.Window
            };
            var close = new Button { Text = "Хаах", Size = new Size(120, 34), Location = new Point(436, 330) };
            close.Click += delegate { Close(); };
            AcceptButton = close;
            page.Controls.AddRange(new Control[] { head, text, close });
            if (inst.Cfg.IncludeBrowser)
            {
                var copy = new Button { Text = "Хавтсын замыг хуулах", Size = new Size(180, 34), Location = new Point(0, 330) };
                copy.Click += delegate { Clipboard.SetText(inst.ExtensionDir); copy.Text = "Хуулсан ✓"; };
                page.Controls.Add(copy);
            }
        }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            var opt = Options.Parse(args);
            var inst = new Installer(Config.Load(), opt);
            try
            {
                if (opt.Uninstall)
                {
                    if (!opt.Silent && MessageBox.Show(Installer.Product + "-ийг устгах уу?", Installer.Product, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
                        return 1;
                    inst.Uninstall();
                    if (!opt.Silent)
                        MessageBox.Show(inst.Cfg.IncludeBrowser
                            ? "Устгалаа. Туршилтын горимоор суулгасан өргөтгөлийг хөтчийн «Extensions» хуудаснаас «Remove» дарж хасна уу."
                            : "Устгалаа.", Installer.Product);
                    return 0;
                }
                if (opt.Silent)
                {
                    var parts = inst.Installable();
                    if (parts.Count == 0)
                    {
                        Console.Error.WriteLine("Nothing to install: configure addin_base_url (and/or include_browser_extension) and rebuild.");
                        return 3;
                    }
                    Console.WriteLine(inst.Install(parts));
                    return 0;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (opt.Screenshot != null)
                {
                    // Render the first page offscreen to a PNG (used by tests and docs; no window shown).
                    using (var f = new SetupForm(inst))
                    {
                        // Child controls only get handles once the form is shown: show it far
                        // outside every monitor, without a taskbar button, then capture.
                        f.StartPosition = FormStartPosition.Manual;
                        f.Location = new Point(-32000, -32000);
                        f.ShowInTaskbar = false;
                        f.Show();
                        Application.DoEvents();
                        using (var bmp = new Bitmap(f.Width, f.Height))
                        {
                            f.DrawToBitmap(bmp, new Rectangle(0, 0, f.Width, f.Height));
                            bmp.Save(opt.Screenshot, System.Drawing.Imaging.ImageFormat.Png);
                        }
                    }
                    return 0;
                }
                Application.Run(new SetupForm(inst));
                return 0;
            }
            catch (Exception e)
            {
                if (opt.Silent) Console.Error.WriteLine(e);
                else MessageBox.Show(e.Message, Installer.Product, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 2;
            }
        }
    }
}
