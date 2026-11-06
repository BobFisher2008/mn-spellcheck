// Per-user setup for the desktop add-in (no administrator rights):
//   MongolianSpellcheckDesktopSetup.exe              ask, then install from this folder
//   MongolianSpellcheckDesktopSetup.exe /uninstall   ask, then remove everything it wrote
//   add /silent for no UI. Exit codes: 0 ok, 1 error, 2 files in use (close Word/Outlook), 3 cancelled,
//   4 refused: a key or folder it would write belongs to another program (nothing changed).
//
// Writes only under HKCU:
//   Software\Classes\{ProgId}, Software\Classes\CLSID\{guid} (64- and 32-bit views, for both Office bitnesses)
//   Software\Microsoft\Office\{Word,Outlook}\Addins\MongolianSpellcheck.Desktop  (LoadBehavior=3: load at startup)
//   Software\Microsoft\Windows\CurrentVersion\Uninstall\MongolianSpellcheckDesktop (Settings > Apps entry)
// Files: %LOCALAPPDATA%\Programs\MongolianSpellcheckDesktop
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Монгол үг шалгагч — Word, Outlook (desktop) setup")]
[assembly: AssemblyVersion("0.1.0.0")]

namespace MongolianSpellcheck.Setup
{
    static class DesktopSetup
    {
        const string Product = "Монгол үг шалгагч (Word, Outlook)";
        const string AddinProgId = "MongolianSpellcheck.Desktop";
        const string AddinGuid = "{48488801-8FF1-40E2-B8F7-1AA1D49DB487}";
        const string AddinClass = "MongolianSpellcheck.Connect";
        const string PaneProgId = "MongolianSpellcheck.Pane";
        const string PaneGuid = "{E6CEB5DE-08BD-4E18-9D37-9EACE9A1A94B}";
        const string PaneClass = "MongolianSpellcheck.PaneControl";
        const string DllName = "MongolianSpellcheck.Desktop.dll";
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\MongolianSpellcheckDesktop";
        const string NetCategory = "{62C8FE65-4EBB-45E7-B440-6E39B2CDBF29}";
        static readonly string[] Hosts = { "Word", "Outlook" };
        static readonly string[] Payload = { DllName, @"x64\libhunspell.dll", @"x86\libhunspell.dll", "dict", "icons", "licenses" };

        static readonly string InstallDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "MongolianSpellcheckDesktop");
        static bool silent;

        // Safety rules (after the MnSpell name-collision incident): never take over or delete a key or
        // file another program owns. Our keys carry an owner marker; our files are listed in a manifest.
        const string Marker = "MnSpellDesktopOwner";
        const string MarkerValue = "MongolianSpellcheckDesktop";
        const string ManifestName = "installed-files.txt";
        const string FriendlyName = "Монгол үг шалгагч";
        enum Owner { Absent, Ours, Foreign }

        [STAThread]
        static int Main(string[] args)
        {
            silent = args.Any(a => a.Equals("/silent", StringComparison.OrdinalIgnoreCase));
            bool uninstall = args.Any(a => a.Equals("/uninstall", StringComparison.OrdinalIgnoreCase));
            try { return uninstall ? Uninstall() : Install(); }
            catch (IOException e) { Say("Файл ашиглагдаж байна. Word, Outlook-ыг хаагаад дахин оролдоно уу.\n\n" + e.Message, MessageBoxIcon.Warning); return 2; }
            catch (Exception e) { Say("Алдаа гарлаа:\n\n" + e, MessageBoxIcon.Error); return 1; }
        }

        static void Say(string text, MessageBoxIcon icon)
        {
            if (silent) Console.Error.WriteLine(text);
            else MessageBox.Show(text, Product, MessageBoxButtons.OK, icon);
        }

        static bool Ask(string text)
        {
            return silent || MessageBox.Show(text, Product, MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
        }

        static bool OfficeRunning { get { return Process.GetProcessesByName("WINWORD").Length > 0 || Process.GetProcessesByName("OUTLOOK").Length > 0; } }

        // ------------------------------------------------------------------ install
        static int Install()
        {
            var source = AppDomain.CurrentDomain.BaseDirectory;
            if (!File.Exists(Path.Combine(source, DllName))) { Say("Суулгах файлууд олдсонгүй: " + source, MessageBoxIcon.Error); return 1; }
            if (!Ask("Монгол үг шалгагчийг Word болон Outlook-д суулгах уу?\n\nЗөвхөн таны Windows хэрэглэгчид суулгана (админ эрх хэрэггүй). Бичвэр хаашаа ч илгээгдэхгүй.")) return 3;

            var foreign = OwnershipReport().Where(o => o.Value == Owner.Foreign).Select(o => o.Key).ToList();
            if (foreign.Count > 0)
            {
                Say("Өөр программ дараах тохиргоог ашиглаж байгаа тул суулгасангүй (юуг ч өөрчлөөгүй):\n\n" + string.Join("\n", foreign), MessageBoxIcon.Warning);
                return 4;
            }

            // files (recorded in a manifest so uninstall removes only what we put there)
            bool sameDir = Path.GetFullPath(source).TrimEnd('\\').Equals(InstallDir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
            if (!sameDir)
            {
                var before = ReadManifest();
                var copied = new List<string>();
                Directory.CreateDirectory(InstallDir);
                foreach (var item in Payload) Copy(Path.Combine(source, item), Path.Combine(InstallDir, item), copied);
                File.Copy(Assembly.GetExecutingAssembly().Location, Path.Combine(InstallDir, SetupName), true);
                copied.Add(SetupName);
                copied.Add(ManifestName);
                File.WriteAllLines(Path.Combine(InstallDir, ManifestName), copied, new System.Text.UTF8Encoding(false));
                // files of a previous version that this version no longer ships
                foreach (var old in before.Except(copied, StringComparer.OrdinalIgnoreCase)) TryDeleteFile(Path.Combine(InstallDir, old));
                RemoveEmptyDirs(InstallDir, false);
            }
            var dll = Path.Combine(InstallDir, DllName);
            var asm = AssemblyName.GetAssemblyName(dll);

            // COM classes, in both registry views so 32-bit and 64-bit Office both find them
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
                using (var hkcu = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, view))
                {
                    RegisterClass(hkcu, AddinProgId, AddinGuid, AddinClass, asm, dll);
                    RegisterClass(hkcu, PaneProgId, PaneGuid, PaneClass, asm, dll);
                }

            // Office: load at every start
            foreach (var host in Hosts)
                using (var k = Registry.CurrentUser.CreateSubKey(AddinsKey(host)))
                {
                    k.SetValue("FriendlyName", FriendlyName);
                    k.SetValue("Description", "Mongolian (Cyrillic) spellcheck - runs locally");
                    k.SetValue("LoadBehavior", 3, RegistryValueKind.DWord);
                    k.SetValue(Marker, MarkerValue);
                }

            // Settings > Apps entry
            using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                var setup = Path.Combine(InstallDir, SetupName);
                k.SetValue(Marker, MarkerValue);
                k.SetValue("DisplayName", Product);
                k.SetValue("DisplayVersion", asm.Version.ToString(3));
                k.SetValue("Publisher", "mn-spellcheck");
                k.SetValue("InstallLocation", InstallDir);
                k.SetValue("DisplayIcon", Path.Combine(InstallDir, "icons", "app.ico"));
                k.SetValue("UninstallString", "\"" + setup + "\" /uninstall");
                k.SetValue("QuietUninstallString", "\"" + setup + "\" /uninstall /silent");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)(DirSize(InstallDir) / 1024), RegistryValueKind.DWord);
            }

            Say("Суулгалаа.\n\nWord: Нүүр (Home) таб → «Монгол» → «Үг шалгах».\nOutlook: шинэ захидал → Мессеж (Message) таб → «Үг шалгах»." +
                (OfficeRunning ? "\n\nWord/Outlook нээлттэй байна: хаагаад дахин нээхэд товч гарч ирнэ." : ""), MessageBoxIcon.Information);
            return 0;
        }

        static void RegisterClass(RegistryKey hkcu, string progId, string guid, string className, AssemblyName asm, string dll)
        {
            using (var p = hkcu.CreateSubKey(@"Software\Classes\" + progId))
            {
                p.SetValue("", className);
                using (var c = p.CreateSubKey("CLSID")) c.SetValue("", guid);
            }
            using (var c = hkcu.CreateSubKey(@"Software\Classes\CLSID\" + guid))
            {
                c.SetValue("", className);
                using (var k = c.CreateSubKey("ProgId")) k.SetValue("", progId);
                using (var k = c.CreateSubKey(@"Implemented Categories\" + NetCategory)) { }
                using (var inproc = c.CreateSubKey("InprocServer32"))
                {
                    inproc.SetValue("", "mscoree.dll");
                    inproc.SetValue("ThreadingModel", "Both");
                    SetClrValues(inproc, className, asm, dll);
                    using (var v = inproc.CreateSubKey(asm.Version.ToString())) SetClrValues(v, className, asm, dll);
                }
            }
        }

        static void SetClrValues(RegistryKey k, string className, AssemblyName asm, string dll)
        {
            k.SetValue("Class", className);
            k.SetValue("Assembly", asm.FullName);
            k.SetValue("RuntimeVersion", "v4.0.30319");
            k.SetValue("CodeBase", new Uri(dll).AbsoluteUri);
        }

        const string SetupName = "MongolianSpellcheckDesktopSetup.exe";
        static string AddinsKey(string host) { return @"Software\Microsoft\Office\" + host + @"\Addins\" + AddinProgId; }

        static void Copy(string from, string to, List<string> copied)
        {
            if (Directory.Exists(from))
            {
                Directory.CreateDirectory(to);
                foreach (var f in Directory.GetFiles(from)) Copy(f, Path.Combine(to, Path.GetFileName(f)), copied);
                foreach (var d in Directory.GetDirectories(from)) Copy(d, Path.Combine(to, Path.GetFileName(d)), copied);
                return;
            }
            Directory.CreateDirectory(Path.GetDirectoryName(to));
            File.Copy(from, to, true);
            copied.Add(to.Substring(InstallDir.Length).TrimStart('\\'));
        }

        static List<string> ReadManifest()
        {
            var p = Path.Combine(InstallDir, ManifestName);
            return File.Exists(p) ? File.ReadAllLines(p).Select(l => l.Trim()).Where(l => l.Length > 0 && !l.Contains("..") && !Path.IsPathRooted(l)).ToList() : new List<string>();
        }

        static void TryDeleteFile(string path) { try { if (File.Exists(path)) File.Delete(path); } catch (IOException) { throw; } catch { } }

        /// <summary>Remove empty directories bottom-up (never a non-empty one).</summary>
        static void RemoveEmptyDirs(string dir, bool includeRoot)
        {
            if (!Directory.Exists(dir)) return;
            foreach (var d in Directory.GetDirectories(dir)) RemoveEmptyDirs(d, true);
            if (includeRoot && !Directory.EnumerateFileSystemEntries(dir).Any()) try { Directory.Delete(dir, false); } catch { }
        }

        // ------------------------------------------------------------------ ownership checks
        static Owner KeyOwner(RegistryKey root, string path, Func<RegistryKey, bool> isOurs)
        {
            using (var k = root.OpenSubKey(path))
                return k == null ? Owner.Absent : (isOurs(k) ? Owner.Ours : Owner.Foreign);
        }

        static bool Same(object a, string b) { return string.Equals(a as string, b, StringComparison.OrdinalIgnoreCase); }

        static bool IsOurAddinsKey(RegistryKey k) { return Same(k.GetValue(Marker), MarkerValue) || Same(k.GetValue("FriendlyName"), FriendlyName); }
        static bool IsOurUninstallKey(RegistryKey k) { return Same(k.GetValue(Marker), MarkerValue) || Same((k.GetValue("InstallLocation") as string ?? "").TrimEnd('\\'), InstallDir); }

        static Func<RegistryKey, bool> ProgIdIs(string guid) { return k => { using (var c = k.OpenSubKey("CLSID")) return c != null && Same(c.GetValue(""), guid); }; }
        static Func<RegistryKey, bool> ClsidIs(string className) { return k => { using (var i = k.OpenSubKey("InprocServer32")) return i != null && Same(i.GetValue("Class"), className); }; }

        /// <summary>Every key/folder we write, with who owns it now.</summary>
        static Dictionary<string, Owner> OwnershipReport()
        {
            var r = new Dictionary<string, Owner>();
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
                using (var hkcu = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, view))
                {
                    var tag = view == RegistryView.Registry32 ? " (32-bit)" : "";
                    r[@"HKCU\Software\Classes\" + AddinProgId + tag] = KeyOwner(hkcu, @"Software\Classes\" + AddinProgId, ProgIdIs(AddinGuid));
                    r[@"HKCU\Software\Classes\" + PaneProgId + tag] = KeyOwner(hkcu, @"Software\Classes\" + PaneProgId, ProgIdIs(PaneGuid));
                    r[@"HKCU\Software\Classes\CLSID\" + AddinGuid + tag] = KeyOwner(hkcu, @"Software\Classes\CLSID\" + AddinGuid, ClsidIs(AddinClass));
                    r[@"HKCU\Software\Classes\CLSID\" + PaneGuid + tag] = KeyOwner(hkcu, @"Software\Classes\CLSID\" + PaneGuid, ClsidIs(PaneClass));
                }
            foreach (var host in Hosts) r[@"HKCU\" + AddinsKey(host)] = KeyOwner(Registry.CurrentUser, AddinsKey(host), IsOurAddinsKey);
            r[@"HKCU\" + UninstallKey] = KeyOwner(Registry.CurrentUser, UninstallKey, IsOurUninstallKey);
            bool dirUsed = Directory.Exists(InstallDir) && Directory.EnumerateFileSystemEntries(InstallDir).Any();
            r[InstallDir] = !dirUsed ? Owner.Absent
                : (File.Exists(Path.Combine(InstallDir, ManifestName)) || File.Exists(Path.Combine(InstallDir, DllName)) ? Owner.Ours : Owner.Foreign);
            return r;
        }

        static long DirSize(string dir) { return Directory.GetFiles(dir, "*", SearchOption.AllDirectories).Sum(f => new FileInfo(f).Length); }

        // ------------------------------------------------------------------ uninstall
        static int Uninstall()
        {
            if (!Ask("Монгол үг шалгагчийг Word, Outlook-оос устгах уу?")) return 3;
            var owners = OwnershipReport();
            var skipped = owners.Where(o => o.Value == Owner.Foreign).Select(o => o.Key).ToList();

            // Registry: delete only keys that are verifiably ours.
            foreach (var host in Hosts)
                if (owners[@"HKCU\" + AddinsKey(host)] == Owner.Ours) Registry.CurrentUser.DeleteSubKeyTree(AddinsKey(host), false);
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
                using (var hkcu = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, view))
                {
                    var tag = view == RegistryView.Registry32 ? " (32-bit)" : "";
                    foreach (var key in new[] { @"Software\Classes\" + AddinProgId, @"Software\Classes\" + PaneProgId, @"Software\Classes\CLSID\" + AddinGuid, @"Software\Classes\CLSID\" + PaneGuid })
                        if (owners[@"HKCU\" + key + tag] == Owner.Ours) hkcu.DeleteSubKeyTree(key, false);
                }
            if (owners[@"HKCU\" + UninstallKey] == Owner.Ours) Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);

            // Files: only those listed in our manifest (older trial installs without one: our known payload names).
            if (owners[InstallDir] == Owner.Ours)
            {
                var self = Path.GetFullPath(Assembly.GetExecutingAssembly().Location);
                var selfInside = self.StartsWith(InstallDir + "\\", StringComparison.OrdinalIgnoreCase);
                var files = ReadManifest();
                if (files.Count == 0) files = Payload.SelectMany(p => Directory.Exists(Path.Combine(InstallDir, p))
                        ? Directory.GetFiles(Path.Combine(InstallDir, p), "*", SearchOption.AllDirectories).Select(f => f.Substring(InstallDir.Length + 1))
                        : new[] { p }).Concat(new[] { SetupName }).ToList();
                foreach (var rel in files)
                {
                    var full = Path.GetFullPath(Path.Combine(InstallDir, rel));
                    if (!full.StartsWith(InstallDir + "\\", StringComparison.OrdinalIgnoreCase)) continue; // never outside our folder
                    if (selfInside && full.Equals(self, StringComparison.OrdinalIgnoreCase)) continue;
                    TryDeleteFile(full);
                }
                RemoveEmptyDirs(InstallDir, !selfInside);
                if (selfInside) // a running exe can't delete itself: a detached cmd removes it and then the folder, only if empty (no /s)
                    Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & del /f /q \"" + self + "\" & rmdir \"" + InstallDir + "\"") { CreateNoWindow = true, UseShellExecute = false });
            }
            Say("Устгалаа." + (OfficeRunning ? " Word/Outlook-ыг хаагаад дахин нээхэд товч алга болно." : "") +
                (skipped.Count > 0 ? "\n\nӨөр программынх тул хөндөөгүй:\n" + string.Join("\n", skipped) : ""), MessageBoxIcon.Information);
            return 0;
        }
    }
}
