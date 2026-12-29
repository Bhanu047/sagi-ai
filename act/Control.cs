// More control of this Windows PC: any key or shortcut, the mouse, closing many programs at once,
// Wi-Fi, Bluetooth, dark mode, the wallpaper, and the volume of one program.
// The page asks the owner first for anything risky. These limits stay here too:
// Sagi never presses keys or clicks in a terminal or a password manager, and never closes them.
// C# 5 only: start.ps1 compiles it with Windows' own compiler.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

public static partial class SagiAct {
  // ---- any key or shortcut, like "ctrl+shift+t" or "down"
  static readonly Dictionary<string, ushort> Named = new Dictionary<string, ushort> {
    { "enter", 13 }, { "tab", 9 }, { "escape", 27 }, { "space", 32 }, { "backspace", 8 }, { "delete", 46 }, { "insert", 45 },
    { "home", 36 }, { "end", 35 }, { "page_up", 33 }, { "page_down", 34 }, { "up", 38 }, { "down", 40 }, { "left", 37 }, { "right", 39 },
    { "print_screen", 44 }, { "menu", 93 }
  };
  static readonly Dictionary<string, ushort> Mods = new Dictionary<string, ushort> { { "ctrl", 17 }, { "shift", 16 }, { "alt", 18 }, { "win", 0x5B } };
  static ushort[] Combo(string combo) {
    List<ushort> l = new List<ushort>(); string[] p = (combo ?? "").ToLowerInvariant().Split('+'); ushort v;
    for (int i = 0; i < p.Length; i++) {
      string k = p[i].Trim(); bool last = i == p.Length - 1;
      if (!last) { if (!Mods.TryGetValue(k, out v) || l.Contains(v)) throw new Exception("Sagi cannot press that key."); l.Add(v); continue; }
      if (Named.TryGetValue(k, out v)) l.Add(v);
      else if (k.Length == 1 && k[0] >= 'a' && k[0] <= 'z') l.Add((ushort)(k[0] - 'a' + 65));
      else if (k.Length == 1 && k[0] >= '0' && k[0] <= '9') l.Add((ushort)(k[0] - '0' + 48));
      else if (k.Length >= 2 && k.Length <= 3 && k[0] == 'f' && k.Substring(1).All(char.IsDigit) && int.Parse(k.Substring(1)) >= 1 && int.Parse(k.Substring(1)) <= 24) l.Add((ushort)(0x6F + int.Parse(k.Substring(1))));
      else if (Mods.TryGetValue(k, out v) && p.Length == 1) l.Add(v);
      else throw new Exception("Sagi cannot press that key.");
    }
    if (l.Count == 0) throw new Exception("Which key?");
    if (l.Contains(17) && l.Contains(18) && l.Contains(46)) throw new Exception("Only you can press Ctrl + Alt + Delete.");
    return l.ToArray();
  }
  static byte[] PressKeys(string combo, string name, int times) {
    ushort[] keys = Combo(combo); times = Math.Max(1, Math.Min(30, times));
    IntPtr h = Target(name); if (Shells.Contains(Program(h).Replace(" ", ""))) throw new Exception("For your safety, Sagi does not press keys in " + Title(h) + ".");
    if (GetForegroundWindow() != h) { if (IsIconic(h)) ShowWindow(h, 9); Keys(18); SetForegroundWindow(h); for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) System.Threading.Thread.Sleep(50); System.Threading.Thread.Sleep(150); }
    if (GetForegroundWindow() != h) throw new Exception("Windows did not let Sagi go to " + Title(h) + ". Click in that window once, and ask again.");
    for (int i = 0; i < times; i++) { if (GetForegroundWindow() != h) throw new Exception("Another window came to the front, so Sagi stopped."); Keys(keys); System.Threading.Thread.Sleep(40); }
    return Out(new { ok = true, title = Title(h) });
  }

  // ---- the mouse, where it is now: click, right-click, double-click, scroll
  [DllImport("user32")] static extern bool GetCursorPos(out PT p);
  [DllImport("user32")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr h, uint how);
  [StructLayout(LayoutKind.Sequential)] struct PT { public int X, Y; }
  static void Mouse(uint flags, int data) { Input[] l = new Input[1]; l[0].Type = 0; l[0].U.M.Flags = flags; l[0].U.M.Data = (uint)data; SendInput(1, l, Marshal.SizeOf(typeof(Input))); }
  static byte[] MouseDo(string kind, int n) {
    PT p; if (!GetCursorPos(out p)) throw new Exception("Sagi could not find the mouse.");
    IntPtr h = GetAncestor(WindowFromPoint(p), 2); string prog = Program(h).Replace(" ", "").ToLowerInvariant();
    if (h != IntPtr.Zero && Shells.Contains(prog)) throw new Exception("For your safety, Sagi does not click in " + Title(h) + ".");
    n = Math.Max(1, Math.Min(20, n));
    switch (kind) {
      case "click": Mouse(2, 0); Mouse(4, 0); break;
      case "double": Mouse(2, 0); Mouse(4, 0); System.Threading.Thread.Sleep(60); Mouse(2, 0); Mouse(4, 0); break;
      case "right": Mouse(8, 0); Mouse(0x10, 0); break;
      case "middle": Mouse(0x20, 0); Mouse(0x40, 0); break;
      case "scroll_up": for (int i = 0; i < n; i++) { Mouse(0x800, 120 * 3); System.Threading.Thread.Sleep(30); } break;
      case "scroll_down": for (int i = 0; i < n; i++) { Mouse(0x800, -120 * 3); System.Threading.Thread.Sleep(30); } break;
      case "scroll_left": for (int i = 0; i < n; i++) { Mouse(0x1000, -120 * 3); System.Threading.Thread.Sleep(30); } break;
      case "scroll_right": for (int i = 0; i < n; i++) { Mouse(0x1000, 120 * 3); System.Threading.Thread.Sleep(30); } break;
      default: throw new Exception("Sagi cannot do that with the mouse.");
    }
    return Out(new { ok = true, title = Title(h) });
  }

  // ---- close many programs at once. First the list for the owner, then only the windows on that list.
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  static string Class(IntPtr h) { StringBuilder s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public class OpenWin { public string id { get; set; } public string name { get; set; } public string app { get; set; } }
  static List<OpenWin> OpenWindows(string keep) {
    string[] k = (keep ?? "").ToLowerInvariant().Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries).Select(x => x.Trim()).Where(x => x != "").ToArray();
    List<OpenWin> l = new List<OpenWin>();
    EnumWindows(delegate(IntPtr h, IntPtr x) {
      if (!IsWindowVisible(h) || (GetWindowLong(h, -20) & 0x80) != 0 || GetWindow(h, 4) != IntPtr.Zero) return true;
      string t = Title(h), p = Program(h).ToLowerInvariant(), c = Class(h);
      if (t == "" || p == "" || c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Windows.UI.Core.CoreWindow" || p == "sagi" || p == "textinputhost" || p == "shellexperiencehost" || p == "searchhost" || p == "startmenuexperiencehost" || System.Text.RegularExpressions.Regex.IsMatch(t, "^Sagi( AI)?( |$)")) return true;
      if (Shells.Contains(p.Replace(" ", ""))) return true; // a terminal may be running something
      foreach (string w in k) if (t.ToLowerInvariant().Contains(w) || p.Contains(w.Replace(" ", "")) || w == "word" && p == "winword") return true;
      OpenWin o = new OpenWin(); o.id = h.ToInt64().ToString(); o.name = t; o.app = p; l.Add(o); return true;
    }, IntPtr.Zero);
    return l;
  }
  static byte[] CloseAll(string keep, string ids) {
    List<OpenWin> now = OpenWindows(keep);
    if (ids == "") return Out(new { items = now });
    HashSet<string> ok = new HashSet<string>(ids.Split(',')); int n = 0;
    foreach (OpenWin w in now) if (ok.Contains(w.id)) { PostMessage(new IntPtr(long.Parse(w.id)), 0x10, IntPtr.Zero, IntPtr.Zero); n++; }
    return Out(new { ok = true, closed = n });
  }

  // ---- Wi-Fi and Bluetooth, through Windows' own radio switch (no administrator needed), dark mode and the wallpaper
  const string Radios = @"$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|select -First 1
function W($op,$t){$k=$as.MakeGenericMethod($t).Invoke($null,@($op));$k.Wait(-1)|Out-Null;$k.Result}
[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]|Out-Null
[Windows.Devices.Radios.RadioAccessStatus,Windows.System.Devices,ContentType=WindowsRuntime]|Out-Null
if((W ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])) -ne 'Allowed'){exit 4}
$all=W ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
$r=@($all|?{$_.Kind -eq '{KIND}'})
if($r.Count -eq 0){exit 3}
foreach($x in $r){if((W ($x.SetStateAsync('{STATE}')) ([Windows.Devices.Radios.RadioAccessStatus])) -ne 'Allowed'){exit 4}}
exit 0";
  [DllImport("user32", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW")] static extern bool SystemParametersInfoS(uint a, uint b, string c, uint d);
  [DllImport("user32", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")] static extern IntPtr SendMessageTimeoutS(IntPtr h, uint m, IntPtr w, string l, uint flags, uint ms, IntPtr result);
  static readonly string[] Pictures = { "jpg", "jpeg", "png", "bmp" };
  static byte[] Switch(string kind, string path) {
    switch (kind) {
      case "wifi_on": case "wifi_off": case "bluetooth_on": case "bluetooth_off": {
        string s = Radios.Replace("{KIND}", kind.StartsWith("wifi") ? "WiFi" : "Bluetooth").Replace("{STATE}", kind.EndsWith("_on") ? "On" : "Off");
        ProcessStartInfo i = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"), "-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand " + Convert.ToBase64String(Encoding.Unicode.GetBytes(s)));
        i.UseShellExecute = false; i.CreateNoWindow = true;
        using (Process p = Process.Start(i)) {
          if (!p.WaitForExit(20000)) { try { p.Kill(); } catch { } throw new Exception("Windows took too long."); }
          string what = kind.StartsWith("wifi") ? "Wi-Fi" : "Bluetooth";
          if (p.ExitCode == 3) throw new Exception("This PC has no " + what + ".");
          if (p.ExitCode == 4) throw new Exception("Windows did not let Sagi switch " + what + ". Turn on \"Let apps control device radios\" in Settings, Privacy, Radios.");
          if (p.ExitCode != 0) throw new Exception("Windows did not switch " + what + ".");
        }
        break;
      }
      case "dark_on": case "dark_off": {
        int light = kind == "dark_on" ? 0 : 1;
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) { k.SetValue("AppsUseLightTheme", light, RegistryValueKind.DWord); k.SetValue("SystemUsesLightTheme", light, RegistryValueKind.DWord); }
        SendMessageTimeoutS(new IntPtr(0xFFFF), 0x1A, IntPtr.Zero, "ImmersiveColorSet", 2, 1000, IntPtr.Zero);
        break;
      }
      case "wallpaper": {
        string f = Resolve(path); if (!File.Exists(f)) throw new Exception("That picture is not there.");
        if (Array.IndexOf(Pictures, Ext(f).ToLowerInvariant()) < 0) throw new Exception("Windows can use a JPG, PNG or BMP picture as the wallpaper.");
        if (!SystemParametersInfoS(20, 0, f, 3)) throw new Exception("Windows did not change the wallpaper.");
        return Ok(f);
      }
      default: throw new Exception("Sagi cannot switch that.");
    }
    return Out(new { ok = true });
  }

  // ---- the volume of one program (Windows' volume mixer)
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator { int NotUsed(int a, int b, out IntPtr c); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 { int NotUsed1(); int NotUsed2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int NotUsed0(); [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n); int NotUsed2(); int NotUsed3(); int NotUsed4(); int NotUsed5(); int NotUsed6(); int NotUsed7(); int NotUsed8();
    int NotUsed9(); int NotUsed10(); [PreserveSig] int GetProcessId(out uint id);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6F0DE2F5C0F0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume { [PreserveSig] int SetMasterVolume(float v, ref Guid g); [PreserveSig] int GetMasterVolume(out float v); [PreserveSig] int SetMute(bool m, ref Guid g); [PreserveSig] int GetMute(out bool m); }
  static byte[] AppVolume(string name, string kind, int n) {
    string want = (name ?? "").Trim().ToLowerInvariant().Replace(" ", ""); if (want == "") throw new Exception("Which program?");
    if (want == "word") want = "winword"; if (want == "edge" || want == "microsoftedge") want = "msedge";
    IMMDeviceEnumerator en = (IMMDeviceEnumerator)new MMDeviceEnumerator(); IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) throw new Exception("This PC has no speakers turned on.");
    Guid iid = typeof(IAudioSessionManager2).GUID; object o; if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) throw new Exception("Windows did not show the volume mixer.");
    IAudioSessionEnumerator all; ((IAudioSessionManager2)o).GetSessionEnumerator(out all); int count; all.GetCount(out count);
    List<string> seen = new List<string>(); int hit = 0; float level = -1; bool muted = false; Guid none = Guid.Empty;
    for (int i = 0; i < count; i++) {
      IAudioSessionControl2 s; if (all.GetSession(i, out s) != 0 || s == null) continue; uint pid; s.GetProcessId(out pid); if (pid == 0) continue;
      string prog = ""; try { using (Process p = Process.GetProcessById((int)pid)) prog = p.ProcessName.ToLowerInvariant(); } catch { continue; }
      seen.Add(prog); if (!prog.Contains(want) && !want.Contains(prog)) continue;
      ISimpleAudioVolume v = (ISimpleAudioVolume)s; float now; v.GetMasterVolume(out now);
      if (kind == "set") now = Math.Max(0, Math.Min(100, n)) / 100f; else if (kind == "up") now = Math.Min(1, now + .15f); else if (kind == "down") now = Math.Max(0, now - .15f);
      if (kind == "mute" || kind == "unmute") v.SetMute(kind == "mute", ref none); else { v.SetMasterVolume(now, ref none); if (now > 0) v.SetMute(false, ref none); }
      v.GetMasterVolume(out level); v.GetMute(out muted); hit++;
    }
    if (hit == 0) throw new Exception(seen.Count == 0 ? "No program is playing sound right now." : name + " is not playing sound. These are: " + string.Join(", ", seen.Distinct().Take(8).ToArray()) + ".");
    return Out(new { ok = true, level = (int)Math.Round(level * 100), muted = muted });
  }
}
