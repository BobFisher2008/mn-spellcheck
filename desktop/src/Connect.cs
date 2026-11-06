// The COM add-in Word and classic Outlook load at every start (HKCU ...\Office\<host>\Addins,
// LoadBehavior=3). It adds «Монгол → Үг шалгах» to the ribbon and opens a side panel that lists
// misspelled words with suggestions. Works with any mail account type, including POP3/IMAP.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace MongolianSpellcheck
{
    [ComVisible(true)]
    [Guid(Connect.ClassGuid)]
    [ProgId(Connect.ProgIdName)]
    [ClassInterface(ClassInterfaceType.AutoDispatch)]
    public class Connect : IDTExtensibility2, IRibbonExtensibility, ICustomTaskPaneConsumer
    {
        public const string ClassGuid = "48488801-8FF1-40E2-B8F7-1AA1D49DB487";
        public const string ProgIdName = "MongolianSpellcheck.Desktop";

        dynamic app;
        bool outlook;
        dynamic ctpFactory;
        object icon;
        readonly List<PaneEntry> panes = new List<PaneEntry>();
        // Calls through COMAddIns(...).Object from another process arrive on an RPC thread (the
        // .NET wrapper is free-threaded); UI work must run on the host's main thread.
        Control ui;

        T OnUi<T>(Func<T> f) { return ui != null && ui.InvokeRequired ? (T)ui.Invoke(f) : f(); }

        sealed class PaneEntry { public object Window; public string Key; public dynamic Ctp; public PaneControl Control; }

        // ------------------------------------------------------------------ IDTExtensibility2
        public void OnConnection(object Application, ext_ConnectMode ConnectMode, object AddInInst, ref Array custom)
        {
            try
            {
                app = Application;
                string name = app.Name;
                outlook = name.IndexOf("Outlook", StringComparison.OrdinalIgnoreCase) >= 0;
                ui = new Control();
                ui.CreateControl();
                IntPtr unused = ui.Handle; // bind the invoker to this (main) thread
                ((dynamic)AddInInst).Object = this; // automation entry point (tests, diagnostics)
                Log.Write("connected: " + name + " " + (string)app.Version + ", mode " + ConnectMode + ", " + (Environment.Is64BitProcess ? "x64" : "x86"));
                if (ConnectMode == ext_ConnectMode.ext_cm_AfterStartup) EngineHost.WarmUp();
            }
            catch (Exception e) { Log.Error("OnConnection", e); }
        }

        public void OnStartupComplete(ref Array custom) { EngineHost.WarmUp(); }
        public void OnAddInsUpdate(ref Array custom) { }
        public void OnBeginShutdown(ref Array custom) { }
        public void OnDisconnection(ext_DisconnectMode RemoveMode, ref Array custom)
        {
            panes.Clear();
            ctpFactory = null;
            app = null;
        }

        // ------------------------------------------------------------------ ribbon
        public string GetCustomUI(string RibbonID)
        {
            string tab;
            if (!outlook) tab = "TabHome";
            else if (RibbonID == "Microsoft.Outlook.Mail.Compose") tab = "TabNewMailMessage";
            else if (RibbonID == "Microsoft.Outlook.Explorer") tab = "TabMail"; // inline replies in the reading pane
            else return "";
            return "<customUI xmlns=\"http://schemas.microsoft.com/office/2009/07/customui\"><ribbon><tabs>" +
                   "<tab idMso=\"" + tab + "\"><group id=\"MnSpellGroup\" label=\"Монгол\">" +
                   "<button id=\"MnSpellCheck\" label=\"Үг шалгах\" size=\"large\" getImage=\"GetImage\" onAction=\"OnCheck\"" +
                   " screentip=\"Монгол үг шалгах (Check Mongolian)\"" +
                   " supertip=\"Монгол үгийн алдааг олж, засах санал өгнө. Бүх шалгалт энэ компьютер дээр явагдана.\"/>" +
                   "</group></tab></tabs></ribbon></customUI>";
        }

        public void OnCheck(object control)
        {
            try { ShowAndCheck(((dynamic)control).Context); }
            catch (Exception e)
            {
                Log.Error("OnCheck", e);
                MessageBox.Show("Монгол үг шалгагч: " + e.Message, "Монгол үг шалгагч", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        public object GetImage(object control)
        {
            try
            {
                if (icon == null)
                    using (var img = Image.FromFile(Path.Combine(EngineHost.InstallDir, "icons", "icon32.png")))
                        icon = PictureConverter.ToPicture(new Bitmap(img));
                return icon;
            }
            catch (Exception e) { Log.Error("GetImage", e); return null; }
        }

        // ------------------------------------------------------------------ task panes
        public void CTPFactoryAvailable(object CTPFactoryInst) { ctpFactory = CTPFactoryInst; }

        PaneControl ShowAndCheck(object window)
        {
            if (window == null) return null;
            var entry = FindPane(window);
            if (entry == null)
            {
                if (ctpFactory == null) throw new InvalidOperationException("Office task pane factory is not available.");
                dynamic ctp = ctpFactory.CreateCTP(PaneControl.ProgIdName, "Монгол үг шалгагч", window);
                ctp.Width = 360;
                var control = (PaneControl)ctp.ContentControl;
                control.Bind(MakeTarget(window));
                entry = new PaneEntry { Window = window, Key = KeyOf(window), Ctp = ctp, Control = control };
                panes.Add(entry);
            }
            entry.Ctp.Visible = true;
            entry.Control.RunCheck();
            return entry.Control;
        }

        PaneEntry FindPane(object window)
        {
            var key = KeyOf(window);
            for (int i = panes.Count - 1; i >= 0; i--)
            {
                var p = panes[i];
                try { bool _ = p.Ctp.Visible; } catch { panes.RemoveAt(i); continue; } // window was closed
                if (ReferenceEquals(p.Window, window) || (key != null && p.Key == key)) return p;
            }
            return null;
        }

        string KeyOf(object window)
        {
            if (outlook) return null; // Outlook keeps one object per inspector/explorer
            try { return "hwnd:" + (int)((dynamic)window).Hwnd; } catch { return null; }
        }

        ITarget MakeTarget(object window)
        {
            if (!outlook) return new WordTarget(window);
            int cls = ((dynamic)window).Class;
            if (cls == 35) return new OutlookInspectorTarget(window); // olInspector
            return new OutlookInlineTarget(window);                    // olExplorer: inline reply
        }

        object ActiveWindow()
        {
            if (!outlook) return app.ActiveWindow;
            object insp = app.ActiveInspector();
            return insp ?? (object)app.ActiveExplorer();
        }

        // ------------------------------------------------------------------ automation (COMAddIns(ProgId).Object)
        public string Info()
        {
            return "host=" + (string)app.Name + " " + (string)app.Version + "; bits=" + (Environment.Is64BitProcess ? 64 : 32) +
                   "; ready=" + EngineHost.IsReady + "; error=" + (EngineHost.LoadError == null ? "" : EngineHost.LoadError.Message) + "; dir=" + EngineHost.InstallDir;
        }

        public string CheckActive()
        {
            EngineHost.WarmUp();
            while (!EngineHost.IsReady) System.Threading.Thread.Sleep(50); // caller's thread, not the UI thread
            return OnUi(() =>
            {
                var pane = ShowAndCheck(ActiveWindow());
                return pane == null ? "no window" : pane.FindingsText();
            });
        }

        public string ApplyActive(int index, string replacement)
        {
            return OnUi(() =>
            {
                var e = FindPane(ActiveWindow());
                return e == null ? "no pane" : e.Control.ApplyFinding(index, replacement);
            });
        }

        /// <summary>Same as clicking a suggestion button, for tests: then re-lists.</summary>
        public string PaneText() { return OnUi(() => { var e = FindPane(ActiveWindow()); return e == null ? "no pane" : e.Control.FindingsText(); }); }
    }

    sealed class WordTarget : ITarget
    {
        readonly dynamic window;
        public WordTarget(object w) { window = w; }
        public dynamic Document { get { return window.Document; } }
        public dynamic Selection { get { return window.Selection; } }
        public int ScopeEnd(dynamic doc) { return doc.Content.End; }
        public string Subject { get { return null; } set { } }
        public bool IsAlive { get { try { object _ = window.Caption; return true; } catch { return false; } } }
    }

    static class OutlookScope
    {
        /// <summary>Check only what the user wrote: stop at the quoted original of a reply/forward.</summary>
        public static int End(dynamic doc)
        {
            int end = doc.Content.End;
            try
            {
                dynamic bms = doc.Bookmarks;
                bool prev = bms.ShowHidden;
                bms.ShowHidden = true;
                try { if (bms.Exists("_MailOriginal")) end = Math.Min(end, (int)bms.Item("_MailOriginal").Range.Start); }
                finally { bms.ShowHidden = prev; }
            }
            catch (Exception e) { Log.Error("_MailOriginal", e); }
            return end;
        }
    }

    sealed class OutlookInspectorTarget : ITarget
    {
        readonly dynamic inspector;
        public OutlookInspectorTarget(object i) { inspector = i; }
        public dynamic Document { get { try { return (int)inspector.EditorType == 4 ? inspector.WordEditor : null; } catch { return null; } } } // olEditorWord
        public dynamic Selection { get { dynamic d = Document; return d == null ? null : d.Windows.Item(1).Selection; } }
        public int ScopeEnd(dynamic doc) { return OutlookScope.End(doc); }
        public string Subject
        {
            get { try { dynamic item = inspector.CurrentItem; return (int)item.Class == 43 ? (string)item.Subject : null; } catch { return null; } } // olMail
            set { inspector.CurrentItem.Subject = value; }
        }
        public bool IsAlive { get { try { object _ = inspector.Caption; return true; } catch { return false; } } }
    }

    sealed class OutlookInlineTarget : ITarget
    {
        readonly dynamic explorer;
        public OutlookInlineTarget(object e) { explorer = e; }
        public dynamic Document { get { try { return explorer.ActiveInlineResponseWordEditor; } catch { return null; } } }
        public dynamic Selection { get { dynamic d = Document; return d == null ? null : d.Windows.Item(1).Selection; } }
        public int ScopeEnd(dynamic doc) { return OutlookScope.End(doc); }
        public string Subject
        {
            get { try { dynamic item = explorer.ActiveInlineResponse; return item == null ? null : (string)item.Subject; } catch { return null; } }
            set { explorer.ActiveInlineResponse.Subject = value; }
        }
        public bool IsAlive { get { try { object _ = explorer.Caption; return true; } catch { return false; } } }
    }

    /// <summary>Converts a bitmap to the IPictureDisp the ribbon's getImage callback expects.</summary>
    sealed class PictureConverter : AxHost
    {
        PictureConverter() : base(string.Empty) { }
        public static object ToPicture(Image img) { return GetIPictureDispFromPicture(img); }
    }
}
