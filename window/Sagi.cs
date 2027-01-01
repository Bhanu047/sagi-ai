// Sagi's own window for Windows. The page fills the whole window, so there is no separate title bar.
// install.ps1 builds this into Sagi.exe on your computer.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("Sagi AI")]
[assembly: System.Reflection.AssemblyProduct("Sagi AI")]

static class Program {
  public const string Url = "http://localhost:8765/";
  public static string Folder = AppDomain.CurrentDomain.BaseDirectory;

  [DllImport("user32")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("shell32")] static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string id);

  [STAThread]
  static void Main(string[] args) {
    bool first;
    using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\SagiAI.Show", out first)) {
      if (!first) { show.Set(); return; }
      try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
      SetCurrentProcessExplicitAppUserModelID("SagiAI");
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      SagiWindow w = new SagiWindow(Array.IndexOf(args, "/tray") >= 0);
      ThreadPool.RegisterWaitForSingleObject(show, delegate { try { w.BeginInvoke((Action)w.Front); } catch { } }, null, -1, false);
      Application.Run(w);
    }
  }

  public static void StartHelper() {
    ProcessStartInfo i = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "WindowsPowerShell\\v1.0\\powershell.exe"),
      "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"" + Path.Combine(Folder, "start.ps1") + "\" -FromApp");
    i.UseShellExecute = false; i.CreateNoWindow = true;
    Process.Start(i);
  }

  public static bool HelperReady() {
    try {
      HttpWebRequest r = (HttpWebRequest)WebRequest.Create(Url + "ping");
      r.Proxy = null; r.Timeout = 1500;
      using (StreamReader s = new StreamReader(r.GetResponse().GetResponseStream())) return s.ReadToEnd() == "sagi-ok";
    } catch { return false; }
  }
}

class SagiWindow : Form {
  readonly WebView2 view = new WebView2();
  readonly Caption caption;
  readonly Splash waiting;
  static string LookFile { get { return Path.Combine(Program.Folder, "window-data\\look.txt"); } }

  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MARGINS { public int L, R, T, B; }
  [DllImport("user32")] static extern bool ReleaseCapture();
  [DllImport("user32")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32")] static extern int GetSystemMetrics(int i);
  [DllImport("dwmapi")] static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref MARGINS m);
  [DllImport("dwmapi")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int size);

  // The small icon near the clock. With "stay ready" on, closing the window only hides it.
  readonly NotifyIcon tray = new NotifyIcon();
  readonly System.Windows.Forms.Timer awake = new System.Windows.Forms.Timer();
  bool stay, quit, told, hiddenStart;

  // The quick key: Ctrl + Alt + S in any program copies the selected text and opens Sagi with it.
  [DllImport("user32")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint key);
  [DllImport("user32")] static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32")] static extern uint GetClipboardSequenceNumber();
  [DllImport("user32")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, System.Text.StringBuilder s, int n);
  IntPtr from = IntPtr.Zero;
  bool keyOn, copying;
  static void Combo(byte key) { keybd_event(0x11, 0, 0, UIntPtr.Zero); keybd_event(key, 0, 0, UIntPtr.Zero); keybd_event(key, 0, 2, UIntPtr.Zero); keybd_event(0x11, 0, 2, UIntPtr.Zero); }
  static string Clip() { for (int i = 0; i < 5; i++) { try { return Clipboard.ContainsText() ? Clipboard.GetText() : ""; } catch { Thread.Sleep(30); } } return ""; }
  static bool SetClip(string s) { for (int i = 0; i < 5; i++) { try { if (string.IsNullOrEmpty(s)) Clipboard.Clear(); else Clipboard.SetText(s); return true; } catch { Thread.Sleep(30); } } return false; }
  void QuickKey(bool on) {
    if (on == keyOn) return;
    if (!on) { UnregisterHotKey(Handle, 7); UnregisterHotKey(Handle, 8); keyOn = false; return; }
    keyOn = RegisterHotKey(Handle, 7, 0x4003, 0x53);
    RegisterHotKey(Handle, 8, 0x4003, 0x20); // Ctrl + Alt + Space: talk to Sagi from anywhere
    if (!keyOn) Script("Quick.taken()");
  }
  void Script(string js) { try { if (view.CoreWebView2 != null) view.CoreWebView2.ExecuteScriptAsync(js); } catch { } }
  async void Pressed() {
    if (copying) return;
    IntPtr w = GetForegroundWindow();
    if (w == Handle) { Script("Quick.show('')"); return; }
    copying = true;
    string text = ""; bool can = false;
    try {
      System.Text.StringBuilder name = new System.Text.StringBuilder(80); GetClassNameW(w, name, 80);
      string c = name.ToString();
      // In a command window Ctrl + C stops the program, so nothing is copied there. On the desktop there is no text.
      if (w != IntPtr.Zero && c != "ConsoleWindowClass" && c != "CASCADIA_HOSTING_WINDOW_CLASS" && c != "mintty" && c != "Progman" && c != "WorkerW" && c != "Shell_TrayWnd") {
        for (int i = 0; i < 60 && (GetAsyncKeyState(0x11) < 0 || GetAsyncKeyState(0x12) < 0 || GetAsyncKeyState(0x53) < 0); i++) await Task.Delay(20);
        string before = Clip(); uint n = GetClipboardSequenceNumber();
        Combo(0x43);
        for (int i = 0; i < 25 && GetClipboardSequenceNumber() == n; i++) await Task.Delay(20);
        if (GetClipboardSequenceNumber() != n) { await Task.Delay(40); text = Clip(); if (before != "") SetClip(before); }
        can = text != "";
      }
    } finally { copying = false; }
    from = can ? w : IntPtr.Zero;
    Front();
    Script("Quick.show(" + new System.Web.Script.Serialization.JavaScriptSerializer { MaxJsonLength = 9000000 }.Serialize(text.Length > 60000 ? text.Substring(0, 60000) : text) + "," + (can ? "true" : "false") + ")");
  }
  async void PutBack(string text) {
    IntPtr w = from; from = IntPtr.Zero;
    if (w == IntPtr.Zero || !IsWindow(w) || !SetClip(text)) return;
    SetForegroundWindow(w);
    for (int i = 0; i < 20 && GetForegroundWindow() != w; i++) await Task.Delay(20);
    if (GetForegroundWindow() != w) return; // the text is on the clipboard, so Ctrl + V still works
    await Task.Delay(80);
    Combo(0x56);
  }

  public SagiWindow(bool startHidden) {
    hiddenStart = startHidden;
    Text = "Sagi AI";
    AutoScaleMode = AutoScaleMode.Dpi;
    BackColor = Color.FromArgb(0x0a, 0x14, 0x26);
    // Start in the colors Sagi had last time, so a dark Sagi opens dark.
    Color ink = Color.FromArgb(0xea, 0xf2, 0xff);
    try { string[] p = File.ReadAllText(LookFile).Split(','); BackColor = ColorTranslator.FromHtml(p[0]); ink = ColorTranslator.FromHtml(p[1]); } catch { }
    StartPosition = FormStartPosition.CenterScreen;
    float k = DeviceDpi / 96f;
    Rectangle area = Screen.PrimaryScreen.WorkingArea;
    Size = new Size(Math.Min((int)(1200 * k), area.Width - 40), Math.Min((int)(840 * k), area.Height - 40));
    MinimumSize = new Size((int)(420 * k), (int)(520 * k));
    try { Icon = new Icon(Path.Combine(Program.Folder, "sagi.ico")); } catch { }
    waiting = new Splash();
    view.DefaultBackgroundColor = BackColor;
    tray.Icon = Icon ?? SystemIcons.Application; tray.Text = "Sagi AI is ready";
    ContextMenu menu = new ContextMenu();
    menu.MenuItems.Add("Open Sagi", delegate { Front(); });
    menu.MenuItems.Add("Quit", delegate { quit = true; Close(); });
    tray.ContextMenu = menu;
    tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Front(); };
    // The helper stops when nobody uses it. While Sagi waits near the clock, keep it running.
    awake.Interval = 240000; awake.Tick += delegate { ThreadPool.QueueUserWorkItem(delegate { Program.HelperReady(); }); };
    if (hiddenStart) { Opacity = 0; ShowInTaskbar = false; }
    caption = new Caption(this);
    caption.Paint(Color.FromArgb(0x04, 0x08, 0x11), Color.FromArgb(0xea, 0xf2, 0xff)); after = delegate { caption.Paint(BackColor, ink); };
    Controls.Add(caption); Controls.Add(waiting); Controls.Add(view);
    caption.BringToFront();
    // Draw the window first. Starting everything takes a moment, and an unpainted window looks black.
    Shown += async delegate { Refresh(); await Task.Delay(30); await Begin(); };
  }

  async Task Begin() {
    try {
      Task start = Task.Run((Action)Program.StartHelper);
      CoreWebView2EnvironmentOptions o = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-features=IntensiveWakeUpThrottling");
      CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Folder, "window-data"), o);
      Task<bool> helper = Task.Run((Func<bool>)delegate { for (int i = 0; i < 250; i++) { if (Program.HelperReady()) return true; Thread.Sleep(80); } return false; });
      await view.EnsureCoreWebView2Async(env);
      CoreWebView2 c = view.CoreWebView2;
      c.Settings.IsStatusBarEnabled = false;
      c.Settings.AreDefaultContextMenusEnabled = true;
      c.Settings.AreDevToolsEnabled = false;
      c.Settings.IsSwipeNavigationEnabled = false;
      try { c.Settings.IsNonClientRegionSupportEnabled = true; } catch { }
      // Only Sagi's own page gets the microphone. Everything else is asked or refused as usual.
      c.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e) {
        if (Mine(e.Uri) && (e.PermissionKind == CoreWebView2PermissionKind.Microphone || e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead)) e.State = CoreWebView2PermissionState.Allow;
      };
      c.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Outside(e.Uri); };
      c.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { if (!Mine(e.Uri)) { e.Cancel = true; if (e.IsUserInitiated) Outside(e.Uri); } };
      c.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs e) { if (Mine(e.Source)) Message(e.TryGetWebMessageAsString()); };
      // The page says when it is drawn. If that message never comes, show it anyway.
      c.NavigationCompleted += async delegate { await Task.Delay(2500); Reveal(); };
      if (!await helper)
      {
        waiting.Text = "Sagi could not start. Please run the setup again.";
        Front(); waiting.Invalidate(); waiting.Refresh();
        MessageBox.Show(this, waiting.Text, "Sagi AI", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close(); return;
      }
      c.Navigate(Program.Url);
    } catch (Exception e) {
      // No WebView2 on this computer: use the browser instead.
      waiting.Text = "Opening Sagi in your browser...\n" + e.Message;
      Process.Start(new ProcessStartInfo(Program.Url) { UseShellExecute = true });
    }
  }

  static bool Mine(string uri) { return uri != null && (uri == Program.Url || uri.StartsWith(Program.Url, StringComparison.Ordinal)); }
  static void Outside(string uri) {
    Uri u;
    if (Uri.TryCreate(uri, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http")) Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
  }

  // The page says which color is behind the window buttons.
  // Not "waiting.Visible": that is also false while the whole window is hidden near the clock.
  bool revealed; Action after; // the colors of the window buttons, once the welcome is gone
  void Reveal() { if (revealed) return; revealed = true; waiting.Visible = false; if (after != null) after(); Fit(); view.Focus(); view.Update(); Script("Welcome.go()"); }
  void Message(string m) {
    if (m == "ready") { Reveal(); return; }
    if (m == "front") { Front(); return; }
    if (m == "key:1" || m == "key:0") { QuickKey(m == "key:1"); return; }
    if (m != null && m.StartsWith("paste:")) { PutBack(m.Substring(6)); return; }
    if (m == "away") { if (Visible && Opacity > 0) WindowState = FormWindowState.Minimized; return; }
    if (m == "stay:1" || m == "stay:0") { stay = m == "stay:1"; tray.Visible = stay; awake.Enabled = stay; if (hiddenStart) { hiddenStart = false; if (stay) Hide(); else Front(); } return; }
    if (m == null || !m.StartsWith("bar:")) return;
    string[] p = m.Substring(4).Split(',');
    Color back, ink; try { back = ColorTranslator.FromHtml(p[0]); ink = ColorTranslator.FromHtml(p[1]); } catch { return; }
    BackColor = back; if (revealed) caption.Paint(back, ink); else after = delegate { caption.Paint(back, ink); };
    if (p.Length == 3) try { File.WriteAllText(LookFile, p[0] + "," + p[1]); } catch { }
    int dark = back.GetBrightness() < 0.5f ? 1 : 0;
    DwmSetWindowAttribute(Handle, 20, ref dark, 4);
  }

  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (stay && !quit && e.CloseReason == CloseReason.UserClosing) {
      e.Cancel = true; Hide();
      if (!told) { told = true; tray.ShowBalloonTip(6000, "Sagi is still here", "Click this icon to open Sagi, or right-click it to quit.", ToolTipIcon.None); }
      return;
    }
    tray.Visible = false; QuickKey(false);
    base.OnFormClosing(e);
  }
  public void Front() { hiddenStart = false; Opacity = 1; ShowInTaskbar = true; if (!Visible) Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); BringToFront(); }

  void Fit() {
    Rectangle r = ClientRectangle;
    view.Bounds = r; waiting.Bounds = r;
    if (!revealed) waiting.BringToFront();
    float k = DeviceDpi / 96f;
    caption.Bounds = new Rectangle(r.Right - (int)(138 * k), 0, (int)(138 * k), (int)(40 * k));
    caption.BringToFront();
    caption.Invalidate();
  }
  protected override void OnResize(EventArgs e) { base.OnResize(e); if (caption != null) Fit(); }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    MARGINS m = new MARGINS(); m.T = 1;
    DwmExtendFrameIntoClientArea(Handle, ref m);
    SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x27); // apply the frame change
  }

  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x312) { if (m.WParam.ToInt32() == 8) { Front(); Script("Deck.talk()"); } else Pressed(); return; }
    // Keep Windows' own edges, shadow and snapping, but give the title bar's space to the page.
    if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) {
      int top = Marshal.ReadInt32(m.LParam, 4);
      base.WndProc(ref m);
      if (IsZoomed(Handle)) top += GetSystemMetrics(33) + GetSystemMetrics(92);
      Marshal.WriteInt32(m.LParam, 4, top);
      m.Result = IntPtr.Zero;
      return;
    }
    base.WndProc(ref m);
  }
}

// What you see while Sagi starts: a night sky. Then the page plays the welcome (www/welcome.js) in the same colors.
class Splash : Control {
  static readonly Color Night = Color.FromArgb(0x04, 0x08, 0x11);
  readonly System.Windows.Forms.Timer beat = new System.Windows.Forms.Timer(); int step;
  public Splash() {
    SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
    BackColor = Night; Text = "";
    beat.Interval = 60; beat.Tick += delegate { if (!Visible) { beat.Stop(); return; } step++; float k = DeviceDpi / 96f; Invalidate(new Rectangle(Width / 2 - (int)(60 * k), Height / 2 - (int)(20 * k), (int)(120 * k), (int)(40 * k))); }; beat.Start();
  }
  protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }
  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics; float k = DeviceDpi / 96f, cx = Width / 2f; g.Clear(Night); g.SmoothingMode = SmoothingMode.AntiAlias;
    if (Text != "") { using (Font f = new Font("Segoe UI", 13f)) TextRenderer.DrawText(g, Text, f, new Rectangle((int)(30 * k), Height / 2 - (int)(20 * k), Width - (int)(60 * k), (int)(160 * k)), Color.FromArgb(0xf5, 0xf3, 0xea), TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak); return; }
    for (int i = 0; i < 3; i++) { double a = 0.3 + 0.7 * Math.Max(0, Math.Sin((step - i * 4) * 0.22)); float d = 8 * k; using (SolidBrush b = new SolidBrush(Color.FromArgb((int)(255 * a), 0xec, 0xc9, 0x6a))) g.FillEllipse(b, cx + (i - 1) * 22 * k - d / 2, Height / 2f - d / 2, d, d); }
  }
}

// Minimize, maximize and close, drawn in the page's colors.
class Caption : Control {
  readonly SagiWindow owner;
  int over = -1;
  Color ink = Color.FromArgb(0x1c, 0x1f, 0x44);

  public Caption(SagiWindow f) {
    owner = f;
    SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
    SetStyle(ControlStyles.Selectable, false);
    BackColor = f.BackColor;
    AccessibleName = "Window buttons";
  }
  public void Paint(Color back, Color fore) { BackColor = back; ink = fore; Invalidate(); }

  int At(int x) { return Math.Min(2, Math.Max(0, x * 3 / Math.Max(1, Width))); }
  protected override void OnMouseMove(MouseEventArgs e) { int n = At(e.X); if (n != over) { over = n; Invalidate(); } }
  protected override void OnMouseLeave(EventArgs e) { over = -1; Invalidate(); }
  protected override void OnMouseUp(MouseEventArgs e) {
    if (e.Button != MouseButtons.Left || !ClientRectangle.Contains(e.Location)) return;
    int n = At(e.X); over = -1; Invalidate();
    if (n == 0) owner.WindowState = FormWindowState.Minimized;
    else if (n == 1) owner.WindowState = owner.WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    else owner.Close();
  }
  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics;
    g.Clear(BackColor);
    float w = Width / 3f, k = DeviceDpi / 96f, s = 5f * k;
    for (int i = 0; i < 3; i++) {
      Color c = ink;
      if (i == over) {
        using (SolidBrush b = new SolidBrush(i == 2 ? Color.FromArgb(0xc4, 0x2b, 0x1c) : Color.FromArgb(26, ink))) g.FillRectangle(b, i * w, 0, w, Height);
        if (i == 2) c = Color.White;
      }
      float x = (float)Math.Round(i * w + w / 2), y = (float)Math.Round(Height / 2f);
      using (Pen p = new Pen(c, Math.Max(1f, k))) {
        if (i == 0) g.DrawLine(p, x - s, y, x + s, y);
        else if (i == 1) {
          if (owner.WindowState == FormWindowState.Maximized) {
            g.DrawRectangle(p, x - s, y - s + 2 * k, 2 * s - 2 * k, 2 * s - 2 * k);
            g.DrawLines(p, new PointF[] { new PointF(x - s + 2 * k, y - s + 2 * k), new PointF(x - s + 2 * k, y - s), new PointF(x + s, y - s), new PointF(x + s, y + s - 2 * k), new PointF(x + s - 2 * k, y + s - 2 * k) });
          } else g.DrawRectangle(p, x - s, y - s, 2 * s, 2 * s);
        } else { g.SmoothingMode = SmoothingMode.AntiAlias; g.DrawLine(p, x - s, y - s, x + s, y + s); g.DrawLine(p, x - s, y + s, x + s, y - s); g.SmoothingMode = SmoothingMode.None; }
      }
    }
  }
}
