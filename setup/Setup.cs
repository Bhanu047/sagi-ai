// Sagi-Setup.exe: installs Sagi on Windows with a click, for people who do not want to type in PowerShell.
// It downloads the newest Sagi, checks it, and runs the same setup as the PowerShell line. No admin rights needed.
//   Sagi-Setup.exe          the window
//   Sagi-Setup.exe /quiet   no window, for tests; writes %TEMP%\sagi-setup.log
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static class Setup {
  const string Latest = "https://api.github.com/repos/Bhanu047/sagi-ai/releases/latest";
  static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sagi");
  static Form win; static Label title, info, now; static ProgressBar bar; static TextBox log; static Button go, open, close;
  static StreamWriter quietLog; static bool busy;

  [STAThread]
  static int Main(string[] args) {
    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
    if (Array.Exists(args, a => a.Equals("/quiet", StringComparison.OrdinalIgnoreCase))) {
      quietLog = new StreamWriter(Path.Combine(Path.GetTempPath(), "sagi-setup.log"));
      quietLog.AutoFlush = true;
      try { Install(); Say("SAGI-DONE"); return 0; } catch (Exception e) { Say("SAGI-FAILED " + e.Message); return 1; }
    }
    Application.EnableVisualStyles();
    Build();
    Application.Run(win);
    return 0;
  }

  static void Build() {
    win = new Form { Text = "Sagi AI setup", ClientSize = new Size(560, 420), FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, StartPosition = FormStartPosition.CenterScreen, BackColor = Color.White, Font = new Font("Segoe UI", 10f) };
    try { win.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
    title = new Label { Text = "Install Sagi AI", Font = new Font("Segoe UI Semibold", 18f), AutoSize = true, Location = new Point(24, 20) };
    info = new Label { Text = "Sagi is free and runs on this computer.\r\n\r\nSetup downloads about 8 GB: the app, the AI and the voices. It can take 20 to 60 minutes. You can use the computer meanwhile. If the internet stops, open this setup again: it goes on where it stopped.", Location = new Point(26, 70), Size = new Size(510, 110) };
    now = new Label { Location = new Point(26, 190), Size = new Size(510, 22), ForeColor = Color.DimGray, AutoEllipsis = true };
    bar = new ProgressBar { Location = new Point(26, 216), Size = new Size(508, 14), Style = ProgressBarStyle.Marquee, Visible = false };
    log = new TextBox { Location = new Point(26, 240), Size = new Size(508, 112), Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, BackColor = Color.FromArgb(247, 246, 242), BorderStyle = BorderStyle.None, Font = new Font("Consolas", 9f), Visible = false };
    go = new Button { Text = "Install", Location = new Point(424, 368), Size = new Size(110, 34), BackColor = Color.FromArgb(232, 184, 74), FlatStyle = FlatStyle.Flat };
    open = new Button { Text = "Open Sagi", Location = new Point(424, 368), Size = new Size(110, 34), Visible = false, BackColor = Color.FromArgb(232, 184, 74), FlatStyle = FlatStyle.Flat };
    close = new Button { Text = "Close", Location = new Point(304, 368), Size = new Size(110, 34), FlatStyle = FlatStyle.Flat };
    go.FlatAppearance.BorderSize = 0; open.FlatAppearance.BorderSize = 0;
    go.Click += delegate { Start(); };
    open.Click += delegate { OpenSagi(); win.Close(); };
    close.Click += delegate { win.Close(); };
    win.FormClosing += (s, e) => { if (busy && MessageBox.Show(win, "Setup is still working. Stop it? You can open it again later: it goes on where it stopped.", "Sagi AI", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) e.Cancel = true; };
    win.Controls.AddRange(new Control[] { title, info, now, bar, log, go, open, close });
    win.AcceptButton = go;
  }

  static void Start() {
    busy = true; go.Enabled = false; go.Text = "Installing..."; bar.Visible = log.Visible = true; log.Clear();
    title.Text = "Installing Sagi AI..."; info.Text = "Please keep this window open. It closes by itself only when you press Close.";
    new Thread(() => {
      string error = null;
      try { Install(); } catch (Exception e) { error = e.Message; }
      win.BeginInvoke((Action)delegate {
        busy = false; bar.Visible = false; go.Visible = error != null; go.Enabled = true; go.Text = "Try again";
        if (error == null) { title.Text = "Sagi AI is ready"; info.Text = "You find Sagi AI on your Desktop and in the Start menu."; now.Text = ""; open.Visible = true; win.AcceptButton = open; }
        else { title.Text = "Setup did not finish"; info.Text = error + "\r\n\r\nPress Try again. It goes on where it stopped."; now.Text = ""; }
      });
    }) { IsBackground = true }.Start();
  }

  // Shown in the window, or written to the log in quiet mode.
  static void Say(string line) { Say(line, true); }
  static void Say(string line, bool keep) {
    line = Regex.Replace(line ?? "", @"\x1b\[[0-9;?]*[A-Za-z]", "").Trim(); if (line == "") return;
    if (quietLog != null) { if (keep) quietLog.WriteLine(line); return; }
    win.BeginInvoke((Action)delegate { now.Text = line; if (keep) { log.AppendText(line + "\r\n"); } });
  }

  static void Install() {
    Say("Looking for the newest Sagi...");
    WebClient web = new WebClient(); web.Headers["User-Agent"] = "Sagi-Setup";
    // GitHub's API answers only 60 times an hour per internet address (an office or a VPN shares one). Then the plain file
    // with the fingerprints, which is a normal download, gives the same.
    string tag = "", digest = null;
    try {
      var release = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(web.DownloadString(Latest));
      tag = Convert.ToString(release["tag_name"]);
      foreach (Dictionary<string, object> a in (ArrayList)release["assets"])
        if (Convert.ToString(a["name"]) == "Sagi-Windows.zip") digest = a.ContainsKey("digest") ? Convert.ToString(a["digest"]) : null;
    } catch { }
    if (!Regex.IsMatch(tag ?? "", @"^v\d+$") || digest == null || !Regex.IsMatch(digest, "^sha256:[0-9a-f]{64}$")) {
      string sums;
      try { sums = web.DownloadString("https://github.com/Bhanu047/sagi-ai/releases/latest/download/SHA256SUMS.txt"); } catch { throw new Exception("Sagi could not be reached. Check your internet connection."); }
      string[] lines = sums.Replace("\r", "").Split('\n'); tag = lines[0].Trim(); digest = null;
      foreach (string l in lines) { Match m = Regex.Match(l, @"^([0-9a-f]{64}) +\*?Sagi-Windows\.zip$"); if (m.Success) { digest = "sha256:" + m.Groups[1].Value; break; } }
    }
    if (!Regex.IsMatch(tag, @"^v\d+$") || digest == null || !Regex.IsMatch(digest, "^sha256:[0-9a-f]{64}$")) throw new Exception("The newest version is not ready yet. Please try again later.");

    string dir = Path.Combine(Path.GetTempPath(), "sagi-new-" + Guid.NewGuid().ToString("N")), zip = dir + ".zip";
    try {
      Say("Downloading Sagi...");
      using (Stream from = web.OpenRead("https://github.com/Bhanu047/sagi-ai/releases/download/" + tag + "/Sagi-Windows.zip"))
      using (FileStream to = File.Create(zip)) {
        long total = 0; long.TryParse(web.ResponseHeaders["Content-Length"], out total); byte[] b = new byte[81920]; long got = 0; int n, shown = -1;
        while ((n = from.Read(b, 0, b.Length)) > 0) { to.Write(b, 0, n); got += n; int p = total > 0 ? (int)(got * 100 / total) : -1; if (p != shown && p >= 0) { shown = p; Say("Downloading Sagi... " + p + "%", false); } }
      }
      string sum;
      using (SHA256 h = SHA256.Create()) using (FileStream f = File.OpenRead(zip)) sum = "sha256:" + BitConverter.ToString(h.ComputeHash(f)).Replace("-", "").ToLowerInvariant();
      if (sum != digest) throw new Exception("The download was damaged. Please try again.");
      ZipFile.ExtractToDirectory(zip, dir);
    } finally { try { File.Delete(zip); } catch { } }
    if (!File.Exists(Path.Combine(dir, "get.ps1")) || !File.Exists(Path.Combine(dir, "install.ps1"))) throw new Exception("The download is not complete. Please try again.");
    Say("Downloaded and checked Sagi " + tag + ".");

    // The rest is the same setup as the PowerShell line: it puts Sagi in place, the AI engine, the AI and the voices.
    var ps = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe"),
      "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + Path.Combine(dir, "get.ps1") + "\" -From \"" + dir + "\"") {
      UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Path.GetTempPath() };
    ps.EnvironmentVariables["SAGI_NO_OPEN"] = "1";
    var last = new Queue<string>();
    DataReceivedEventHandler read = (s, e) => {
      if (e.Data == null) return;
      foreach (string part in e.Data.Split('\r')) {
        string t = part.Trim(); if (t == "") continue;
        bool progress = Regex.IsMatch(t, @"^[#=\-\s]*\d+(\.\d+)?\s*%$|^#+\s*$|^[\u2800-\u28ff\s]*pulling|\d+(\.\d+)?\s*(MB|GB|KB)/\d"); // the bars of curl and Ollama
        Say(progress ? "  " + t : t, !progress);
        if (!progress) lock (last) { last.Enqueue(t); if (last.Count > 4) last.Dequeue(); }
      }
    };
    using (Process p = new Process { StartInfo = ps }) {
      p.OutputDataReceived += read; p.ErrorDataReceived += read;
      p.Start(); p.BeginOutputReadLine(); p.BeginErrorReadLine();
      // Not WaitForExit() alone: it also waits until every program started on the way has let go of the output, and the
      // AI engine, started by the setup, keeps running. So wait for the setup itself, with a limit, then a moment for its last lines.
      Stopwatch clock = Stopwatch.StartNew(); bool exited = false;
      while (clock.Elapsed < TimeSpan.FromMinutes(30)) { if (p.WaitForExit(1000)) { exited = true; break; } }
      if (!exited) { try { p.Kill(); } catch { } throw new Exception("Setup took too long and was stopped. Press Try again to go on."); }
      System.Threading.Thread.Sleep(1500);
      if (p.ExitCode != 0) throw new Exception("Setup stopped. " + string.Join(" ", last.ToArray()));
    }
    string verFile = Path.Combine(Home, @"www\version.txt");
    if (!File.Exists(verFile)) throw new Exception("Sagi was not put in place. Please try again.");
    string got = File.ReadAllText(verFile).Trim();
    if (got != tag.TrimStart('v')) throw new Exception("Sagi was not updated to the newest version. Please try again.");
  }

  static void OpenSagi() {
    string exe = Path.Combine(Home, "Sagi.exe");
    if (File.Exists(exe)) Process.Start(exe);
    else Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe"), "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"" + Path.Combine(Home, "start.ps1") + "\"") { WindowStyle = ProcessWindowStyle.Hidden });
  }
}
