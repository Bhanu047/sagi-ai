// What Sagi may do on this Windows PC: find, read, open, create, move and delete files, and use email.
// The page always decides whether to ask the owner first. This file adds limits that the page cannot remove:
// system folders, hidden folders and app data are off limits, programs cannot be created or started from a path,
// and deleting only ever moves things to the Recycle Bin.
// start.ps1 compiles it with Windows' own C# compiler, so it uses C# 5 only.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Mail;
using System.Net.Security;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32;

public static partial class SagiAct {
  static string data; // where the email list is kept
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);

  // Kinds of files that are safe to open, and kinds Sagi may create.
  static readonly HashSet<string> Openable = Set("pdf docx xlsx pptx doc xls ppt odt ods odp rtf txt md csv tsv json log epub png jpg jpeg webp gif bmp heic tif tiff svg mp3 wav m4a flac ogg mp4 mov mkv avi webm zip");
  static readonly HashSet<string> Creatable = Set("txt md csv docx json");
  static HashSet<string> Set(string s) { return new HashSet<string>(s.Split(' '), StringComparer.OrdinalIgnoreCase); }
  static string Ext(string p) { return Path.GetExtension(p).TrimStart('.'); }

  public static byte[] Do(string op, string body, string folder) {
    data = folder;
    Dictionary<string, object> a = Json.Deserialize<Dictionary<string, object>>(body) ?? new Dictionary<string, object>();
    switch (op) {
      case "look": return Out(Look(Resolve(S(a, "path"))));
      case "find": return Out(Find(S(a, "words"), S(a, "folder")));
      case "read": return Read(Resolve(S(a, "path")));
      case "open": return Open(Resolve(S(a, "path")));
      case "web": return Web(S(a, "url"), S(a, "browser"));
      case "page": return WebPage(S(a, "url"));
      case "render": return Render(S(a, "url"));
      case "write": return Write(Resolve(S(a, "path")), Convert.FromBase64String(S(a, "data")), S(a, "replace") == "True");
      case "move": return Move(Resolve(S(a, "path")), Resolve(S(a, "to")));
      case "trash": { string p = Resolve(S(a, "path")); Own(p); Bin(p); return Ok(p); }
      case "accounts": return Out(Accounts().Select(x => new { n = x.n, email = x.email, kind = x.kind }).ToArray());
      case "mailadd": return MailAdd(a);
      case "maildel": return MailDel(S(a, "email"));
      case "mail": return MailList(a);
      case "mailread": return MailGet(a, "BODY.PEEK[]<0.3000000>");
      case "mailhead": return MailGet(a, "BODY.PEEK[HEADER]");
      case "mailtrash": return MailTrash(a);
      case "mailsend": return MailSend(a);
      case "calhas": return Out(new { ok = File.Exists(CalFile) });
      case "caladd": return CalAdd(S(a, "url"));
      case "caldel": File.Delete(CalFile); return Out(new { ok = true });
      case "cal": return CalGet(CalUrl());
      case "homehas": return Out(new { ok = File.Exists(HomeFile) });
      case "homeadd": return HomeAdd(S(a, "url"), S(a, "password").Trim());
      case "homedel": File.Delete(HomeFile); return Out(new { ok = true });
      case "home": { string[] h = HomeOpen(); return Utf8.GetBytes(HomeCall(h[0], h[1], "/api/states", "")); }
      case "homedo": return HomeDo(S(a, "name"), S(a, "kind"), N(a, "count", 0, 1000));
      case "screen": return Screenshot();
      case "tree": return Out(Tree(Resolve(S(a, "path"))));
      case "song": return Out(new { items = Songs(S(a, "words")) });
      case "captions": return Captions(S(a, "url"));
      case "savepic": return SavePicture(S(a, "url"), S(a, "name"));
      case "sound": return Out(new { level = Sound() });
      case "window": return Window(S(a, "name"), S(a, "kind"));
      case "stats": return Out(Stats());
      case "space": { DriveInfo d = new DriveInfo(Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile))); return Out(new { free = d.AvailableFreeSpace, all = d.TotalSize }); }
      case "meeting": return Meeting(S(a, "kind"));
      case "desk": return Desk();
      case "icons": return Icons(S(a, "name"));
      case "deckkey": return PressKey(S(a, "name"));
      case "type": return TypeText(S(a, "words"), S(a, "name"), S(a, "kind"));
      case "target": return Out(new { title = Title(Target(S(a, "name"))) });
      case "settings": return Settings(S(a, "name"));
      case "control": return Control(S(a, "kind"), N(a, "count", 0, 101));
      case "press": return PressKeys(S(a, "kind"), S(a, "name"), N(a, "count", 1, 30));
      case "mouse": return MouseDo(S(a, "kind"), N(a, "count", 1, 20));
      case "closeall": return CloseAll(S(a, "name"), S(a, "words"));
      case "switch": return Switch(S(a, "kind"), S(a, "path"));
      case "appvol": return AppVolume(S(a, "name"), S(a, "kind"), N(a, "count", 0, 101) - 1);
    }
    throw new Exception("Sagi does not know how to do that.");
  }

  static string S(Dictionary<string, object> a, string k) { object v; return a.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : ""; }
  static int N(Dictionary<string, object> a, string k, int def, int max) { int n; return int.TryParse(S(a, k), out n) && n > 0 ? Math.Min(n, max) : def; }
  static byte[] Out(object o) { return Utf8.GetBytes(Json.Serialize(o)); }
  static byte[] Ok(string path) { return Out(new { ok = true, path = Show(path) }); }
  static string Show(string p) { return p.Replace('\\', '/'); }

  // ---- files

  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sec, uint how, uint flags, IntPtr t);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern uint GetFinalPathNameByHandleW(IntPtr h, StringBuilder s, uint n, uint flags);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
  // How this computer is doing: processor use since the last look, memory, and the battery. Nothing leaves the PC.
  [StructLayout(LayoutKind.Sequential)] struct MemStat { public uint len, load; public ulong total, avail, pt, pa, vt, va, ve; }
  [DllImport("kernel32")] static extern bool GlobalMemoryStatusEx(ref MemStat m);
  [DllImport("kernel32")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
  [StructLayout(LayoutKind.Sequential)] struct Power { public byte ac, flag, pct, sys; public int life, full; }
  [DllImport("kernel32")] static extern bool GetSystemPowerStatus(out Power p);
  [DllImport("kernel32")] static extern ulong GetTickCount64();
  static long cpuIdle, cpuAll;
  static object Stats() {
    int cpu = -1; long i, k, u;
    if (GetSystemTimes(out i, out k, out u)) { long all = k + u; if (cpuAll > 0 && all > cpuAll) cpu = (int)Math.Round(100.0 * (1 - (double)(i - cpuIdle) / (all - cpuAll))); cpuIdle = i; cpuAll = all; }
    MemStat m = new MemStat(); m.len = (uint)Marshal.SizeOf(typeof(MemStat)); long mem = -1, memAll = -1;
    if (GlobalMemoryStatusEx(ref m)) { memAll = (long)m.total; mem = (long)(m.total - m.avail); }
    Power p; int bat = -1; bool plug = false;
    if (GetSystemPowerStatus(out p) && p.pct <= 100 && (p.flag & 128) == 0) { bat = p.pct; plug = p.ac == 1; }
    return new { cpu = Math.Max(-1, Math.Min(100, cpu)), mem = mem, memAll = memAll, bat = bat, plug = plug, up = (long)(GetTickCount64() / 1000) };
  }

  static string Home { get { return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile); } }
  static string Known(string name) {
    switch (name.ToLowerInvariant()) {
      case "desktop": return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
      case "documents": case "my documents": return Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      case "pictures": case "photos": return Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
      case "music": return Environment.GetFolderPath(Environment.SpecialFolder.MyMusic);
      case "videos": return Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
      case "downloads": case "download":
        using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders")) {
          string v = k == null ? null : k.GetValue("{374DE290-123F-4565-9164-39C4925E467B}") as string;
          return string.IsNullOrEmpty(v) ? Path.Combine(Home, "Downloads") : Environment.ExpandEnvironmentVariables(v);
        }
    }
    return null;
  }
  static readonly string[] Main = { "Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos" };

  // Follows links and short names to the real place, so a link cannot lead into a protected folder.
  static string Real(string p) {
    string rest = "";
    string at = p;
    while (!File.Exists(at) && !Directory.Exists(at)) {
      string up = Path.GetDirectoryName(at);
      if (string.IsNullOrEmpty(up)) throw new Exception("I could not find that drive or folder.");
      rest = rest == "" ? Path.GetFileName(at) : Path.Combine(Path.GetFileName(at), rest);
      at = up;
    }
    IntPtr h = CreateFileW(at, 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero);
    if (h == new IntPtr(-1)) throw new Exception("Windows does not let me use that place.");
    StringBuilder s = new StringBuilder(4096);
    uint n = GetFinalPathNameByHandleW(h, s, 4096, 0);
    CloseHandle(h);
    if (n == 0 || n >= 4096) throw new Exception("Windows does not let me use that place.");
    string r = s.ToString();
    if (r.StartsWith(@"\\?\UNC\", StringComparison.OrdinalIgnoreCase)) throw new Exception("Sagi does not use network folders.");
    if (r.StartsWith(@"\\?\")) r = r.Substring(4);
    return rest == "" ? r : Path.Combine(r, rest);
  }

  static bool Inside(string p, string folder) {
    if (string.IsNullOrEmpty(folder)) return false;
    folder = folder.TrimEnd('\\');
    return p.Equals(folder, StringComparison.OrdinalIgnoreCase) || p.StartsWith(folder + "\\", StringComparison.OrdinalIgnoreCase);
  }
  static bool Protected(string p) {
    foreach (Environment.SpecialFolder f in new[] { Environment.SpecialFolder.Windows, Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.CommonApplicationData })
      if (Inside(p, Environment.GetFolderPath(f))) return true;
    if (Inside(p, data)) return true;
    foreach (string c in p.Split('\\'))
      if (c.StartsWith(".") || c.StartsWith("$") || c.Equals("AppData", StringComparison.OrdinalIgnoreCase) || c.Equals("System Volume Information", StringComparison.OrdinalIgnoreCase)) return true;
    return false;
  }

  static string Resolve(string p) {
    p = p.Trim().Trim('"').Replace('/', '\\');
    if (p == "") throw new Exception("No file or folder was given.");
    if (p.StartsWith(@"\\")) throw new Exception("Sagi does not use network folders.");
    if (p == "~" || p.StartsWith(@"~\")) p = p.Substring(1).TrimStart('\\');
    if (!Regex.IsMatch(p, @"^[A-Za-z]:\\")) {
      p = p.TrimStart('\\');
      string first = p.Split('\\')[0], known = Known(first);
      p = known != null ? known + p.Substring(first.Length) : Path.Combine(Home, p);
    }
    if (p.IndexOf(':', 2) >= 0 || p.IndexOfAny(Path.GetInvalidPathChars()) >= 0 || p.IndexOfAny(new[] { '*', '?' }) >= 0) throw new Exception("That file name has a character that is not allowed.");
    p = Real(Path.GetFullPath(p));
    if (Protected(p)) throw new Exception("That place is protected. Sagi does not use system folders, hidden folders or app data.");
    return p;
  }

  // The owner's main folders and whole drives cannot be moved or deleted.
  static void Own(string p) {
    if (!File.Exists(p) && !Directory.Exists(p)) throw new Exception("I could not find " + Show(p) + ".");
    if (Path.GetPathRoot(p) == p || Inside(Home, p) || Main.Any(m => Inside(Real(Known(m)), p))) throw new Exception("That is one of your main folders, so Sagi will not move or delete it.");
  }
  static void Bin(string p) {
    if (new DriveInfo(Path.GetPathRoot(p)).DriveType != DriveType.Fixed) throw new Exception("That drive has no Recycle Bin, so Sagi will not delete from it.");
    if (Directory.Exists(p)) Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory(p, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
    else Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(p, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
  }

  static readonly DateTime Epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
  class Item { public string path; public string kind; public long size; public long time; }
  static Item Look(string p) {
    Item i = new Item { path = Show(p), kind = "none" };
    if (File.Exists(p)) { FileInfo f = new FileInfo(p); i.kind = "file"; i.size = f.Length; i.time = (long)(f.LastWriteTimeUtc - Epoch).TotalMilliseconds; }
    else if (Directory.Exists(p)) { i.kind = "folder"; i.time = (long)(Directory.GetLastWriteTimeUtc(p) - Epoch).TotalMilliseconds; }
    return i;
  }

  static object Find(string words, string folder) {
    string[] w = Regex.Split(words.ToLowerInvariant(), @"[^\p{L}\p{M}\p{N}]+").Where(x => x != "").Distinct().ToArray();
    List<string> roots = new List<string>();
    if (folder.Trim() != "") { string r = Resolve(folder); if (!Directory.Exists(r)) throw new Exception("I could not find the folder " + Show(r) + "."); roots.Add(r); }
    else {
      foreach (string m in Main) { try { roots.Add(Resolve(m)); } catch { } }
      try { foreach (string d in Directory.GetDirectories(Home, "OneDrive*")) roots.Add(Resolve(d)); } catch { }
      roots = roots.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }
    if (w.Length == 0) {
      List<Item> all = new List<Item>();
      foreach (string r in roots) foreach (string e in Entries(r)) all.Add(Look(e));
      return new { items = all.OrderByDescending(x => x.time).Take(60).ToArray(), more = all.Count > 60 };
    }
    DateTime end = DateTime.UtcNow.AddSeconds(8);
    HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    Queue<KeyValuePair<string, int>> q = new Queue<KeyValuePair<string, int>>();
    foreach (string r in roots) q.Enqueue(new KeyValuePair<string, int>(r, 0));
    List<KeyValuePair<int, string>> hits = new List<KeyValuePair<int, string>>();
    bool late = false;
    while (q.Count > 0) {
      if (DateTime.UtcNow > end) { late = true; break; }
      KeyValuePair<string, int> d = q.Dequeue();
      if (!seen.Add(d.Key)) continue;
      foreach (string e in Entries(d.Key)) {
        string name = Path.GetFileName(e).ToLowerInvariant();
        int n = w.Count(x => name.Contains(x));
        if (n > 0) hits.Add(new KeyValuePair<int, string>(n, e));
        if (d.Value < 9 && name != "node_modules" && Directory.Exists(e) && !Elsewhere(e)) q.Enqueue(new KeyValuePair<string, int>(e, d.Value + 1));
      }
    }
    int best = hits.Count == 0 ? 0 : hits.Max(x => x.Key);
    Item[] found = hits.Where(x => x.Key == best).Select(x => x.Value).Distinct(StringComparer.OrdinalIgnoreCase).Take(2000).Select(Look).OrderByDescending(x => x.time).ToArray();
    return new { items = found.Take(25).ToArray(), more = found.Length > 25, late = late };
  }
  // Every document in a folder and the folders inside it, for "My documents".
  static readonly HashSet<string> Papers = Set("pdf docx xlsx pptx txt md csv");
  static object Tree(string root) {
    if (!Directory.Exists(root)) throw new Exception("I could not find the folder " + Show(root) + ".");
    DateTime end = DateTime.UtcNow.AddSeconds(20);
    List<Item> l = new List<Item>(); bool more = false;
    Queue<KeyValuePair<string, int>> q = new Queue<KeyValuePair<string, int>>(); q.Enqueue(new KeyValuePair<string, int>(root, 0));
    while (q.Count > 0) {
      if (DateTime.UtcNow > end || l.Count > 20000) { more = true; break; }
      KeyValuePair<string, int> d = q.Dequeue();
      foreach (string e in Entries(d.Key)) {
        if (Directory.Exists(e)) { if (d.Value < 9 && Path.GetFileName(e) != "node_modules" && !Elsewhere(e)) q.Enqueue(new KeyValuePair<string, int>(e, d.Value + 1)); }
        else if (Papers.Contains(Ext(e))) { Item i = Look(e); if (i.size > 0 && i.size <= 25000000) l.Add(i); }
      }
    }
    return new { items = l.OrderByDescending(x => x.time).Take(3000).ToArray(), more = more || l.Count > 3000 };
  }

  // ---- sound, music and locking
  [DllImport("user32")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32")] static extern bool LockWorkStation();
  static void Press(byte key, int times) { for (int i = 0; i < times; i++) { keybd_event(key, 0, 1, UIntPtr.Zero); keybd_event(key, 0, 3, UIntPtr.Zero); } }
  static byte[] Control(string kind, int n) {
    switch (kind) {
      case "volume_up": Press(0xAF, 5); break;
      case "volume_down": Press(0xAE, 5); break;
      case "mute": Press(0xAD, 1); break;
      case "set_volume": if (n < 1) throw new Exception("How loud?"); Press(0xAE, 50); Press(0xAF, (n - 1) / 2); break; // one press is two percent
      case "play_pause": Press(0xB3, 1); break;
      case "next_song": Press(0xB0, 1); break;
      case "previous_song": Press(0xB1, 1); break;
      case "play_video": return Out(new { ok = PlayVideo() });
      case "save_event": case "send_mail": return Page(kind);
      case "brightness_up": case "brightness_down": case "set_brightness": return Out(new { ok = true, level = Bright(kind, n) });
      case "sleep": Later(3, delegate { SetSuspendState(false, false, false); }); break;
      case "screen_off": Later(2, delegate { SendMessageTimeout(new IntPtr(0xFFFF), 0x112, new IntPtr(0xF170), new IntPtr(2), 2, 1000, IntPtr.Zero); }); break;
      case "shut_down": Shutdown("/s /t 60"); break;
      case "restart": Shutdown("/r /t 60"); break;
      case "cancel_shut_down": Shutdown("/a"); break;
      case "screenshot": {
        string d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Screenshots"); Directory.CreateDirectory(d);
        string f = Path.Combine(d, "Sagi " + DateTime.Now.ToString("yyyy-MM-dd HH-mm-ss") + ".png"); File.WriteAllBytes(f, Screenshot()); return Ok(f);
      }
      case "lock": if (!LockWorkStation()) throw new Exception("Windows did not lock."); break;
      default: throw new Exception("Sagi does not know how to do that.");
    }
    return Out(new { ok = true });
  }

  static void Later(int seconds, Action go) { System.Threading.Thread t = new System.Threading.Thread(delegate() { System.Threading.Thread.Sleep(seconds * 1000); try { go(); } catch { } }); t.IsBackground = true; t.Start(); }
  [DllImport("powrprof")] static extern bool SetSuspendState(bool hibernate, bool force, bool noWake);
  [DllImport("user32")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, IntPtr result);
  static void Shutdown(string args) {
    ProcessStartInfo i = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "shutdown.exe"), args); i.UseShellExecute = false; i.CreateNoWindow = true;
    using (Process p = Process.Start(i)) { p.WaitForExit(8000); if (!p.HasExited || p.ExitCode != 0) throw new Exception(args == "/a" ? "Nothing was waiting to shut down." : "Windows did not do that."); }
  }
  // Laptops change the brightness through Windows. Most other screens listen on the cable (DDC/CI).
  delegate bool EachMonitor(IntPtr m, IntPtr dc, IntPtr rect, IntPtr x);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Panel { public IntPtr H; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Name; }
  [DllImport("user32")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EachMonitor f, IntPtr x);
  [DllImport("dxva2")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
  [DllImport("dxva2", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] Panel[] l);
  [DllImport("dxva2")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint now, out uint max);
  [DllImport("dxva2")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
  [DllImport("dxva2")] static extern bool DestroyPhysicalMonitor(IntPtr h);
  static int Next(string kind, int now, int n) { return Math.Max(0, Math.Min(100, kind == "set_brightness" ? n - 1 : kind == "brightness_up" ? now + 20 : now - 20)); }
  static int Bright(string kind, int n) {
    if (kind == "set_brightness" && n < 1) throw new Exception("How bright?"); int level = -1;
    try {
      int now = 50; System.Management.ManagementScope s = new System.Management.ManagementScope("root\\wmi");
      using (var q = new System.Management.ManagementObjectSearcher(s, new System.Management.ObjectQuery("SELECT CurrentBrightness FROM WmiMonitorBrightness"))) foreach (System.Management.ManagementObject o in q.Get()) now = Convert.ToInt32(o["CurrentBrightness"]);
      using (var q = new System.Management.ManagementObjectSearcher(s, new System.Management.ObjectQuery("SELECT * FROM WmiMonitorBrightnessMethods"))) foreach (System.Management.ManagementObject o in q.Get()) { int to = Next(kind, now, n); o.InvokeMethod("WmiSetBrightness", new object[] { 1u, (byte)to }); level = to; }
    } catch { }
    EachMonitor each = delegate(IntPtr m, IntPtr dc, IntPtr r, IntPtr x) {
      uint c; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out c) || c == 0) return true; Panel[] l = new Panel[c]; if (!GetPhysicalMonitorsFromHMONITOR(m, c, l)) return true;
      foreach (Panel p in l) { uint lo, at, hi; if (GetMonitorBrightness(p.H, out lo, out at, out hi) && hi > lo) { int to = Next(kind, (int)((at - lo) * 100 / (hi - lo)), n); if (SetMonitorBrightness(p.H, (uint)(lo + (hi - lo) * to / 100))) level = to; } DestroyPhysicalMonitor(p.H); }
      return true;
    };
    try { EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, each, IntPtr.Zero); } catch { }
    if (level < 0) throw new Exception("This screen does not let programs change its brightness. Use the buttons on the screen."); return level;
  }
  // Pages of the Windows settings that people ask for by name.
  static byte[] Settings(string name) {
    string[] l = "wifi network-wifi bluetooth bluetooth display display sound sound focus quiethours do-not-disturb quiethours battery batterysaver night-light nightlight update windowsupdate apps appsfeatures printers printers microphone privacy-microphone camera privacy-webcam mouse mousetouchpad keyboard typing language regionlanguage date dateandtime background personalization-background colors colors storage storagesense notifications notifications vpn network-vpn windows ".Split(' ');
    for (int i = 0; i + 1 < l.Length; i += 2) if (l[i] == name) { ProcessStartInfo p = new ProcessStartInfo("ms-settings:" + l[i + 1]); p.UseShellExecute = true; using (Process.Start(p)) { } return Out(new { ok = true }); }
    throw new Exception("I do not know that page of the settings.");
  }
  // ---- typing into another program. Never into a command window: there, typed words can do anything.
  delegate bool EachWindow(IntPtr h, IntPtr x);
  [DllImport("user32")] static extern bool EnumWindows(EachWindow f, IntPtr x);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
  [StructLayout(LayoutKind.Sequential)] struct KeyIn { public ushort Vk, Scan; public uint Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Explicit)] struct Either { [FieldOffset(0)] public KeyIn K; [FieldOffset(0)] public MouseIn M; }
  [StructLayout(LayoutKind.Sequential)] struct MouseIn { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public Either U; }
  [DllImport("user32", SetLastError = true)] static extern uint SendInput(uint n, Input[] l, int size);
  static readonly HashSet<string> Shells = Set("cmd powershell pwsh powershell_ise windowsterminal wt conhost openconsole regedit mmc taskmgr putty mintty bash wsl ubuntu consent credentialuibroker lockapp keepass keepassxc 1password bitwarden");
  static string Title(IntPtr h) { StringBuilder s = new StringBuilder(400); GetWindowText(h, s, 400); return s.ToString(); }
  static string Program(IntPtr h) { try { uint id; GetWindowThreadProcessId(h, out id); using (Process p = Process.GetProcessById((int)id)) return p.ProcessName; } catch { return ""; } }
  // The window with that name, or else the one that was used before Sagi.
  static IntPtr Target(string name) {
    IntPtr best = IntPtr.Zero; string n = name.Trim().ToLowerInvariant();
    EnumWindows(delegate(IntPtr h, IntPtr x) {
      if (!IsWindowVisible(h) || (GetWindowLong(h, -20) & 0x80) != 0) return true; string t = Title(h), p = Program(h).ToLowerInvariant(); if (t == "" || t == "Program Manager" || p == "" || p == "textinputhost" || p == "sagi" || Regex.IsMatch(t, "^Sagi( AI)?( |$)")) return true;
      if (n != "" && !t.ToLowerInvariant().Contains(n) && !p.Contains(n.Replace(" ", "")) && !(n == "word" && p == "winword")) return true; if (n == "" && IsIconic(h)) return true; best = h; return false;
    }, IntPtr.Zero);
    if (best == IntPtr.Zero) throw new Exception(n == "" ? "No other window is open to type in." : "I could not find a window called " + name + ". Open it first."); return best;
  }
  static uint Far(ushort k) { return k >= 37 && k <= 40 || k == 91 ? 1u : 0u; } // the arrows and the Windows key are marked for Windows
  static void Keys(params ushort[] l) {
    List<Input> i = new List<Input>(); foreach (ushort k in l) { Input a = new Input(); a.Type = 1; a.U.K.Vk = k; a.U.K.Flags = Far(k); i.Add(a); } foreach (ushort k in l.Reverse()) { Input a = new Input(); a.Type = 1; a.U.K.Vk = k; a.U.K.Flags = 2 | Far(k); i.Add(a); }
    SendInput((uint)i.Count, i.ToArray(), Marshal.SizeOf(typeof(Input)));
  }
  // Close or minimize the window of another program. It closes like the X button: a program with unsaved work asks first.
  [DllImport("user32")] static extern bool PostMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
  // Also: make it big, bring it back, half of the screen on the left or right, to the front, or to the next screen.
  // Every change is read back from Windows, so Sagi never says it moved a window that did not move.
  [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int ht, uint f);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h, uint how);
  [DllImport("user32")] static extern bool IsZoomed(IntPtr h);
  static readonly string[] Kinds = { "close", "minimize", "maximize", "restore", "left", "right", "front", "screen" };
  static MONITORINFO Mon(IntPtr m) { MONITORINFO i = new MONITORINFO(); i.Size = Marshal.SizeOf(typeof(MONITORINFO)); if (!GetMonitorInfoW(m, ref i)) throw new Exception("The screen could not be read."); return i; }
  static byte[] Window(string name, string kind) {
    if (Array.IndexOf(Kinds, kind) < 0) throw new Exception("Sagi cannot do that with a window."); if (kind == "close" && name.Trim() == "") throw new Exception("Which program should be closed?");
    IntPtr h; try { h = Target(name); } catch { throw new Exception(name.Trim() == "" ? "No other window is open." : name + " is not open."); } string t = Title(h);
    if (kind == "close" && Shells.Contains(Program(h).Replace(" ", ""))) throw new Exception("For your safety, Sagi does not close " + t + ".");
    if (kind == "minimize") { ShowWindow(h, 6); return Out(new { ok = true, title = t }); }
    if (kind == "close") { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); return Out(new { ok = true, title = t }); }
    IntPtr was = IntPtr.Zero; try { was = SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
    try {
      bool moved = true; string where = "";
      if (kind == "maximize") { ShowWindow(h, 3); System.Threading.Thread.Sleep(150); moved = IsZoomed(h); }
      else if (kind == "restore") { ShowWindow(h, 9); System.Threading.Thread.Sleep(150); moved = !IsIconic(h) && !IsZoomed(h); }
      else if (kind == "front") { if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); System.Threading.Thread.Sleep(150); moved = GetForegroundWindow() == h; }
      else {
        IntPtr m0 = MonitorFromWindow(h, 2); RECT w = Mon(m0).Work;
        if (kind == "screen") {
          List<IntPtr> all = new List<IntPtr>(); EachMonitor each = delegate(IntPtr m, IntPtr dc, IntPtr r, IntPtr x) { all.Add(m); return true; }; EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, each, IntPtr.Zero);
          if (all.Count < 2) throw new Exception("There is only one screen.");
          RECT to = Mon(all[(Math.Max(0, all.IndexOf(m0)) + 1) % all.Count]).Work, r0; bool big = IsZoomed(h); ShowWindow(h, 9); GetWindowRect(h, out r0);
          int ww = Math.Min(r0.R - r0.L, to.R - to.L), hh = Math.Min(r0.B - r0.T, to.B - to.T);
          SetWindowPos(h, IntPtr.Zero, to.L + Math.Max(0, (to.R - to.L - ww) / 2), to.T + Math.Max(0, (to.B - to.T - hh) / 2), ww, hh, 0x0014); if (big) ShowWindow(h, 3);
          System.Threading.Thread.Sleep(150); moved = MonitorFromWindow(h, 2) != m0; where = "the other screen";
        } else {
          ShowWindow(h, 9); int half = (w.R - w.L) / 2, x0 = kind == "left" ? w.L : w.L + half;
          SetWindowPos(h, IntPtr.Zero, x0, w.T, half, w.B - w.T, 0x0014); System.Threading.Thread.Sleep(150);
          RECT r; GetWindowRect(h, out r); moved = Math.Abs(r.L - x0) < 24 && Math.Abs((r.R - r.L) - half) < 40;
        }
      }
      if (!moved) throw new Exception(t + " did not let Sagi move it.");
      return Out(new { ok = true, title = t, where = where });
    } finally { if (was != IntPtr.Zero) SetThreadDpiAwarenessContext(was); }
  }
  // The keys of a video call: Teams, Zoom, or Google Meet in a browser. A key is pressed only when such a window is really in front,
  // because the same keys do other things elsewhere. "front" only tells whether a call program is in front.
  static string Call(IntPtr h) {
    string p = Program(h).ToLowerInvariant().Replace(" ", ""), t = Title(h); if (t == "") return "";
    if (p == "ms-teams" || p == "teams") return Regex.IsMatch(t, @"^(Chat|Calendar|Activity|Teams|Calls|Files|OneDrive|Apps|Copilot|Communities|Microsoft Teams|Search|Settings)( \||$)") ? "" : "Teams"; if (p == "zoom" && Regex.IsMatch(t, "Meeting|Webinar", RegexOptions.IgnoreCase)) return "Zoom";
    return Regex.IsMatch(p, "^(chrome|msedge|brave|firefox|opera|vivaldi)$") && Regex.IsMatch(t, "^Meet( |\u2013|-|:|$)") ? "Meet" : Regex.IsMatch(p, "^(chrome|msedge|brave|firefox|opera|vivaldi)$") && Regex.IsMatch(t, @"Meeting.*\| Microsoft Teams") ? "Teams" : Regex.IsMatch(p, "^(chrome|msedge|brave|firefox|opera|vivaldi)$") && Regex.IsMatch(t, "Zoom.*Meeting|Meeting.*Zoom") ? "Zoom" : "";
  }
  static byte[] Meeting(string kind) {
    if (kind == "front") return Out(new { app = Call(GetForegroundWindow()) });
    IntPtr h = IntPtr.Zero, front = GetForegroundWindow(); if (Call(front) != "") h = front;
    else EnumWindows(delegate(IntPtr w, IntPtr x) { if (!IsWindowVisible(w) || (GetWindowLong(w, -20) & 0x80) != 0 || Call(w) == "") return true; h = w; return false; }, IntPtr.Zero);
    // Without a call, the mic key switches the microphone of the whole computer.
    if (h == IntPtr.Zero && kind == "mic") { ILoud l = Loud(1); bool m; if (l.GetMute(out m) != 0 || l.SetMute(!m, IntPtr.Zero) != 0) throw new Exception("Windows did not switch the microphone."); return Out(new { ok = true, app = "", mic = m ? 1 : 0 }); }
    if (h == IntPtr.Zero) throw new Exception(kind == "camera" ? "The camera is switched in a call. I see no call in Teams, Zoom or Google Meet." : "I see no call in Teams, Zoom or Google Meet."); string app = Call(h); ushort[] keys = null;
    if (app == "Teams") switch (kind) { case "mic": keys = new ushort[] { 17, 16, 77 }; break; case "camera": keys = new ushort[] { 17, 16, 79 }; break; case "hand": keys = new ushort[] { 17, 16, 75 }; break; case "share": keys = new ushort[] { 17, 16, 69 }; break; case "leave": keys = new ushort[] { 17, 16, 72 }; break; }
    if (app == "Zoom") switch (kind) { case "mic": keys = new ushort[] { 18, 65 }; break; case "camera": keys = new ushort[] { 18, 86 }; break; case "hand": keys = new ushort[] { 18, 89 }; break; case "share": keys = new ushort[] { 18, 83 }; break; case "leave": keys = new ushort[] { 18, 81 }; break; }
    if (app == "Meet") switch (kind) { case "mic": keys = new ushort[] { 17, 68 }; break; case "camera": keys = new ushort[] { 17, 69 }; break; case "hand": keys = new ushort[] { 17, 18, 72 }; break; }
    if (keys == null) throw new Exception(app + " has no key for that. Please click it in the meeting.");
    if (GetForegroundWindow() != h) { if (IsIconic(h)) ShowWindow(h, 9); Keys(18); SetForegroundWindow(h); for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) System.Threading.Thread.Sleep(50); System.Threading.Thread.Sleep(150); }
    if (GetForegroundWindow() != h || Call(h) != app) throw new Exception("Windows did not let Sagi go to the meeting. Click in it once, and try again.");
    Keys(keys); return Out(new { ok = true, app = app });
  }
  // ---- the desk companion on the phone: what this computer is doing, and keys for the program in front
  [StructLayout(LayoutKind.Sequential)] struct DeskMem { public uint Size, Load; public ulong All, Free, A, B, C, D, E; }
  [StructLayout(LayoutKind.Sequential)] struct DeskPower { public byte Plug, Flag, Percent, X; public int Left, Full; }
  [DllImport("kernel32")] static extern bool GlobalMemoryStatusEx(ref DeskMem m);
  [DllImport("kernel32")] static extern bool GetSystemPowerStatus(out DeskPower p);
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ILoud { [PreserveSig] int A(IntPtr x); [PreserveSig] int B(IntPtr x); [PreserveSig] int C(out uint n); [PreserveSig] int D(float v, IntPtr g); [PreserveSig] int Set(float v, IntPtr g); [PreserveSig] int F(out float v); [PreserveSig] int Get(out float v); [PreserveSig] int H(uint c, float v, IntPtr g); [PreserveSig] int I(uint c, float v, IntPtr g); [PreserveSig] int J(uint c, out float v); [PreserveSig] int K(uint c, out float v); [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, IntPtr g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
  static ILoud Loud() { return Loud(0); }
  static ILoud Loud(int flow) { // 0 is the speaker, 1 the microphone
    IDevice d; object o; Guid g = typeof(ILoud).GUID; if (((IDevices)new Speakers()).GetDefaultAudioEndpoint(flow, 1, out d) != 0 || d == null || d.Activate(ref g, 23, IntPtr.Zero, out o) != 0) throw new Exception(flow == 1 ? "This PC has no microphone." : "This PC has no speaker."); return (ILoud)o;
  }
  static readonly object cpuLock = new object(); static long idle0, all0; static int cpu0;
  static int Cpu() {
    lock (cpuLock) { long i, k, u; if (!GetSystemTimes(out i, out k, out u)) return -1; long all = k + u, a = all - all0, b = i - idle0; if (a < 5000000) return cpu0; if (all0 != 0) cpu0 = (int)Math.Max(0, Math.Min(100, 100 - b * 100 / a)); else cpu0 = -1; all0 = all; idle0 = i; return cpu0; }
  }
  // The song, read from the name of the window that plays it.
  static string Playing() {
    string found = ""; EnumWindows(delegate(IntPtr h, IntPtr x) {
      if (!IsWindowVisible(h)) return true; string t = Title(h); if (t == "") return true; Match m = Regex.Match(t, @"^(?:\(\d+\) )?(.+?) - YouTube(?: Music)?(?: |-|$)"); if (m.Success && found == "") found = m.Groups[1].Value;
      if (t.Contains(" - ") && Program(h).Equals("spotify", StringComparison.OrdinalIgnoreCase)) { found = t; return false; } return true;
    }, IntPtr.Zero); return found.Length > 120 ? found.Substring(0, 120) : found;
  }
  static byte[] Desk() {
    IntPtr h = GetForegroundWindow(); int mem = -1, battery = -1, volume = -1; bool plug = false; string song = ""; double free = -1;
    try { DeskMem m = new DeskMem(); m.Size = (uint)Marshal.SizeOf(typeof(DeskMem)); if (GlobalMemoryStatusEx(ref m)) mem = (int)m.Load; } catch { }
    try { DeskPower p; if (GetSystemPowerStatus(out p)) { plug = p.Plug == 1; if (p.Percent <= 100 && (p.Flag & 128) == 0) battery = p.Percent; } } catch { }
    try { float v; if (Loud().Get(out v) == 0) volume = (int)Math.Round(v * 100); } catch { } try { song = Playing(); } catch { }
    int mic = -1, sound = -1; try { bool m; if (Loud(0).GetMute(out m) == 0) sound = m ? 0 : 1; } catch { } try { bool m; if (Loud(1).GetMute(out m) == 0) mic = m ? 0 : 1; } catch { }
    try { free = Math.Round(new DriveInfo(Path.GetPathRoot(Home)).AvailableFreeSpace / 1e9); } catch { }
    return Out(new { app = Call(h), prog = Program(h).ToLowerInvariant(), cpu = Cpu(), mem = mem, battery = battery, plug = plug, volume = volume, mic = mic, sound = sound, song = song, free = free });
  }
  // The pictures of apps, as Windows draws them. The names come one per line, twelve at most.
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPicture { [PreserveSig] int GetImage(long size, int flags, out IntPtr bitmap); }
  [DllImport("shell32", CharSet = CharSet.Unicode, PreserveSig = true)] static extern int SHCreateItemFromParsingName(string name, IntPtr bind, ref Guid id, [MarshalAs(UnmanagedType.Interface)] out IPicture o);
  [StructLayout(LayoutKind.Sequential)] struct Dib { public int Type, W, H, Stride; public ushort Planes, Bits; public IntPtr Data; public int Size, Width, Height; public ushort P, B; public int C, SizeImage, X, Y, Used, Important, F0, F1, F2; public IntPtr Section; public int Offset; }
  [DllImport("gdi32")] static extern int GetObject(IntPtr h, int n, out Dib d);
  [DllImport("gdi32")] static extern bool DeleteObject(IntPtr h);
  static byte[] Icons(string ids) {
    Dictionary<string, string> all = new Dictionary<string, string>();
    foreach (string id in ids.Split('\n').Where(x => x != "").Take(12)) {
      IntPtr h = IntPtr.Zero; try {
        Guid g = typeof(IPicture).GUID; IPicture p; if (SHCreateItemFromParsingName("shell:AppsFolder\\" + id, IntPtr.Zero, ref g, out p) != 0 || p == null) continue;
        if (p.GetImage(96L << 32 | 96L, 4, out h) != 0 || h == IntPtr.Zero) continue; Dib d; if (GetObject(h, Marshal.SizeOf(typeof(Dib)), out d) == 0 || d.Bits != 32 || d.Data == IntPtr.Zero) continue;
        using (var b = new System.Drawing.Bitmap(d.W, d.H, d.Stride, System.Drawing.Imaging.PixelFormat.Format32bppPArgb, d.Data)) using (var c = new System.Drawing.Bitmap(b)) using (MemoryStream m = new MemoryStream()) {
          if (d.Height > 0) c.RotateFlip(System.Drawing.RotateFlipType.RotateNoneFlipY); c.Save(m, System.Drawing.Imaging.ImageFormat.Png); all[id] = Convert.ToBase64String(m.ToArray());
        }
      } catch { } finally { if (h != IntPtr.Zero) DeleteObject(h); }
    }
    return Out(all);
  }
  // Only these keys, by name. None of them closes a program, deletes something or sends something.
  static readonly Dictionary<string, ushort[]> DeckKeys = new Dictionary<string, ushort[]> {
    { "copy", new ushort[] { 17, 67 } }, { "paste", new ushort[] { 17, 86 } }, { "cut", new ushort[] { 17, 88 } }, { "undo", new ushort[] { 17, 90 } }, { "redo", new ushort[] { 17, 89 } }, { "save", new ushort[] { 17, 83 } }, { "find", new ushort[] { 17, 70 } }, { "all", new ushort[] { 17, 65 } }, { "print", new ushort[] { 17, 80 } }, { "new", new ushort[] { 17, 78 } }, { "bold", new ushort[] { 17, 66 } }, { "bigger", new ushort[] { 17, 187 } }, { "smaller", new ushort[] { 17, 189 } },
    { "newtab", new ushort[] { 17, 84 } }, { "closetab", new ushort[] { 17, 87 } }, { "reopen", new ushort[] { 17, 16, 84 } }, { "nexttab", new ushort[] { 17, 9 } }, { "back", new ushort[] { 18, 37 } }, { "forward", new ushort[] { 18, 39 } }, { "reload", new ushort[] { 17, 82 } },
    { "show", new ushort[] { 116 } }, { "right", new ushort[] { 39 } }, { "left", new ushort[] { 37 } }, { "black", new ushort[] { 66 } }, { "escape", new ushort[] { 27 } }, { "slide", new ushort[] { 17, 77 } }, { "filter", new ushort[] { 17, 16, 76 } }, { "sum", new ushort[] { 18, 187 } }, { "today", new ushort[] { 17, 186 } },
    { "gofile", new ushort[] { 17, 80 } }, { "commands", new ushort[] { 17, 16, 80 } }, { "findall", new ushort[] { 17, 16, 70 } }, { "terminal", new ushort[] { 17, 192 } }, { "comment", new ushort[] { 17, 191 } }, { "format", new ushort[] { 16, 18, 70 } }, { "reply", new ushort[] { 17, 82 } }, { "replyall", new ushort[] { 17, 16, 82 } },
    { "desktop", new ushort[] { 91, 68 } }, { "halfleft", new ushort[] { 91, 37 } }, { "halfright", new ushort[] { 91, 39 } }, { "windows", new ushort[] { 91, 9 } }, { "emoji", new ushort[] { 91, 190 } }, { "clipboard", new ushort[] { 91, 86 } } };
  static byte[] PressKey(string name) {
    Match v = Regex.Match(name, "^volume:(\\d{1,3})$"); if (v.Success) { if (Loud().Set(Math.Min(100, int.Parse(v.Groups[1].Value)) / 100f, IntPtr.Zero) != 0) throw new Exception("The volume did not change."); return Out(new { ok = true }); }
    ushort[] keys; if (!DeckKeys.TryGetValue(name, out keys)) throw new Exception("Sagi cannot press that key.");
    IntPtr h = GetForegroundWindow(); string p = Program(h).ToLowerInvariant();
    if (keys[0] != 91) {
      if (p == "sagi" || Regex.IsMatch(Title(h), "^Sagi( AI)?( |$)")) { h = Target(""); p = Program(h).ToLowerInvariant(); Keys(18); SetForegroundWindow(h); for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) System.Threading.Thread.Sleep(50); System.Threading.Thread.Sleep(120); if (GetForegroundWindow() != h) throw new Exception("Click in the program on the computer once, and try again."); }
      if (p == "" || Shells.Contains(p.Replace(" ", ""))) throw new Exception("For your safety, Sagi does not press keys in this program.");
    }
    Keys(keys); return Out(new { ok = true });
  }
  static byte[] TypeText(string text, string name, string key) {
    IntPtr h = Target(name); if (Shells.Contains(Program(h).Replace(" ", ""))) throw new Exception("For your safety, Sagi does not type into " + Title(h) + ".");
    ushort[] keys = null;
    if (key != "") { switch (key) { case "enter": keys = new ushort[] { 13 }; break; case "tab": keys = new ushort[] { 9 }; break; case "escape": keys = new ushort[] { 27 }; break; case "backspace": keys = new ushort[] { 8 }; break; case "save": keys = new ushort[] { 17, 83 }; break; case "copy": keys = new ushort[] { 17, 67 }; break; case "paste": keys = new ushort[] { 17, 86 }; break; case "undo": keys = new ushort[] { 17, 90 }; break; case "select_all": keys = new ushort[] { 17, 65 }; break; default: throw new Exception("Sagi cannot press that key."); } }
    if (GetForegroundWindow() != h) { if (IsIconic(h)) ShowWindow(h, 9); Keys(18); SetForegroundWindow(h); for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) System.Threading.Thread.Sleep(50); System.Threading.Thread.Sleep(150); }
    if (GetForegroundWindow() != h) throw new Exception("Windows did not let Sagi go to " + Title(h) + ". Click in that window once, and ask again.");
    int done = 0; text = text.Replace("\r\n", "\n"); if (text.Length > 5000) throw new Exception("That is too long to type.");
    foreach (char c in text) {
      if (GetForegroundWindow() != h) throw new Exception("Another window came to the front, so Sagi stopped typing after " + done + " letters.");
      if (c == '\n') { Keys(16, 13); done++; continue; } // a new line, never "send"
      if (c < ' ') continue; Input[] l = new Input[2]; for (int i = 0; i < 2; i++) { l[i].Type = 1; l[i].U.K.Scan = c; l[i].U.K.Flags = (uint)(i == 0 ? 4 : 6); }
      if (SendInput(2, l, Marshal.SizeOf(typeof(Input))) != 2) throw new Exception("Windows did not let Sagi type there."); done++; if (done % 20 == 0) System.Threading.Thread.Sleep(5);
    }
    if (keys != null) Keys(keys); return Out(new { ok = true, title = Title(h) });
  }

  static string[] Entries(string d) {
    try { return Directory.GetFileSystemEntries(d).Where(e => !Protected(e) && !Path.GetFileName(e).Equals("desktop.ini", StringComparison.OrdinalIgnoreCase) && !Path.GetFileName(e).StartsWith("~$")).ToArray(); } catch { return new string[0]; }
  }
  // A folder that is really a link to another place.
  static bool Elsewhere(string d) {
    try { return (File.GetAttributes(d) & FileAttributes.ReparsePoint) != 0 && !Real(d).Equals(d, StringComparison.OrdinalIgnoreCase); } catch { return true; }
  }

  static byte[] Read(string p) {
    if (!File.Exists(p)) throw new Exception("I could not find the file " + Show(p) + ".");
    if (new FileInfo(p).Length > 25000000) throw new Exception("That file is too big. The limit is 25 MB.");
    using (FileStream f = new FileStream(p, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) { MemoryStream m = new MemoryStream(); f.CopyTo(m); return m.ToArray(); }
  }
  static byte[] Open(string p) {
    if (File.Exists(p)) { if (!Openable.Contains(Ext(p))) throw new Exception("Sagi only opens documents, pictures, music and videos. It does not start programs from a file."); }
    else if (!Directory.Exists(p)) throw new Exception("I could not find " + Show(p) + ".");
    if (Directory.Exists(p)) Process.Start("explorer.exe", "\"" + p + "\""); else Process.Start(new ProcessStartInfo(p) { UseShellExecute = true });
    return Ok(p);
  }
  // Finds an installed browser by name, the way Windows itself keeps them.
  static string Browser(string name) {
    string exe = (name.ToLowerInvariant() == "edge" ? "msedge" : name.ToLowerInvariant()) + ".exe";
    if (!Regex.IsMatch(exe, "^(brave|chrome|msedge|firefox|opera|vivaldi)\\.exe$")) return null;
    foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine }) {
      foreach (string where in new[] { @"Software\Microsoft\Windows\CurrentVersion\App Paths\" + exe, @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\" + exe })
        using (RegistryKey k = root.OpenSubKey(where)) { string p = k == null ? null : (k.GetValue("") as string ?? "").Trim('"'); if (!string.IsNullOrEmpty(p) && File.Exists(p)) return p; }
      using (RegistryKey all = root.OpenSubKey(@"Software\Clients\StartMenuInternet")) {
        if (all != null) foreach (string n in all.GetSubKeyNames())
          using (RegistryKey k = all.OpenSubKey(n + @"\shell\open\command")) { string p = k == null ? null : (k.GetValue("") as string ?? "").Trim().Trim('"'); if (!string.IsNullOrEmpty(p) && Path.GetFileName(p).ToLowerInvariant() == exe && File.Exists(p)) return p; }
      }
    }
    return null;
  }
  static byte[] Web(string url, string browser) {
    Uri u;
    // A phone call or a text message: only a plain number, and for a message its text.
    if (System.Text.RegularExpressions.Regex.IsMatch(url ?? "", "^(?:tel:\\+\\d{8,15}|sms:\\+\\d{8,15}(?:[?&]body=[A-Za-z0-9%._~!*()'-]{0,6000})?)\\z")) {
      try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { throw new Exception("This computer has no app for calls and text messages. Phone Link from Microsoft does it, when your phone is connected."); }
      return Out(new { ok = true });
    }
    if (!Uri.TryCreate(url, UriKind.Absolute, out u) || (u.Scheme != "https" && u.Scheme != "http")) throw new Exception("That is not a website address.");
    if (!string.IsNullOrEmpty(browser)) {
      string exe = Browser(browser);
      if (exe == null) throw new Exception("I could not find " + browser + " on this computer.");
      Process.Start(new ProcessStartInfo(exe, "\"" + u.AbsoluteUri.Replace("\"", "%22") + "\"") { UseShellExecute = false });
      return Out(new { ok = true, name = Path.GetFileName(exe) });
    }
    Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
    return Out(new { ok = true });
  }
  // ---- reading a web page. Only the public internet: never this computer, the router or anything else at home.
  static Uri Public(string url) { IPAddress[] l; return Public(url, out l); }
  static Uri Public(string url, out IPAddress[] l) {
    Uri u;
    if (!Uri.TryCreate(url, UriKind.Absolute, out u) || (u.Scheme != "https" && u.Scheme != "http")) throw new Exception("That is not a website address.");
    try { l = Dns.GetHostAddresses(u.DnsSafeHost); } catch { throw new Exception("There is no website at " + u.Host + ". The name may be spelled in another way. Search for the right address."); }
    foreach (IPAddress ip in l) if (AtHome(ip)) throw new Exception("Sagi only reads websites on the public internet.");
    return u;
  }
  // The browser must go to the address that was checked, and not ask for the name again.
  static string Pin(Uri u, IPAddress[] at) {
    IPAddress x; if (at == null || at.Length == 0 || IPAddress.TryParse(u.DnsSafeHost, out x)) return "";
    IPAddress ip = at[0]; return " \"--host-resolver-rules=MAP " + u.DnsSafeHost + " " + (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6 ? "[" + ip + "]" : ip.ToString()) + "\"";
  }
  static bool AtHome(IPAddress ip) {
    byte[] b = ip.GetAddressBytes();
    if (b.Length == 16) { if (b[0] == 0 && b[1] == 0 && b[10] == 255 && b[11] == 255) b = new[] { b[12], b[13], b[14], b[15] }; else return IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.IPv6Any) || (b[0] & 0xFE) == 0xFC || (b[0] == 0xFE && (b[1] & 0xC0) == 0x80); }
    return b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] == 169 && b[1] == 254 || b[0] == 172 && b[1] >= 16 && b[1] < 32 || b[0] == 192 && b[1] == 168 || b[0] == 100 && b[1] >= 64 && b[1] < 128 || b[0] >= 224;
  }
  static byte[] WebPage(string url) {
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    for (int hop = 0; hop < 6; hop++) {
      Uri u = Public(url); HttpWebRequest q = (HttpWebRequest)WebRequest.Create(u);
      // The name was checked above, but it is asked again for the connection. A trick website can answer with a home address the
      // second time. So the address that was really connected to is checked too, and nothing from a home address is used.
      bool direct = q.Proxy == null || q.Proxy.IsBypassed(u); IPAddress[] used = new IPAddress[1]; q.KeepAlive = false;
      if (direct) q.ServicePoint.BindIPEndPointDelegate = (sp, remote, retry) => { lock (used) used[0] = remote.Address; return null; };
      q.Timeout = q.ReadWriteTimeout = 15000; q.AllowAutoRedirect = false; q.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
      q.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Sagi"; q.Accept = "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5"; q.Headers["Accept-Language"] = "en-US,en;q=0.8";
      HttpWebResponse w;
      try { w = (HttpWebResponse)q.GetResponse(); } catch (WebException e) { HttpWebResponse r = e.Response as HttpWebResponse; if (r == null) throw new Exception("The website did not answer."); int c = (int)r.StatusCode; r.Close(); throw new Exception(c == 404 ? "That page does not exist." : "The website did not let Sagi in (" + c + ")."); }
      using (w) {
        if (direct) lock (used) if (used[0] == null || AtHome(used[0])) throw new Exception("Sagi only reads websites on the public internet.");
        string to = w.Headers["Location"]; if ((int)w.StatusCode >= 300 && (int)w.StatusCode < 400 && to != null) { url = new Uri(u, to).AbsoluteUri; continue; }
        if (!Regex.IsMatch(w.ContentType ?? "", "text/|html|xml|json", RegexOptions.IgnoreCase)) throw new Exception("That address is a file, not a page.");
        MemoryStream m = new MemoryStream(); byte[] part = new byte[65536];
        using (Stream i = w.GetResponseStream()) for (int n; m.Length < 4000000 && (n = i.Read(part, 0, part.Length)) > 0;) m.Write(part, 0, n);
        byte[] b = m.ToArray(); string head = Encoding.ASCII.GetString(b, 0, Math.Min(b.Length, 2048)), name = Regex.Match(w.ContentType + " " + head, "charset=[\"']?([\\w-]+)", RegexOptions.IgnoreCase).Groups[1].Value; Encoding e = Utf8; try { if (name != "") e = Encoding.GetEncoding(name); } catch { }
        return Out(new { url = u.AbsoluteUri, html = e.GetString(b) });
      }
    }
    throw new Exception("The website keeps sending Sagi to another address.");
  }
  // Some websites are empty until a browser has run them. The computer's own browser does that, without a window and without the owner's sign-ins.
  static byte[] Render(string url) {
    IPAddress[] at; Uri u = Public(url, out at); string exe = Browser("edge") ?? Browser("chrome") ?? Browser("brave"); if (exe == null) throw new Exception("No browser was found.");
    string dir = Path.Combine(Path.GetTempPath(), "sagi-page-" + Guid.NewGuid().ToString("N"));
    try {
      ProcessStartInfo i = new ProcessStartInfo(exe, "--headless=new --disable-gpu --no-first-run --no-default-browser-check --disable-extensions --mute-audio --user-data-dir=\"" + dir + "\"" + Pin(u, at) + " --virtual-time-budget=9000 --timeout=15000 --dump-dom \"" + u.AbsoluteUri.Replace("\"", "%22") + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
      using (Process p = Process.Start(i)) {
        System.Threading.Tasks.Task<string> o = p.StandardOutput.ReadToEndAsync(); p.ErrorDataReceived += delegate { }; p.BeginErrorReadLine();
        if (!o.Wait(28000)) { try { p.Kill(); } catch { } throw new Exception("The page took too long."); }
        return Out(new { url = u.AbsoluteUri, html = o.Result.Length > 4000000 ? o.Result.Substring(0, 4000000) : o.Result });
      }
    } finally { for (int k = 0; k < 5; k++) try { if (Directory.Exists(dir)) Directory.Delete(dir, true); break; } catch { System.Threading.Thread.Sleep(300); } }
  }
  static byte[] Write(string p, byte[] b, bool replace) {
    if (!Creatable.Contains(Ext(p))) throw new Exception("Sagi can make Word (.docx), text (.txt, .md), table (.csv) and .json files.");
    if (Directory.Exists(p)) throw new Exception("There is already a folder with that name.");
    if (File.Exists(p)) { if (!replace) throw new Exception("There is already a file with that name."); Bin(p); } // the old one can be brought back
    Directory.CreateDirectory(Path.GetDirectoryName(p));
    using (FileStream f = new FileStream(p, FileMode.CreateNew)) f.Write(b, 0, b.Length);
    return Ok(p);
  }
  static byte[] Move(string from, string to) {
    Own(from);
    if (Directory.Exists(to)) to = Path.Combine(to, Path.GetFileName(from));
    if (File.Exists(to) || Directory.Exists(to)) throw new Exception("There is already something at " + Show(to) + ".");
    if (File.Exists(from) && !Ext(from).Equals(Ext(to), StringComparison.OrdinalIgnoreCase)) throw new Exception("Keep the same ending (." + Ext(from) + ") in the new name.");
    Directory.CreateDirectory(Path.GetDirectoryName(to));
    if (File.Exists(from)) File.Move(from, to); else Microsoft.VisualBasic.FileIO.FileSystem.MoveDirectory(from, to);
    return Ok(to);
  }

  // ---- calendar: a private web address that can only be read. It is locked like the email password.
  static string CalFile { get { return Path.Combine(data, "calendar.json"); } }
  static string CalUrl() {
    if (!File.Exists(CalFile)) throw new Exception("No calendar is connected.");
    try { return Utf8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(File.ReadAllText(CalFile, Utf8)), null, DataProtectionScope.CurrentUser)); }
    catch { throw new Exception("The saved calendar address no longer works on this PC. Disconnect the calendar and add it again."); }
  }
  static byte[] CalAdd(string url) {
    url = Regex.Replace(url.Trim(), "^webcals?://", "https://", RegexOptions.IgnoreCase);
    Uri u;
    if (!Uri.TryCreate(url, UriKind.Absolute, out u) || u.Scheme != "https") throw new Exception("That is not a calendar address. It starts with https:// and is a long link.");
    CalGet(u.AbsoluteUri);
    File.WriteAllText(CalFile, Convert.ToBase64String(ProtectedData.Protect(Utf8.GetBytes(u.AbsoluteUri), null, DataProtectionScope.CurrentUser)), Utf8);
    return Out(new { ok = true });
  }
  static byte[] CalGet(string url) {
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    HttpWebRequest q = (HttpWebRequest)WebRequest.Create(url);
    q.Timeout = q.ReadWriteTimeout = 25000; q.UserAgent = "Sagi"; q.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
    byte[] b;
    try {
      using (WebResponse w = q.GetResponse())
      using (Stream i = w.GetResponseStream()) {
        if (w.ResponseUri.Scheme != "https") throw new Exception("not safe");
        MemoryStream m = new MemoryStream(); byte[] part = new byte[65536];
        for (int n; (n = i.Read(part, 0, part.Length)) > 0;) { m.Write(part, 0, n); if (m.Length > 30000000) throw new Exception("too big"); }
        b = m.ToArray();
      }
    } catch { throw new Exception("Your calendar could not be opened. Check the address and your internet connection. Use the secret address, not the public one."); }
    if (Utf8.GetString(b, 0, Math.Min(b.Length, 300)).IndexOf("BEGIN:VCALENDAR", StringComparison.OrdinalIgnoreCase) < 0) throw new Exception("That address is not a calendar. Copy the secret address in iCal format.");
    return b;
  }

  // ---- smart home, through the free Home Assistant that runs in the owner's own home. The key is locked like the email password.
  // Only the few actions below are possible. Unlocking a door is not one of them. helper/home.go does the same on Mac.
  static string HomeFile { get { return Path.Combine(data, "home.json"); } }
  static readonly Dictionary<string, string> HomeCan = new Dictionary<string, string> { { "light", "turn_on turn_off" }, { "switch", "turn_on turn_off" }, { "fan", "turn_on turn_off" }, { "input_boolean", "turn_on turn_off" }, { "scene", "turn_on" },
    { "climate", "turn_on turn_off set_temperature" }, { "media_player", "turn_on turn_off media_play media_pause volume_set" }, { "cover", "open_cover close_cover" }, { "lock", "lock" }, { "vacuum", "start return_to_base" } };
  static string[] HomeOpen() {
    if (!File.Exists(HomeFile)) throw new Exception("No smart home is connected.");
    try { return Utf8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(File.ReadAllText(HomeFile, Utf8)), null, DataProtectionScope.CurrentUser)).Split(new[] { ' ' }, 2); }
    catch { throw new Exception("The saved key no longer works on this PC. Disconnect the smart home and connect it again."); }
  }
  // Without https the key would travel in the open, so that is allowed only inside the home.
  static string HomeAddress(string s) {
    Uri u; IPAddress ip; Exception bad = new Exception("That is not the address of Home Assistant. It looks like http://homeassistant.local:8123");
    if (!Uri.TryCreate(s.Trim().TrimEnd('/'), UriKind.Absolute, out u) || u.UserInfo != "" || u.PathAndQuery != "/") throw bad;
    if (u.Scheme == "https") return u.GetLeftPart(UriPartial.Authority);
    if (u.Scheme != "http") throw bad; string h = u.DnsSafeHost.ToLowerInvariant(); bool near = h == "localhost" || h.EndsWith(".local");
    if (IPAddress.TryParse(h, out ip) && ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork) { byte[] b = ip.GetAddressBytes(); near = b[0] == 10 || b[0] == 127 || b[0] == 192 && b[1] == 168 || b[0] == 172 && b[1] >= 16 && b[1] < 32; }
    if (!near) throw bad; return u.GetLeftPart(UriPartial.Authority);
  }
  static string HomeCall(string address, string key, string path, string post) {
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; string none = "Home Assistant did not answer. Is it on, and is this computer at home on the same network?";
    try {
      HttpWebRequest q = (HttpWebRequest)WebRequest.Create(address + path); q.Timeout = q.ReadWriteTimeout = 12000; q.AllowAutoRedirect = false; q.Proxy = null; q.Headers["Authorization"] = "Bearer " + key; q.ContentType = "application/json";
      if (post != "") { byte[] b = Utf8.GetBytes(post); q.Method = "POST"; q.ContentLength = b.Length; using (Stream s = q.GetRequestStream()) s.Write(b, 0, b.Length); }
      using (HttpWebResponse w = (HttpWebResponse)q.GetResponse()) using (StreamReader r = new StreamReader(w.GetResponseStream(), Utf8)) {
        if ((int)w.StatusCode > 201) throw new Exception(none);
        char[] part = new char[65536]; StringBuilder all = new StringBuilder(); for (int n; all.Length < 8000000 && (n = r.Read(part, 0, part.Length)) > 0;) all.Append(part, 0, n); return all.ToString();
      }
    } catch (WebException e) {
      HttpWebResponse w = e.Response as HttpWebResponse; if (w != null && ((int)w.StatusCode == 401 || (int)w.StatusCode == 403)) throw new Exception("Home Assistant does not accept this key. Make a new one and connect again.");
      throw new Exception(none);
    }
  }
  static byte[] HomeAdd(string url, string key) {
    url = HomeAddress(url); if (!Regex.IsMatch(key, "^[A-Za-z0-9._~+/=-]{20,2000}\\z")) throw new Exception("Paste the long key from Home Assistant first.");
    HomeCall(url, key, "/api/", ""); File.WriteAllText(HomeFile, Convert.ToBase64String(ProtectedData.Protect(Utf8.GetBytes(url + " " + key), null, DataProtectionScope.CurrentUser)), Utf8); return Out(new { ok = true });
  }
  static byte[] HomeDo(string name, string kind, int count) {
    string type = name.Split('.')[0], can; if (!Regex.IsMatch(name, "^[a-z_]{2,20}\\.[a-z0-9_]{1,120}\\z") || kind == "" || !HomeCan.TryGetValue(type, out can) || Array.IndexOf(can.Split(' '), kind) < 0) throw new Exception("Sagi cannot do that with this device.");
    string more = ""; if (type == "light" && kind == "turn_on" && count > 0) more = ",\"brightness_pct\":" + Math.Min(count, 100);
    else if (kind == "set_temperature") { if (count < 5 || count > 95) throw new Exception("Which temperature?"); more = ",\"temperature\":" + count; }
    else if (kind == "volume_set") more = ",\"volume_level\":" + (Math.Min(count, 100) / 100.0).ToString(System.Globalization.CultureInfo.InvariantCulture);
    string[] h = HomeOpen(); HomeCall(h[0], h[1], "/api/services/" + type + "/" + kind, "{\"entity_id\":\"" + name + "\"" + more + "}"); return Out(new { ok = true });
  }

  // ---- songs: the videos that YouTube finds for these words
  static string Text(string url, string post, string agent) {
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    HttpWebRequest q = (HttpWebRequest)WebRequest.Create(url); q.Timeout = q.ReadWriteTimeout = 15000; q.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
    q.UserAgent = agent; q.Headers["Accept-Language"] = "en"; q.Headers["Cookie"] = "SOCS=CAI";
    if (post != "") { byte[] b = Utf8.GetBytes(post); q.Method = "POST"; q.ContentType = "application/json"; q.ContentLength = b.Length; using (Stream s = q.GetRequestStream()) s.Write(b, 0, b.Length); }
    using (WebResponse w = q.GetResponse()) using (StreamReader r = new StreamReader(w.GetResponseStream(), Utf8)) {
      char[] part = new char[65536]; StringBuilder all = new StringBuilder(); for (int n; all.Length < 8000000 && (n = r.Read(part, 0, part.Length)) > 0;) all.Append(part, 0, n); return all.ToString();
    }
  }
  static object At(object o, params string[] path) { foreach (string k in path) { Dictionary<string, object> d = o as Dictionary<string, object>; object v; if (d == null || !d.TryGetValue(k, out v)) return null; o = v; } return o; }
  const string Chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  // The spoken words of a YouTube video, from its captions.
  static byte[] Captions(string id) {
    if (!Regex.IsMatch(id, "^[\\w-]{11}$")) throw new Exception("Which video?"); string page; Dictionary<string, object> info;
    try {
      page = Text("https://www.youtube.com/watch?v=" + id, "", Chrome); Match key = Regex.Match(page, "\"INNERTUBE_API_KEY\":\\s*\"([\\w-]+)\"");
      info = Big().Deserialize<Dictionary<string, object>>(Text("https://www.youtube.com/youtubei/v1/player" + (key.Success ? "?key=" + key.Groups[1].Value : ""), "{\"context\":{\"client\":{\"clientName\":\"ANDROID\",\"clientVersion\":\"20.10.38\"}},\"videoId\":\"" + id + "\"}", "com.google.android.youtube/20.10.38 (Linux; U; Android 14)"));
    } catch { throw new Exception("YouTube could not be reached. Check your internet connection."); }
    string title = Convert.ToString(At(info, "videoDetails", "title")), by = Convert.ToString(At(info, "videoDetails", "author")), state = Convert.ToString(At(info, "playabilityStatus", "status")); int secs; int.TryParse(Convert.ToString(At(info, "videoDetails", "lengthSeconds")), out secs);
    System.Collections.IList l = At(info, "captions", "playerCaptionsTracklistRenderer", "captionTracks") as System.Collections.IList;
    if (l == null || l.Count == 0) throw new Exception(state != "OK" && state != "" ? "YouTube does not let Sagi read this video right now." : "This video has no captions, so Sagi cannot know what is said in it.");
    // Captions written by people are better than automatic ones, and English is best understood.
    object best = l.Cast<object>().OrderByDescending(x => (Convert.ToString(At(x, "kind")) == "asr" ? 0 : 2) + (Convert.ToString(At(x, "languageCode")).StartsWith("en") ? 1 : 0)).First(); string xml;
    try { Uri u = new Uri(new Uri("https://www.youtube.com"), Convert.ToString(At(best, "baseUrl")).Replace("&fmt=srv3", "")); if (u.Scheme != "https" || !u.Host.EndsWith(".youtube.com")) throw new Exception(); xml = Text(u.AbsoluteUri, "", Chrome); } catch { throw new Exception("YouTube did not give the words of this video."); }
    List<object> lines = new List<object>();
    foreach (Match m in Regex.Matches(xml, "<text start=\"([\\d.]+)\"[^>]*>([\\s\\S]*?)</text>")) { double at; double.TryParse(m.Groups[1].Value, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out at); string t = WebUtility.HtmlDecode(Regex.Replace(WebUtility.HtmlDecode(m.Groups[2].Value), "<[^>]+>", "")).Replace('\n', ' ').Trim(); if (t != "") lines.Add(new object[] { (int)at, t }); }
    if (lines.Count == 0) throw new Exception("YouTube did not give the words of this video.");
    return Utf8.GetBytes(Big().Serialize(new { title = title, by = by, seconds = secs, lang = Convert.ToString(At(best, "languageCode")), lines = lines }));
  }
  static JavaScriptSerializer Big() { JavaScriptSerializer j = new JavaScriptSerializer(); j.MaxJsonLength = 40000000; return j; }
  // A free picture from Wikimedia Commons, saved in Pictures.
  static byte[] SavePicture(string url, string name) {
    Uri u; if (!Uri.TryCreate(url, UriKind.Absolute, out u) || u.Scheme != "https" || !u.Host.EndsWith(".wikimedia.org", StringComparison.OrdinalIgnoreCase)) throw new Exception("Sagi saves pictures from Wikimedia only."); string e = Path.GetExtension(u.AbsolutePath).ToLowerInvariant(); if (!Regex.IsMatch(e, "^\\.(jpe?g|png|webp|gif)$")) throw new Exception("That is not a picture.");
    string n = Regex.Replace(name, "[^\\p{L}\\p{M}\\p{N} _-]+", " ").Trim(); if (n == "") n = "Picture"; if (n.Length > 60) n = n.Substring(0, 60).Trim(); string d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Sagi"); Directory.CreateDirectory(d); string f = Path.Combine(d, n + e); for (int i = 2; File.Exists(f); i++) f = Path.Combine(d, n + " " + i + e);
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; HttpWebRequest q = (HttpWebRequest)WebRequest.Create(u); q.Timeout = q.ReadWriteTimeout = 20000; q.UserAgent = "SagiAI/2 (https://github.com/Bhanu047/sagi-ai)"; MemoryStream m = new MemoryStream();
    try { using (WebResponse w = q.GetResponse()) using (Stream s = w.GetResponseStream()) { byte[] b = new byte[65536]; for (int k; (k = s.Read(b, 0, b.Length)) > 0;) { m.Write(b, 0, k); if (m.Length > 25000000) throw new Exception(); } } } catch { throw new Exception("The picture could not be downloaded."); }
    File.WriteAllBytes(f, m.ToArray()); return Ok(f);
  }
  static object[] Songs(string words) {
    if (words.Trim() == "" || words.Length > 200) throw new Exception("Which song?");
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    HttpWebRequest q = (HttpWebRequest)WebRequest.Create("https://www.youtube.com/results?sp=EgIQAQ%3D%3D&hl=en&search_query=" + Uri.EscapeDataString(words));
    q.Timeout = q.ReadWriteTimeout = 12000; q.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
    q.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"; q.Headers["Accept-Language"] = "en"; q.Headers["Cookie"] = "SOCS=CAI";
    string t;
    try {
      using (WebResponse w = q.GetResponse())
      using (StreamReader r = new StreamReader(w.GetResponseStream(), Utf8)) {
        char[] part = new char[65536]; StringBuilder all = new StringBuilder();
        for (int n; all.Length < 8000000 && (n = r.Read(part, 0, part.Length)) > 0;) all.Append(part, 0, n);
        t = all.ToString();
      }
    } catch { throw new Exception("YouTube could not be reached. Check your internet connection."); }
    List<object> l = new List<object>(); HashSet<string> had = new HashSet<string>();
    foreach (string p in Regex.Split(t, "\"videoRenderer\":").Skip(1)) {
      Match id = Regex.Match(p, "^\\{\"videoId\":\"([\\w-]{11})\""), name = Regex.Match(p, "\"title\":\\{\"runs\":\\[\\{\"text\":(\"(?:[^\"\\\\]|\\\\.)*\")");
      if (!id.Success || !had.Add(id.Groups[1].Value)) continue;
      string title = "a video"; if (name.Success) try { title = new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<string>(name.Groups[1].Value); } catch { }
      l.Add(new { id = id.Groups[1].Value, title = title.Length > 120 ? title.Substring(0, 120) : title }); if (l.Count == 10) break;
    }
    return l.ToArray();
  }
  // How loud the computer is playing right now, 0 to 1.
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Speakers { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevices { [PreserveSig] int EnumAudioEndpoints(int flow, int state, out IntPtr all); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice d); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice { [PreserveSig] int Activate(ref Guid id, int context, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMeter { [PreserveSig] int GetPeakValue(out float peak); }
  static double Sound() {
    IDevice d; object o; Guid g = typeof(IMeter).GUID; float f = 0, best = 0;
    if (((IDevices)new Speakers()).GetDefaultAudioEndpoint(0, 1, out d) != 0 || d == null || d.Activate(ref g, 23, IntPtr.Zero, out o) != 0) throw new Exception("This PC has no speaker.");
    for (int i = 0; i < 8; i++) { if (((IMeter)o).GetPeakValue(out f) != 0) throw new Exception("The sound could not be read."); best = Math.Max(best, f); System.Threading.Thread.Sleep(25); }
    return best;
  }
  // The K key starts a video on YouTube. It is pressed only when a YouTube page is in front.
  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  // Google Calendar saves with Ctrl+S, and Outlook sends with Ctrl+Enter. The key is pressed once, only after the owner said yes,
  // and only when that page is in front. ok = tried, done = it worked.
  static string Front() { StringBuilder s = new StringBuilder(400); GetWindowText(GetForegroundWindow(), s, 400); return s.ToString(); }
  static byte[] Page(string kind) {
    bool cal = kind == "save_event"; string t = Front();
    if (!Regex.IsMatch(t, cal ? "Calendar.*(Event details|Create event|New event)|(Event details|Create event|New event).*Calendar" : "(Compose|New message|\\(No subject\\)|Mail).*Outlook", RegexOptions.IgnoreCase)) return Out(new { ok = false, done = false });
    System.Threading.Thread.Sleep(2500); if (Front() != t) return Out(new { ok = false, done = false }); byte key = (byte)(cal ? 0x53 : 0x0D);
    keybd_event(0x11, 0x1D, 0, UIntPtr.Zero); keybd_event(key, 0, 0, UIntPtr.Zero); keybd_event(key, 0, 2, UIntPtr.Zero); keybd_event(0x11, 0x1D, 2, UIntPtr.Zero);
    for (int i = 0; i < 24; i++) { System.Threading.Thread.Sleep(250); if (Front() != t) return Out(new { ok = true, done = true }); }
    return Out(new { ok = true, done = false });
  }
  static bool PlayVideo() {
    StringBuilder s = new StringBuilder(400); GetWindowText(GetForegroundWindow(), s, 400);
    if (!Regex.IsMatch(s.ToString(), " - YouTube\\b")) return false;
    keybd_event(0x4B, 0x25, 0, UIntPtr.Zero); keybd_event(0x4B, 0x25, 2, UIntPtr.Zero); return true;
  }

  // ---- one picture of the screen where the mouse is
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT All, Work; public uint Flags; }
  [DllImport("user32")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32")] static extern IntPtr MonitorFromPoint(POINT p, uint how);
  [DllImport("user32")] static extern bool GetMonitorInfoW(IntPtr m, ref MONITORINFO i);
  [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  static byte[] Screenshot() {
    IntPtr was = IntPtr.Zero;
    try { was = SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
    try {
      POINT p; GetCursorPos(out p);
      MONITORINFO i = new MONITORINFO(); i.Size = Marshal.SizeOf(typeof(MONITORINFO));
      if (!GetMonitorInfoW(MonitorFromPoint(p, 1), ref i)) throw new Exception("The screen could not be read.");
      using (System.Drawing.Bitmap b = new System.Drawing.Bitmap(i.All.R - i.All.L, i.All.B - i.All.T)) {
        using (System.Drawing.Graphics g = System.Drawing.Graphics.FromImage(b)) g.CopyFromScreen(i.All.L, i.All.T, 0, 0, b.Size);
        MemoryStream m = new MemoryStream(); b.Save(m, System.Drawing.Imaging.ImageFormat.Png); return m.ToArray();
      }
    } finally { if (was != IntPtr.Zero) SetThreadDpiAwarenessContext(was); }
  }

  // ---- email accounts. The password is locked with the owner's Windows account.

  class Account { public int n; public string email; public string kind; public string imap; public string smtp; public string secret; }
  static string AccountFile { get { return Path.Combine(data, "mail.json"); } }
  static List<Account> Accounts() { return File.Exists(AccountFile) ? Json.Deserialize<List<Account>>(File.ReadAllText(AccountFile, Utf8)) : new List<Account>(); }
  static void SaveAccounts(List<Account> l) { File.WriteAllText(AccountFile, Json.Serialize(l), Utf8); }
  static Account Get(Dictionary<string, object> a) {
    string e = S(a, "email");
    Account x = Accounts().FirstOrDefault(k => k.email.Equals(e, StringComparison.OrdinalIgnoreCase));
    if (x == null) throw new Exception("That email account is not connected.");
    if (x.kind == "outlook") throw new Exception("Sagi cannot read Outlook email yet. It can only prepare new emails there.");
    return x;
  }
  static string Password(Account x) {
    try { return Utf8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(x.secret), null, DataProtectionScope.CurrentUser)); }
    catch { throw new Exception("The saved password for " + x.email + " no longer works on this PC. Remove the account and add it again."); }
  }
  static readonly Regex Address = new Regex(@"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$");

  static byte[] MailAdd(Dictionary<string, object> a) {
    string email = S(a, "email").Trim(), kind = S(a, "kind"), pass = Regex.Replace(S(a, "password"), @"\s", "");
    if (!Address.IsMatch(email)) throw new Exception("That does not look like an email address.");
    Account x = new Account { email = email, kind = kind };
    if (kind == "gmail") { x.imap = "imap.gmail.com:993"; x.smtp = "smtp.gmail.com:587"; }
    else if (kind == "yahoo") { x.imap = "imap.mail.yahoo.com:993"; x.smtp = "smtp.mail.yahoo.com:587"; }
    else if (kind == "other") { x.imap = S(a, "imap"); x.smtp = S(a, "smtp"); }
    else if (kind != "outlook") throw new Exception("Sagi does not know this kind of email.");
    if (kind != "outlook") {
      if (pass.Length < 6) throw new Exception("Paste the app password first.");
      using (Imap m = new Imap(x.imap)) m.Login(email, pass);
      x.secret = Convert.ToBase64String(ProtectedData.Protect(Utf8.GetBytes(pass), null, DataProtectionScope.CurrentUser));
    }
    List<Account> l = Accounts();
    x.n = l.Count == 0 ? 1 : l.Max(k => k.n) + 1;
    l.RemoveAll(k => k.email.Equals(email, StringComparison.OrdinalIgnoreCase));
    l.Add(x); SaveAccounts(l);
    return Out(new { ok = true });
  }
  static byte[] MailDel(string email) {
    List<Account> l = Accounts();
    l.RemoveAll(k => k.email.Equals(email, StringComparison.OrdinalIgnoreCase)); SaveAccounts(l);
    return Out(new { ok = true });
  }

  // ---- email: reading, over IMAP with TLS

  class Reply { public string Text = ""; public List<byte[]> Data = new List<byte[]>(); }

  class Imap : IDisposable {
    readonly TcpClient tcp;
    readonly SslStream s;
    readonly byte[] buf = new byte[16384];
    int have, at, tag;

    public Imap(string server) {
      string[] p = server.Split(':');
      IPAddress[] all = new IPAddress[0];
      try { all = Dns.GetHostAddresses(p[0]); } catch { }
      foreach (IPAddress ip in all.OrderBy(x => x.AddressFamily == AddressFamily.InterNetwork ? 0 : 1)) {
        TcpClient t = new TcpClient(ip.AddressFamily);
        try { if (t.ConnectAsync(ip, int.Parse(p[1])).Wait(8000)) { tcp = t; break; } } catch { }
        t.Close();
      }
      if (tcp == null) throw new Exception("I could not reach " + p[0] + ". Check your internet connection.");
      tcp.ReceiveTimeout = tcp.SendTimeout = 30000;
      s = new SslStream(tcp.GetStream());
      s.AuthenticateAsClient(p[0], null, SslProtocols.Tls12, false);
      Line(new Reply());
    }
    public void Dispose() { try { Send("Z LOGOUT\r\n"); } catch { } try { s.Dispose(); } catch { } tcp.Close(); }

    int Byte() {
      if (at == have) { have = s.Read(buf, 0, buf.Length); at = 0; if (have <= 0) throw new Exception("The email server closed the connection."); }
      return buf[at++];
    }
    void Send(string t) { byte[] b = Encoding.UTF8.GetBytes(t); s.Write(b, 0, b.Length); s.Flush(); }
    // Reads one answer. Long parts come as {size} followed by that many bytes.
    void Line(Reply r) {
      for (;;) {
        StringBuilder l = new StringBuilder();
        for (int c = Byte(); c != '\n'; c = Byte()) { if (c != '\r') l.Append((char)c); if (l.Length > 20000000) throw new Exception("The email server sent too much."); }
        string t = l.ToString();
        Match m = Regex.Match(t, @"\{(\d+)\}$");
        if (!m.Success) { r.Text += t; return; }
        int n = int.Parse(m.Groups[1].Value);
        if (n > 40000000) throw new Exception("That email is too big.");
        r.Text += t.Substring(0, m.Index) + " ";
        byte[] d = new byte[n];
        for (int i = 0; i < n;) { if (at == have) { d[i++] = (byte)Byte(); continue; } int k = Math.Min(n - i, have - at); Buffer.BlockCopy(buf, at, d, i, k); at += k; i += k; }
        r.Data.Add(d);
      }
    }
    static bool Plain(string v) { return v.All(c => c >= 32 && c < 127); }
    public static string Q(string v) { return "\"" + v.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\""; }

    // Each part is sent as it is, except parts marked with \u0001: text with special letters, which has its own form.
    public List<Reply> Run(params string[] parts) {
      string id = "A" + (++tag);
      StringBuilder line = new StringBuilder(id);
      foreach (string p in parts) {
        line.Append(' ');
        if (!p.StartsWith("\u0001")) { line.Append(p); continue; }
        string v = Regex.Replace(p.Substring(1), @"[\u0000-\u001f]", " ");
        if (Plain(v)) { line.Append(Q(v)); continue; }
        line.Append("{" + Encoding.UTF8.GetByteCount(v) + "}\r\n"); Send(line.ToString()); line.Clear();
        Reply go = new Reply(); Line(go); if (!go.Text.StartsWith("+")) throw new Exception("The email server did not accept that search.");
        line.Append(v);
      }
      Send(line + "\r\n");
      List<Reply> all = new List<Reply>();
      for (;;) {
        Reply r = new Reply(); Line(r);
        if (!r.Text.StartsWith(id + " ")) { all.Add(r); continue; }
        string rest = r.Text.Substring(id.Length + 1);
        if (rest.StartsWith("OK", StringComparison.OrdinalIgnoreCase)) return all;
        throw new Exception("The email server said: " + Regex.Replace(rest, @"^\w+\s*(\[[^\]]*\]\s*)?", ""));
      }
    }
    public void Login(string user, string pass) {
      try { Run("LOGIN", "\u0001" + user, "\u0001" + pass); }
      catch (IOException) { throw; }
      catch (Exception e) { throw new Exception("Signing in did not work. Check the email address and the app password. " + e.Message); }
    }
    // The real name of a special folder, such as "[Gmail]/Trash".
    public string Special(string mark, params string[] names) {
      string byName = null;
      foreach (Reply r in Run("LIST", "\"\"", "\"*\"")) {
        Match m = Regex.Match(r.Text, "^\\* LIST \\(([^)]*)\\) (?:\"(?:[^\"\\\\]|\\\\.)*\"|NIL) (\"(?:[^\"\\\\]|\\\\.)*\"|\\S+)?");
        if (!m.Success) continue;
        string n = r.Data.Count > 0 ? Encoding.UTF8.GetString(r.Data[0]) : m.Groups[2].Value;
        if (n.StartsWith("\"")) n = Regex.Replace(n.Substring(1, n.Length - 2), @"\\(.)", "$1");
        if (Regex.IsMatch(m.Groups[1].Value, "\\\\" + mark + "\\b", RegexOptions.IgnoreCase)) return n;
        if (names.Contains(n, StringComparer.OrdinalIgnoreCase)) byName = n;
      }
      if (byName == null) throw new Exception("I could not find the " + mark + " folder in this email account.");
      return byName;
    }
    public void Folder(string which, bool change) {
      string n = which == "sent" ? Special("Sent", "Sent", "Sent Mail", "Sent Items") : "INBOX";
      Run(change ? "SELECT" : "EXAMINE", "\u0001" + n);
    }
  }

  static Imap Enter(Account x) { Imap m = new Imap(x.imap); try { m.Login(x.email, Password(x)); return m; } catch { m.Dispose(); throw; } }

  static byte[] MailList(Dictionary<string, object> a) {
    Account x = Get(a);
    using (Imap m = Enter(x)) {
      m.Folder(S(a, "folder"), false);
      List<string> c = new List<string>();
      if (S(a, "unread") == "True") c.Add("UNSEEN");
      if (S(a, "from").Trim() != "") { c.Add("FROM"); c.Add("\u0001" + S(a, "from").Trim()); }
      foreach (string w in Regex.Split(S(a, "words"), @"[\s,;""]+").Where(k => k.Length > 1).Take(6)) { c.Add("TEXT"); c.Add("\u0001" + w); }
      int days = N(a, "days", 0, 3650);
      if (days > 0) { c.Add("SINCE"); c.Add(DateTime.Now.AddDays(-days).ToString("dd-MMM-yyyy", System.Globalization.CultureInfo.InvariantCulture)); }
      if (c.Count == 0) c.Add("ALL");
      if (c.Any(p => p.Any(k => k > 126))) { c.Insert(0, "UTF-8"); c.Insert(0, "CHARSET"); }
      c.Insert(0, "UID SEARCH");
      List<long> ids = new List<long>();
      foreach (Reply r in m.Run(c.ToArray())) if (r.Text.StartsWith("* SEARCH", StringComparison.OrdinalIgnoreCase)) foreach (Match k in Regex.Matches(r.Text.Substring(8), @"\d+")) ids.Add(long.Parse(k.Value));
      ids.Sort();
      int total = ids.Count;
      ids = ids.Skip(Math.Max(0, total - N(a, "count", 10, 25))).ToList();
      List<object> items = new List<object>();
      if (ids.Count > 0)
        foreach (Reply r in m.Run("UID FETCH", string.Join(",", ids), "(UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])")) {
          Match u = Regex.Match(r.Text, @"\bUID (\d+)");
          if (u.Success && r.Data.Count > 0) items.Add(new { id = long.Parse(u.Groups[1].Value), seen = r.Text.IndexOf("\\Seen", StringComparison.OrdinalIgnoreCase) >= 0, head = Convert.ToBase64String(r.Data[0]) });
        }
      return Out(new { total = total, items = items });
    }
  }
  static string Uid(Dictionary<string, object> a) { string u = S(a, "id"); if (!Regex.IsMatch(u, @"^\d{1,10}$")) throw new Exception("That is not an email number."); return u; }
  static byte[] MailGet(Dictionary<string, object> a, string part) {
    using (Imap m = Enter(Get(a))) {
      m.Folder(S(a, "folder"), false);
      foreach (Reply r in m.Run("UID FETCH", Uid(a), "(" + part + ")")) if (r.Data.Count > 0) return r.Data[0];
    }
    throw new Exception("I could not find that email. It may have been moved or deleted.");
  }
  static byte[] MailTrash(Dictionary<string, object> a) {
    using (Imap m = Enter(Get(a))) {
      string bin = m.Special("Trash", "Trash", "Deleted Items", "Bin");
      m.Folder(S(a, "folder"), true);
      m.Run("UID MOVE", Uid(a), "\u0001" + bin);
    }
    return Out(new { ok = true });
  }

  // ---- email: sending, over SMTP with TLS

  static byte[] MailSend(Dictionary<string, object> a) {
    Account x = Get(a);
    string[] to = S(a, "to").Split(',', ';').Select(k => k.Trim()).Where(k => k != "").ToArray();
    if (to.Length == 0) throw new Exception("No email address was given.");
    if (to.Length > 20) throw new Exception("Sagi sends to 20 people at most.");
    foreach (string t in to) if (!Address.IsMatch(t)) throw new Exception("\"" + t + "\" is not an email address.");
    string[] p = x.smtp.Split(':');
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    using (MailMessage m = new MailMessage())
    using (SmtpClient c = new SmtpClient(p[0], int.Parse(p[1]))) {
      m.From = new MailAddress(x.email, Regex.Replace(S(a, "name"), @"[\r\n""<>]", " ").Trim(), Encoding.UTF8);
      foreach (string t in to) m.To.Add(new MailAddress(t));
      m.SubjectEncoding = m.BodyEncoding = Encoding.UTF8;
      m.Subject = Regex.Replace(S(a, "subject"), @"\s+", " ").Trim();
      m.Body = S(a, "body").Replace("\r\n", "\n").Replace("\n", "\r\n");
      string reply = S(a, "reply");
      if (Regex.IsMatch(reply, @"^<[^<>\s]{3,500}>$")) { m.Headers.Add("In-Reply-To", reply); m.Headers.Add("References", reply); }
      c.EnableSsl = true; c.Timeout = 30000; c.UseDefaultCredentials = false;
      c.Credentials = new NetworkCredential(x.email, Password(x));
      try { c.Send(m); } catch (SmtpException e) { throw new Exception("The email was not sent. " + (e.InnerException ?? e).Message); }
    }
    return Out(new { ok = true });
  }
}
