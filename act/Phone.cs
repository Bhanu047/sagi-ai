// Sagi on the phone. This small server is the only part that other devices at home can reach, and only while the owner
// has turned it on. It passes on questions and answers, nothing else. helper/phone.go does the same on Mac.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

public static class SagiPhone {
  static readonly int[] Ports = { 8766, 18766, 28766, 38766 }; // Windows sometimes keeps a port for itself
  static int port;
  static readonly object Lock = new object();
  static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
  static JavaScriptSerializer Json { get { return new JavaScriptSerializer { MaxJsonLength = 8000000 }; } }
  static volatile TcpListener listener;
  static string key = "", www = "";
  static int open;
  // Tells Windows that somebody still uses the computer, so it does not go to sleep. The screen may still turn off.
  [DllImport("kernel32")] static extern uint SetThreadExecutionState(uint f);
  static bool awake; static DateTime stirred;
  class Answer { public int n; public string text = "", did = "", chat = ""; public object ask; public bool done; public DateTime at = DateTime.UtcNow; }
  static readonly Queue<Dictionary<string, object>> questions = new Queue<Dictionary<string, object>>();
  static readonly Dictionary<string, Answer> answers = new Dictionary<string, Answer>();
  static readonly Dictionary<string, List<DateTime>> wrong = new Dictionary<string, List<DateTime>>();
  public static bool Running { get { return listener != null; } }

  static string S(Dictionary<string, object> a, string k) { object v; return a != null && a.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : ""; }

  // What Sagi's own page on this computer may ask. start.ps1 has checked that it is really that page.
  public static string Local(string path, string body, string folder) {
    Dictionary<string, object> a = Json.Deserialize<Dictionary<string, object>>(string.IsNullOrEmpty(body) ? "{}" : body);
    if (path == "/phone") {
      if (S(a, "on") != "True") { Stop(); return "{\"on\":false}"; }
      if (!Regex.IsMatch(S(a, "key"), "^[A-Za-z0-9_-]{20,40}$")) throw new Exception("The code is not right.");
      lock (Lock) {
        key = S(a, "key"); www = folder; awake = S(a, "awake") == "True"; stirred = DateTime.MinValue;
        if (listener == null) {
          TcpListener l = null; string why = "";
          foreach (int p in Ports) {
            try {
              l = new TcpListener(IPAddress.Any, p);
              // No other program may share or take over this port while Sagi listens on it.
              try { l.Server.ExclusiveAddressUse = true; } catch (PlatformNotSupportedException) { } catch (NotSupportedException) { }
              l.Start(20); port = p; break;
            } catch (SocketException e) { l = null; why = e.Message; }
          }
          if (l == null) throw new Exception("Windows did not open the door for the phone. " + why);
          listener = l;
          Thread t = new Thread(delegate() { Accept(l); }); t.IsBackground = true; t.Start();
        }
      }
      return Json.Serialize(new { on = true, port, addresses = Addresses(false), away = Addresses(true) });
    }
    if (path == "/phone/next" && awake && DateTime.UtcNow - stirred > TimeSpan.FromSeconds(40)) { stirred = DateTime.UtcNow; SetThreadExecutionState(1); }
    if (path == "/phone/next") lock (Lock) return questions.Count == 0 ? "{}" : Json.Serialize(questions.Dequeue());
    if (path == "/phone/out") {
      lock (Lock) { Answer x; if (answers.TryGetValue(S(a, "id"), out x) && !x.done) { x.n++; x.text = S(a, "text"); x.did = S(a, "did"); x.chat = S(a, "chat"); x.ask = a.ContainsKey("ask") ? a["ask"] : null; x.done = S(a, "done") == "True"; } }
      return "{\"ok\":true}";
    }
    throw new Exception("not found");
  }
  static void Stop() { lock (Lock) { if (listener != null) { TcpListener l = listener; listener = null; try { l.Server.Close(); } catch { } l.Stop(); } key = ""; questions.Clear(); answers.Clear(); } }

  // Tailscale gives the owner's own devices addresses from 100.64 to 100.127, so that they reach each other from anywhere, encrypted.
  static bool Tail(IPAddress a) { byte[] b = a.GetAddressBytes(); return b.Length == 4 && b[0] == 100 && b[1] >= 64 && b[1] < 128; }
  static bool Home(IPAddress a) {
    if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
    if (IPAddress.IsLoopback(a)) return true;
    if (Tail(a)) return Addresses(true).Length > 0; // only when this computer is part of it
    byte[] b = a.GetAddressBytes();
    return b.Length == 4 && (b[0] == 10 || b[0] == 172 && b[1] >= 16 && b[1] < 32 || b[0] == 192 && b[1] == 168 || b[0] == 169 && b[1] == 254);
  }
  // The addresses of this computer at home, the one that is used for the internet first.
  static string[] Addresses(bool away) {
    string best = "";
    try { using (Socket s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp)) { s.Connect("192.0.2.1", 9); best = ((IPEndPoint)s.LocalEndPoint).Address.ToString(); } } catch { } // sends nothing
    return NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
      .SelectMany(n => n.GetIPProperties().UnicastAddresses).Select(u => u.Address).Where(x => x.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(x) && (away ? Tail(x) : !Tail(x) && Home(x)))
      .Select(x => x.ToString()).Distinct().OrderBy(x => x == best ? 0 : x.StartsWith("169.") ? 2 : 1).ToArray();
  }

  static void Accept(TcpListener l) {
    while (true) {
      TcpClient c;
      try { c = l.AcceptTcpClient(); } catch { return; }
      if (listener != l) { try { l.Stop(); } catch { } c.Close(); return; } // turned off while it was waiting for a phone
      if (Interlocked.Increment(ref open) > 40) { Interlocked.Decrement(ref open); c.Close(); continue; }
      Thread t = new Thread(delegate() { try { using (c) { Serve(c); Finish(c); } } catch { } finally { Interlocked.Decrement(ref open); } }, 262144);
      t.IsBackground = true; t.Start();
    }
  }

  // Closing while the phone still sends would throw the answer away, so read the rest first, but not for long.
  static void Finish(TcpClient c) {
    c.Client.Shutdown(SocketShutdown.Send); c.ReceiveTimeout = 1000;
    byte[] b = new byte[16384]; for (int i = 0; i < 60; i++) if (c.Client.Receive(b) <= 0) break;
  }

  static void Reply(Stream s, int code, string type, byte[] b) {
    string why = code == 200 ? "OK" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : "Bad Request";
    byte[] h = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " " + why + "\r\nContent-Type: " + type + "\r\nContent-Length: " + b.Length + "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\n\r\n");
    s.Write(h, 0, h.Length); s.Write(b, 0, b.Length); s.Flush();
  }
  static void No(Stream s, int code) { Reply(s, code, "text/plain", new byte[0]); }

  static void Serve(TcpClient c) {
    c.ReceiveTimeout = 15000; c.SendTimeout = 15000; c.NoDelay = true;
    IPAddress from = ((IPEndPoint)c.Client.RemoteEndPoint).Address;
    NetworkStream s = c.GetStream();
    // The top of the request, at most 16 KB, up to the empty line.
    byte[] b = new byte[16384]; int n = 0, end = -1;
    while (end < 0) {
      if (n == b.Length) { No(s, 400); return; }
      int k = s.Read(b, n, b.Length - n); if (k <= 0) return;
      for (int i = Math.Max(3, n); i < n + k; i++) if (b[i] == 10 && b[i - 1] == 13 && b[i - 2] == 10 && b[i - 3] == 13) { end = i + 1; break; }
      n += k;
    }
    string[] lines = Encoding.ASCII.GetString(b, 0, end).Split(new[] { "\r\n" }, StringSplitOptions.None);
    string[] first = lines[0].Split(' ');
    Dictionary<string, string> h = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    foreach (string l in lines.Skip(1)) { int i = l.IndexOf(':'); if (i > 0) h[l.Substring(0, i).Trim()] = l.Substring(i + 1).Trim(); }
    string host; if (!h.TryGetValue("Host", out host)) host = "";
    IPAddress ip; int colon = host.LastIndexOf(':');
    if (first.Length < 3 || colon < 1 || !IPAddress.TryParse(host.Substring(0, colon), out ip) || !Home(from)) { No(s, 403); return; }
    if (listener == null) return; // turned off a moment ago
    if (first[0] == "GET") {
      string way = first[1].Split('?')[0], f = way == "/" ? "phone.html" : way == "/g2" ? "g2.html" : way == "/g2.js" ? "g2.js" : way == "/icon.png" ? "icon.png" : null;
      if (f == null) { No(s, 404); return; }
      Reply(s, 200, f.EndsWith(".html") ? "text/html; charset=utf-8" : f.EndsWith(".js") ? "text/javascript; charset=utf-8" : "image/png", File.ReadAllBytes(Path.Combine(www, f))); return;
    }
    string origin, given, size; int len;
    h.TryGetValue("Origin", out origin); h.TryGetValue("X-Sagi-Key", out given); h.TryGetValue("Content-Length", out size);
    if (first[0] != "POST" || origin != "http://" + host || !Right(from.ToString(), given ?? "")) { No(s, 403); return; }
    if (!int.TryParse(size, out len) || len < 2 || len > 4194304) { No(s, 400); return; }
    byte[] body = new byte[len]; int have = Math.Min(len, n - end); Array.Copy(b, end, body, 0, have);
    while (have < len) { int k = s.Read(body, have, len - have); if (k <= 0) return; have += k; }
    Dictionary<string, object> q;
    try { q = Json.Deserialize<Dictionary<string, object>>(Utf8.GetString(body)); } catch { No(s, 400); return; }
    string id = S(q, "id");
    if (!Regex.IsMatch(id, "^[a-z0-9]{8,40}$")) { No(s, 400); return; }
    if (first[1] == "/p/send") {
      string text = S(q, "text"), kind = S(q, "kind"), chat = S(q, "chat");
      lock (Lock) {
        if (text == "" && kind == "" || kind != "sync" && kind != "hear" && text.Length > 32000 || kind.Length > 10 || chat.Length > 60 || questions.Count > 5) { No(s, 400); return; }
        foreach (string old in answers.Where(x => DateTime.UtcNow - x.Value.at > TimeSpan.FromHours(1)).Select(x => x.Key).ToArray()) answers.Remove(old);
        if (!answers.ContainsKey(id)) { answers[id] = new Answer(); questions.Enqueue(new Dictionary<string, object> { { "id", id }, { "text", text }, { "fresh", S(q, "fresh") == "True" }, { "kind", kind }, { "chat", chat } }); }
      }
      Reply(s, 200, "application/json", Utf8.GetBytes("{\"ok\":true}"));
    } else if (first[1] == "/p/read") {
      int seen; int.TryParse(S(q, "n"), out seen);
      DateTime until = DateTime.UtcNow.AddSeconds(20);
      while (true) {
        string o = null;
        lock (Lock) { Answer x; if (!answers.TryGetValue(id, out x)) o = ""; else if (x.n > seen || DateTime.UtcNow > until) o = Json.Serialize(new { n = x.n, text = x.text, did = x.did, chat = x.chat, ask = x.ask, done = x.done }); }
        if (o == "") { No(s, 404); return; }
        if (o != null) { Reply(s, 200, "application/json", Utf8.GetBytes(o)); return; }
        Thread.Sleep(150);
      }
    } else No(s, 404);
  }

  // Compare two secrets without stopping at the first different byte, so the time taken does not show how much was right.
  static bool Same(string a, string b) {
    if (a == null || b == null || a.Length == 0 || b.Length == 0) return false;
    byte[] x = Utf8.GetBytes(a), y = Utf8.GetBytes(b);
    uint diff = (uint)(x.Length ^ y.Length); int n = Math.Max(x.Length, y.Length);
    for (int i = 0; i < n; i++) diff |= (uint)(x[i % x.Length] ^ y[i % y.Length]);
    return diff == 0;
  }
  // Five wrong codes in a minute, and that device has to wait. Old addresses are swept so the list cannot grow for ever.
  static bool Right(string from, string given) {
    lock (Lock) {
      DateTime now = DateTime.UtcNow; string k = key;
      if (k != "" && Same(k, given ?? "")) {
        List<DateTime> ok; if (wrong.TryGetValue(from, out ok)) { ok.Clear(); wrong.Remove(from); }
        return true;
      }
      List<DateTime> l; if (!wrong.TryGetValue(from, out l)) wrong[from] = l = new List<DateTime>();
      l.RemoveAll(t => now - t > TimeSpan.FromMinutes(1));
      if (wrong.Count > 64) { foreach (string old in wrong.Where(x => x.Value.Count == 0 || now - x.Value[x.Value.Count - 1] > TimeSpan.FromMinutes(1)).Select(x => x.Key).ToArray()) wrong.Remove(old); }
      if (l.Count >= 5) return false;
      l.Add(now); return false;
    }
  }
}
