// Sagi Pilot on Windows: she reads the buttons, boxes and menus of a window, the way screen readers do (UI Automation),
// and clicks, types and presses keys there, one step at a time, for the owner.
// Limits that the page cannot remove: no terminals, no password managers, no banks, no sign-in or payment pages,
// never a password box, at most 60 steps for one request, and Esc pressed twice stops everything at once.
// The page asks the owner Yes before a step that sends, buys, pays, deletes or posts; this file asks for that Yes too.
// start.ps1 compiles it with Windows' own C# compiler, so it uses C# 5 only.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

public static class SagiPilot {
  static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
  static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
  static byte[] Out(object o) { return Utf8.GetBytes(Json.Serialize(o)); }

  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
  delegate bool EachWindow(IntPtr h, IntPtr x);
  [DllImport("user32")] static extern bool EnumWindows(EachWindow f, IntPtr x);
  [StructLayout(LayoutKind.Sequential)] struct KeyIn { public ushort Vk, Scan; public uint Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)] struct MouseIn { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Explicit)] struct Either { [FieldOffset(0)] public MouseIn M; [FieldOffset(0)] public KeyIn K; }
  [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public Either U; }
  [DllImport("user32", SetLastError = true)] static extern uint SendInput(uint n, Input[] l, int size);

  // Programs Sagi never drives: shells, system tools, password managers, the sign-in and safety windows of Windows.
  // Keep this list exactly equal to Shells in act/Act.cs: shells, system tools, password managers, sign-in windows and Sagi itself.
  static readonly HashSet<string> Never = new HashSet<string>("cmd powershell pwsh powershell_ise windowsterminal wt conhost openconsole regedit mmc taskmgr putty mintty bash wsl ubuntu consent credentialuibroker lockapp logonui keepass keepassxc 1password bitwarden lastpass dashlane nordpass enpass roboform proton-pass protonpass securityhealthsystray sechealthui sagi".Split(' '), StringComparer.OrdinalIgnoreCase);
  // Windows whose title shows money or passwords: banks, payments, sign-in pages.
  static readonly Regex Money = new Regex(@"\b(?:bank|banking|net ?banking|paypal|venmo|zelle|cash ?app|wise|revolut|stripe|coinbase|binance|kraken|metamask|wallet|crypto|brokerage|robinhood|fidelity|vanguard|schwab|etrade|zerodha|groww|upi|paytm|phonepe|gpay|google pay|checkout|payment|pay now|sign in|sign-in|signin|log in|login|password|passwort|contraseña|mot de passe|2fa|two-factor|verification code)\b", RegexOptions.IgnoreCase);
  // A press that sends, buys, pays, deletes, posts or cannot be undone needs the owner's Yes.
  public static readonly Regex Risky = new Regex(@"\b(?:send|sent|post|publish|tweet|reply all|reply|submit|buy|purchase|order|place order|pay|checkout|check out|donate|transfer|confirm|delete|remove|erase|discard|empty|uninstall|format|reset|unsubscribe|sign out|log out|accept|agree|allow|install|share|upload|book|reserve|subscribe|apply|save changes|overwrite|replace|end call|leave|block|report)\b", RegexOptions.IgnoreCase);

  static string Title(IntPtr h) { StringBuilder s = new StringBuilder(400); GetWindowText(h, s, 400); return s.ToString(); }
  static string Program(IntPtr h) { try { uint id; GetWindowThreadProcessId(h, out id); using (Process p = Process.GetProcessById((int)id)) return p.ProcessName; } catch { return ""; } }

  // A control, its dialog, the window title or the program name can all show that a step changes or sends something.
  static bool Risk(string text) { return !string.IsNullOrEmpty(text) && (Risky.IsMatch(text) || Money.IsMatch(text)); }
  static bool RiskyAt(string name, AutomationElement e) {
    if (Risk(name)) return true;
    if (win != IntPtr.Zero && (Risk(Title(win)) || Risk(Program(win)))) return true;
    try {
      AutomationElement x = e;
      for (int k = 0; k < 8 && x != null; k++) {
        if (Risk(x.Current.Name ?? "")) return true;
        AutomationElement p = TreeWalker.ControlViewWalker.GetParent(x);
        if (p == null || Automation.Compare(p, AutomationElement.RootElement)) break;
        x = p;
      }
    } catch { }
    return false;
  }

  // One request of the owner is one "turn". Esc twice stops that turn; the next request starts fresh.
  static IntPtr win = IntPtr.Zero; static List<AutomationElement> seen = new List<AutomationElement>(); static string turn = "", stopped = ""; static int steps;
  static readonly object gate = new object();

  public static byte[] Do(string op, string body) {
    Dictionary<string, object> a = Json.Deserialize<Dictionary<string, object>>(body) ?? new Dictionary<string, object>();
    string t = S(a, "turn"); if (t == "") throw new Exception("Pilot needs the request it belongs to.");
    lock (gate) {
      if (t != turn) { turn = t; steps = 0; seen.Clear(); }
      if (stopped == t) throw new Exception("The owner pressed Esc twice and stopped Sagi Pilot. Do nothing more for this request, and say that you stopped.");
      Watch();
      switch (op) {
        case "pilot_look": return Look(S(a, "name"));
        case "pilot_what": return What(N(a, "number"));
        case "pilot_do": return Act(N(a, "number"), S(a, "kind"), S(a, "text"), a.ContainsKey("yes") && a["yes"] is bool && (bool)a["yes"]);
        case "pilot_end": Bar(false); return Out(new { ok = true });
      }
    }
    throw new Exception("Sagi does not know how to do that.");
  }
  static string S(Dictionary<string, object> a, string k) { object v; return a.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : ""; }
  static int N(Dictionary<string, object> a, string k) { int n; return int.TryParse(S(a, k), out n) ? n : 0; }

  // The window to work in: the one named, or else the one in front that is not Sagi.
  static IntPtr Find(string name) {
    IntPtr best = IntPtr.Zero; string n = name.Trim().ToLowerInvariant();
    EnumWindows(delegate(IntPtr h, IntPtr x) {
      if (!IsWindowVisible(h) || (GetWindowLong(h, -20) & 0x80) != 0) return true;
      string ti = Title(h), p = Program(h).ToLowerInvariant();
      if (ti == "" || ti == "Program Manager" || p == "" || p == "textinputhost" || p == "shellexperiencehost" || p == "searchhost" || p == "startmenuexperiencehost" || p == "sagi" || p == "msedgewebview2" && ti.StartsWith("Sagi")) return true;
      if (n != "" && !ti.ToLowerInvariant().Contains(n) && !p.Contains(n.Replace(" ", ""))) return true;
      if (n == "" && IsIconic(h)) return true;
      best = h; return false;
    }, IntPtr.Zero);
    if (best == IntPtr.Zero) throw new Exception(n == "" ? "No window is open for Sagi to work in." : "I could not find a window called " + name + ". Open it first.");
    return best;
  }
  static void Safe(IntPtr h) {
    string p = Program(h), ti = Title(h);
    if (Never.Contains(p.Replace(" ", ""))) throw new Exception("For your safety, Sagi Pilot does not work in " + (ti == "" ? p : ti) + ".");
    if (Money.IsMatch(ti)) throw new Exception("For your safety, Sagi Pilot does not work in banking, payment, password or sign-in windows. Please do this part yourself.");
  }
  static void Front(IntPtr h) {
    if (GetForegroundWindow() == h) return;
    if (IsIconic(h)) ShowWindow(h, 9);
    Key(18); SetForegroundWindow(h); // Alt first: Windows lets a program bring another one forward then
    for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) Thread.Sleep(50);
    Thread.Sleep(150);
  }

  static readonly ControlType[] Useful = { ControlType.Button, ControlType.Edit, ControlType.Document, ControlType.CheckBox, ControlType.RadioButton, ControlType.ComboBox, ControlType.ListItem, ControlType.MenuItem, ControlType.Hyperlink, ControlType.TabItem, ControlType.TreeItem, ControlType.Slider, ControlType.Spinner, ControlType.SplitButton, ControlType.DataItem, ControlType.Text, ControlType.Image };
  static string Kind(ControlType c) { string s = c.ProgrammaticName.Replace("ControlType.", ""); return Regex.Replace(s, "([a-z])([A-Z])", "$1 $2").ToLowerInvariant(); }

  // What is in the window, numbered. Text in password boxes is never read.
  static byte[] Look(string name) {
    IntPtr h = name.Trim() == "" && win != IntPtr.Zero && IsWindow(win) ? win : Find(name);
    Safe(h); win = h; Bar(true);
    seen = new List<AutomationElement>(); StringBuilder o = new StringBuilder();
    AutomationElement root = AutomationElement.FromHandle(h); int pid = root.Current.ProcessId;
    // An open menu, a "Save As" window or a message from the same program comes first: that is what is in front.
    try {
      List<AutomationElement> menus = new List<AutomationElement>();
      foreach (AutomationElement top in AutomationElement.RootElement.FindAll(TreeScope.Children, new PropertyCondition(AutomationElement.ProcessIdProperty, pid))) {
        if (top.Current.NativeWindowHandle == h.ToInt32() || !Shown(top)) continue;
        ControlType ct = top.Current.ControlType; string cls = top.Current.ClassName ?? "";
        // New Windows apps open their menus in a small popup window of their own.
        bool pop = cls.Contains("Popup") || cls == "#32768"; if (pop) ct = ControlType.Menu;
        if (ct != ControlType.Menu && ct != ControlType.Window && ct != ControlType.Pane) continue; if (ct == ControlType.Menu) menus.Add(top);
        if (ct != ControlType.Menu && Money.IsMatch(top.Current.Name ?? "")) throw new Exception("For your safety, Sagi Pilot does not work in banking, payment, password or sign-in windows. Please do this part yourself.");
        o.Append(ct == ControlType.Menu ? "Open menu" : "Window: " + top.Current.Name).Append(":\n"); Walk(top, o);
      }
      // A menu that is open inside the window itself
      foreach (AutomationElement m in root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Menu))) { if (!Shown(m)) continue; menus.Add(m); o.Append("Open menu:\n"); Walk(m, o); }
      // Where the keyboard is: an open menu puts it on its first item. Its menu is shown, even when the menu hides elsewhere.
      try {
        AutomationElement f = AutomationElement.FocusedElement, up = f;
        if (f != null && f.Current.ProcessId == pid && f.Current.ControlType == ControlType.MenuItem) {
          for (int k = 0; k < 6 && up != null && up.Current.ControlType != ControlType.Menu; k++) up = TreeWalker.ControlViewWalker.GetParent(up);
          if (up != null && up.Current.ControlType == ControlType.Menu && !menus.Exists(x => Automation.Compare(x, up))) { o.Append("Open menu:\n"); Walk(up, o); }
        }
      } catch { }
    } catch (ElementNotAvailableException) { }
    o.Append("Window: ").Append(Title(h)).Append(" (").Append(Program(h)).Append(")\n");
    Walk(root, o);
    if (seen.Count == 0) o.Append("Nothing in this window can be read. It may draw everything itself, like a game.\n");
    return Out(new { ok = true, title = Title(h), text = o.ToString(), count = seen.Count });
  }
  // Some new Windows apps say a menu is off the screen while it shows. Its size on the screen decides.
  static bool Shown(AutomationElement e) { try { if (!e.Current.IsOffscreen) return true; System.Windows.Rect r = e.Current.BoundingRectangle; return !r.IsEmpty && r.Width > 4 && r.Height > 4; } catch { return false; } }
  static void Walk(AutomationElement root, StringBuilder o) {
    Queue<KeyValuePair<AutomationElement, int>> q = new Queue<KeyValuePair<AutomationElement, int>>(); q.Enqueue(new KeyValuePair<AutomationElement, int>(root, 0));
    TreeWalker w = TreeWalker.ControlViewWalker; int looked = 0;
    while (q.Count > 0 && seen.Count < 180 && looked < 2500) {
      KeyValuePair<AutomationElement, int> e = q.Dequeue(); looked++;
      AutomationElement c; try { c = w.GetFirstChild(e.Key); } catch { continue; }
      while (c != null && looked < 2500) {
        try {
          AutomationElement.AutomationElementInformation i = c.Current;
          if (!i.IsOffscreen && !i.BoundingRectangle.IsEmpty && i.BoundingRectangle.Width > 1) {
            if (Useful.Contains(i.ControlType) && (i.Name.Trim() != "" || i.ControlType == ControlType.Edit || i.ControlType == ControlType.Document || i.ControlType == ControlType.ComboBox)) {
              if (i.ControlType == ControlType.Text && (i.Name.Length < 2 || seen.Count > 150) || seen.Any(x => Automation.Compare(x, c))) { } else {
                seen.Add(c); string val = "";
                if (i.IsPassword) val = " (a password box: Sagi never types here)";
                else { object vp; if (c.TryGetCurrentPattern(ValuePattern.Pattern, out vp)) { string v = ((ValuePattern)vp).Current.Value ?? ""; if (v != "" && v != i.Name) val = " = \"" + Short(v, 80) + "\""; } }
                object tp; if (c.TryGetCurrentPattern(TogglePattern.Pattern, out tp)) val += ((TogglePattern)tp).Current.ToggleState == ToggleState.On ? " [on]" : " [off]";
                object sp; if (c.TryGetCurrentPattern(SelectionItemPattern.Pattern, out sp) && ((SelectionItemPattern)sp).Current.IsSelected) val += " [selected]";
                o.Append(seen.Count).Append(". ").Append(Kind(i.ControlType)).Append(" \"").Append(Short(i.Name, 70)).Append("\"").Append(val).Append(i.IsEnabled ? "" : " [not active]").Append("\n");
              }
            }
            if (e.Value < 25) q.Enqueue(new KeyValuePair<AutomationElement, int>(c, e.Value + 1));
          }
        } catch (ElementNotAvailableException) { }
        try { c = w.GetNextSibling(c); } catch { c = null; }
      }
    }
  }
  static string Short(string s, int n) { s = Regex.Replace(s, @"\s+", " ").Trim(); return s.Length > n ? s.Substring(0, n) + "..." : s; }

  static AutomationElement Get(int n) {
    if (n < 1 || n > seen.Count) throw new Exception("There is no number " + n + ". Look at the window again first.");
    if (win == IntPtr.Zero || !IsWindow(win)) throw new Exception("That window is closed now.");
    Safe(win); return seen[n - 1];
  }
  // What a number is, so the page can ask the owner before a risky press.
  static byte[] What(int n) {
    AutomationElement e = Get(n); AutomationElement.AutomationElementInformation i = e.Current;
    return Out(new { ok = true, name = i.Name, kind = Kind(i.ControlType), window = Title(win), program = Program(win), risky = RiskyAt(i.Name, e), password = i.IsPassword });
  }

  static byte[] Act(int n, string kind, string text, bool yes) {
    if (++steps > 60) throw new Exception("That is many steps for one request, so Sagi stopped. Tell the owner what is done and what is left.");
    if (kind == "key") {
      AutomationElement f = null; try { f = AutomationElement.FocusedElement; } catch { }
      bool risk = Risk(Title(win)) || Risk(Program(win));
      if (f != null) {
        if (f.Current.IsPassword) throw new Exception("That is a password box. Sagi never types passwords: the owner types it.");
        if (Risk(f.Current.Name ?? "")) risk = true;
        try {
          AutomationElement up = f;
          for (int k = 0; k < 8 && up != null; k++) { if (Risk(up.Current.Name ?? "")) { risk = true; break; } AutomationElement p = TreeWalker.ControlViewWalker.GetParent(up); if (p == null || Automation.Compare(p, AutomationElement.RootElement)) break; up = p; }
        } catch { }
      }
      if (risk && !yes) throw new Exception("NEEDS_YES: pressing " + text + (win != IntPtr.Zero ? " in \"" + Title(win) + "\"" : ""));
      return Press(text);
    }
    if (kind == "scroll") return Scroll(n, text);
    AutomationElement e = Get(n); AutomationElement.AutomationElementInformation i = e.Current;
    if (!i.IsEnabled) throw new Exception("\"" + i.Name + "\" cannot be used right now.");
    Front(win);
    if (kind == "click") {
      if (RiskyAt(i.Name, e) && !yes) throw new Exception("NEEDS_YES: \"" + (i.Name == "" ? Kind(i.ControlType) : i.Name) + "\" in \"" + Title(win) + "\"");
      object p;
      // A menu opens with Expand. In new Windows apps, Invoke on a menu name does nothing.
      if (i.ControlType == ControlType.MenuItem && e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p) && ((ExpandCollapsePattern)p).Current.ExpandCollapseState != ExpandCollapseState.LeafNode) { ExpandCollapsePattern x = (ExpandCollapsePattern)p; if (x.Current.ExpandCollapseState == ExpandCollapseState.Expanded) x.Collapse(); else x.Expand(); }
      else if (e.TryGetCurrentPattern(InvokePattern.Pattern, out p)) ((InvokePattern)p).Invoke();
      else if (e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) ((TogglePattern)p).Toggle();
      else if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) ((SelectionItemPattern)p).Select();
      else if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p)) { ExpandCollapsePattern x = (ExpandCollapsePattern)p; if (x.Current.ExpandCollapseState == ExpandCollapseState.Expanded) x.Collapse(); else x.Expand(); }
      else Click(e);
      Thread.Sleep(600); return Out(new { ok = true, did = "Pressed \"" + i.Name + "\"" });
    }
    if (kind == "type" || kind == "replace") {
      if (i.IsPassword) throw new Exception("That is a password box. Sagi never types passwords: the owner types it.");
      if (RiskyAt(i.Name, e) && !yes) throw new Exception("NEEDS_YES: typing into \"" + (i.Name == "" ? Kind(i.ControlType) : i.Name) + "\" in \"" + Title(win) + "\"");
      if (text.Length > 5000) throw new Exception("That is too long to type.");
      object vp;
      if (kind == "replace" && e.TryGetCurrentPattern(ValuePattern.Pattern, out vp) && !((ValuePattern)vp).Current.IsReadOnly) { ((ValuePattern)vp).SetValue(text); }
      else {
        try { e.SetFocus(); } catch { Click(e); }
        Thread.Sleep(150); if (kind == "replace") { Key(17, 65); Thread.Sleep(80); }
        Type(text);
      }
      Thread.Sleep(300); return Out(new { ok = true, did = "Typed into \"" + (i.Name == "" ? Kind(i.ControlType) : i.Name) + "\"" });
    }
    if (kind == "focus") { try { e.SetFocus(); } catch { Click(e); } return Out(new { ok = true }); }
    throw new Exception("Pilot can click, type, replace, press a key, scroll or focus.");
  }
  static void Click(AutomationElement e) {
    System.Windows.Point p; System.Windows.Rect r = e.Current.BoundingRectangle;
    if (!e.TryGetClickablePoint(out p)) p = new System.Windows.Point(r.X + r.Width / 2, r.Y + r.Height / 2);
    SetCursorPos((int)p.X, (int)p.Y); Thread.Sleep(60); Input[] l = new Input[2]; l[0].Type = l[1].Type = 0; l[0].U.M.Flags = 2; l[1].U.M.Flags = 4; SendInput(2, l, Marshal.SizeOf(typeof(Input)));
  }
  static byte[] Scroll(int n, string way) {
    if (way != "up" && way != "down") throw new Exception("Scroll up or down?");
    if (n > 0) { AutomationElement e = Get(n); object p; if (e.TryGetCurrentPattern(ScrollPattern.Pattern, out p)) { ((ScrollPattern)p).ScrollVertical(way == "up" ? ScrollAmount.LargeDecrement : ScrollAmount.LargeIncrement); return Out(new { ok = true }); } Click(e); }
    else Front(win);
    Input[] l = new Input[1]; l[0].Type = 0; l[0].U.M.Flags = 0x800; l[0].U.M.Data = (uint)(way == "up" ? 360 : -360); SendInput(1, l, Marshal.SizeOf(typeof(Input)));
    Thread.Sleep(300); return Out(new { ok = true });
  }
  static byte[] Press(string key) {
    Dictionary<string, ushort[]> k = new Dictionary<string, ushort[]> { { "enter", new ushort[] { 13 } }, { "tab", new ushort[] { 9 } }, { "escape", new ushort[] { 27 } }, { "backspace", new ushort[] { 8 } }, { "down", new ushort[] { 40 } }, { "up", new ushort[] { 38 } }, { "left", new ushort[] { 37 } }, { "right", new ushort[] { 39 } }, { "page_down", new ushort[] { 34 } }, { "page_up", new ushort[] { 33 } }, { "save", new ushort[] { 17, 83 } }, { "select_all", new ushort[] { 17, 65 } }, { "copy", new ushort[] { 17, 67 } }, { "paste", new ushort[] { 17, 86 } }, { "undo", new ushort[] { 17, 90 } }, { "new_tab", new ushort[] { 17, 84 } }, { "find", new ushort[] { 17, 70 } } };
    if (!k.ContainsKey(key)) throw new Exception("Pilot cannot press that key.");
    Front(win); Key(k[key]); Thread.Sleep(400); return Out(new { ok = true, did = "Pressed " + key });
  }
  static void Key(params ushort[] l) {
    List<Input> i = new List<Input>(); foreach (ushort k in l) { Input a = new Input(); a.Type = 1; a.U.K.Vk = k; i.Add(a); } foreach (ushort k in l.Reverse()) { Input a = new Input(); a.Type = 1; a.U.K.Vk = k; a.U.K.Flags = 2; i.Add(a); }
    SendInput((uint)i.Count, i.ToArray(), Marshal.SizeOf(typeof(Input)));
  }
  static void Type(string text) {
    text = text.Replace("\r\n", "\n"); int done = 0;
    foreach (char c in text) {
      if (stopped == turn) throw new Exception("The owner pressed Esc twice and stopped Sagi Pilot.");
      if (GetForegroundWindow() != win) throw new Exception("Another window came to the front, so Sagi stopped typing after " + done + " letters.");
      if (c == '\n') { Key(16, 13); done++; continue; } // a new line, never "send"
      if (c < ' ') continue; Input[] l = new Input[2]; for (int j = 0; j < 2; j++) { l[j].Type = 1; l[j].U.K.Scan = c; l[j].U.K.Flags = (uint)(j == 0 ? 4 : 6); }
      SendInput(2, l, Marshal.SizeOf(typeof(Input))); done++; if (done % 20 == 0) Thread.Sleep(5);
    }
  }

  // Esc twice within a second stops this request at once. A small bar at the top says so while Sagi works.
  static Thread watcher; static DateTime lastUse = DateTime.MinValue;
  static void Watch() {
    lastUse = DateTime.Now; if (watcher != null) return;
    watcher = new Thread(() => {
      DateTime first = DateTime.MinValue; bool down = false;
      while (true) {
        Thread.Sleep(25);
        short k = GetAsyncKeyState(27); bool now = (k & 0x8000) != 0;
        // The low bit: pressed since the last look, even if already let go.
        if (now && !down || (k & 1) != 0 && !now) { if ((DateTime.Now - first).TotalMilliseconds < 1000) { stopped = turn; Bar(false); first = DateTime.MinValue; } else first = DateTime.Now; }
        down = now;
        if (barOn && (DateTime.Now - lastUse).TotalSeconds > 25) Bar(false);
      }
    }); watcher.IsBackground = true; watcher.Start();
  }
  static Form bar; static bool barOn;
  static void Bar(bool on) {
    barOn = on;
    if (bar == null) {
      if (!on) return;
      ManualResetEvent made = new ManualResetEvent(false);
      Thread t = new Thread(() => {
        Form f = new QuietBar { FormBorderStyle = FormBorderStyle.None, ShowInTaskbar = false, TopMost = true, StartPosition = FormStartPosition.Manual, BackColor = System.Drawing.Color.FromArgb(38, 43, 99), Opacity = .94, Width = 470, Height = 40 };
        Label l = new Label { Dock = DockStyle.Fill, ForeColor = System.Drawing.Color.FromArgb(245, 243, 234), TextAlign = System.Drawing.ContentAlignment.MiddleCenter, Font = new System.Drawing.Font("Segoe UI", 11f), Text = "Sagi is working here.   Press Esc twice to stop." };
        f.Controls.Add(l); System.Drawing.Rectangle s = Screen.PrimaryScreen.WorkingArea; f.Location = new System.Drawing.Point(s.X + (s.Width - f.Width) / 2, s.Y + 8);
        f.Load += delegate { made.Set(); }; bar = f; Application.Run(f);
      });
      t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); made.WaitOne(3000); return;
    }
    try { bar.BeginInvoke((MethodInvoker)delegate { if (on) { if (!bar.Visible) bar.Show(); } else bar.Hide(); }); } catch { }
  }
}

// The bar never takes the keyboard away from the window Sagi works in, and is not in the taskbar or in Alt+Tab.
class QuietBar : Form {
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80 | 0x8; return p; } }
}
