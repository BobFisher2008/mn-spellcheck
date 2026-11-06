// Thin P/Invoke wrapper over the native Hunspell 1.7.3 C API (libhunspell.dll, built from
// desktop/vendor/hunspell-1.7.3 by build/build-desktop.mjs). Same Hunspell commit as the
// WebAssembly engine used by the browser extension and the Office web add-in.
//
// Strings cross the boundary as NUL-terminated UTF-8 (the dictionary is "SET UTF-8").
// File paths use the "\\?\" prefix so Hunspell opens them with _wfopen (non-ASCII paths,
// e.g. a Cyrillic Windows user name, work).
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace MongolianSpellcheck
{
    public sealed class Hunspell : IDisposable
    {
        const string Dll = "libhunspell.dll";

        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr Hunspell_create(byte[] affpath, byte[] dpath);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern void Hunspell_destroy(IntPtr h);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern int Hunspell_add_dic(IntPtr h, byte[] dpath);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern int Hunspell_spell(IntPtr h, byte[] word);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern int Hunspell_suggest(IntPtr h, out IntPtr slst, byte[] word);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern void Hunspell_free_list(IntPtr h, ref IntPtr slst, int n);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern int Hunspell_add(IntPtr h, byte[] word);
        [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] static extern int Hunspell_remove(IntPtr h, byte[] word);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryW(string path);

        static bool nativeLoaded;

        /// <summary>Load libhunspell.dll for this process' bitness from &lt;baseDir&gt;\x64 or \x86.</summary>
        public static void LoadNative(string baseDir)
        {
            if (nativeLoaded) return;
            var path = Path.Combine(baseDir, Environment.Is64BitProcess ? "x64" : "x86", Dll);
            if (LoadLibraryW(path) == IntPtr.Zero)
                throw new DllNotFoundException("Cannot load " + path + " (Win32 error " + Marshal.GetLastWin32Error() + ")");
            nativeLoaded = true;
        }

        IntPtr handle;

        public Hunspell(string affPath, string dicPath, IEnumerable<string> extraDics)
        {
            if (!File.Exists(affPath)) throw new FileNotFoundException("Dictionary .aff not found", affPath);
            if (!File.Exists(dicPath)) throw new FileNotFoundException("Dictionary .dic not found", dicPath);
            handle = Hunspell_create(PathArg(affPath), PathArg(dicPath));
            if (handle == IntPtr.Zero) throw new InvalidOperationException("Hunspell_create failed");
            foreach (var extra in extraDics)
                if (File.Exists(extra) && Hunspell_add_dic(handle, PathArg(extra)) != 0)
                    throw new InvalidOperationException("Failed to merge " + extra);
            // Same sanity check as src/engine/hunspell.ts: a dictionary that failed to parse accepts nothing.
            if (!Spell("монгол")) throw new InvalidOperationException("Dictionary did not load (sanity word rejected)");
        }

        static byte[] PathArg(string path) => Utf8(@"\\?\" + Path.GetFullPath(path));

        static byte[] Utf8(string s)
        {
            var n = Encoding.UTF8.GetByteCount(s);
            var b = new byte[n + 1];
            Encoding.UTF8.GetBytes(s, 0, s.Length, b, 0);
            return b;
        }

        static string FromUtf8(IntPtr p)
        {
            if (p == IntPtr.Zero) return "";
            int len = 0;
            while (Marshal.ReadByte(p, len) != 0) len++;
            var buf = new byte[len];
            Marshal.Copy(p, buf, 0, len);
            return Encoding.UTF8.GetString(buf);
        }

        void Alive() { if (handle == IntPtr.Zero) throw new ObjectDisposedException("Hunspell"); }

        public bool Spell(string word) { Alive(); return Hunspell_spell(handle, Utf8(word)) != 0; }

        public List<string> Suggest(string word)
        {
            Alive();
            var result = new List<string>();
            IntPtr list;
            int n = Hunspell_suggest(handle, out list, Utf8(word));
            try
            {
                for (int i = 0; i < n; i++) result.Add(FromUtf8(Marshal.ReadIntPtr(list, i * IntPtr.Size)));
            }
            finally
            {
                if (n > 0 && list != IntPtr.Zero) Hunspell_free_list(handle, ref list, n);
            }
            return result;
        }

        public void Add(string word) { Alive(); Hunspell_add(handle, Utf8(word)); }
        public void Remove(string word) { Alive(); Hunspell_remove(handle, Utf8(word)); }

        public void Dispose()
        {
            if (handle != IntPtr.Zero) { Hunspell_destroy(handle); handle = IntPtr.Zero; }
        }
    }
}
