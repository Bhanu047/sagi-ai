// Small bridge to the sherpa-onnx speech engine. Keeps the voice in memory so answers start quickly.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

public static class SagiSpeak {
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryW(string path);
  [DllImport("kernel32", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr lib, string name);
  [DllImport("libdl.so.2")] static extern IntPtr dlopen(string path, int flags);
  [DllImport("libdl.so.2")] static extern IntPtr dlsym(IntPtr lib, string name);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate IntPtr CreateFn(IntPtr config);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate IntPtr GenerateFn(IntPtr tts, IntPtr text, int sid, float speed);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void FreeFn(IntPtr audio);

  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate IntPtr PtrFn(IntPtr a);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void AcceptFn(IntPtr stream, int rate, float[] samples, int n);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate void PairFn(IntPtr a, IntPtr b);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate IntPtr PairPtr(IntPtr a, IntPtr b);

  static readonly bool Win = Path.DirectorySeparatorChar == '\\';
  static readonly Dictionary<string, IntPtr> mouths = new Dictionary<string, IntPtr>();
  static GenerateFn generate;
  static FreeFn free;

  static IntPtr Load(string path) {
    IntPtr h = Win ? LoadLibraryW(path) : dlopen(path, 0x102);
    if (h == IntPtr.Zero) throw new Exception("Could not load " + Path.GetFileName(path) + " (code " + Marshal.GetLastWin32Error() + ")");
    return h;
  }
  static T Fn<T>(IntPtr lib, string name) where T : class {
    IntPtr p = Win ? GetProcAddress(lib, name) : dlsym(lib, name);
    if (p == IntPtr.Zero) throw new Exception("Missing function " + name);
    return (T)(object)Marshal.GetDelegateForFunctionPointer(p, typeof(T));
  }
  static IntPtr Utf8(string s) {
    byte[] b = Encoding.UTF8.GetBytes(s);
    IntPtr p = Marshal.AllocHGlobal(b.Length + 1);
    Marshal.Copy(b, 0, p, b.Length);
    Marshal.WriteByte(p, b.Length, 0);
    return p;
  }
  static void PutFloat(IntPtr p, int offset, float v) { Marshal.WriteInt32(p, offset, BitConverter.ToInt32(BitConverter.GetBytes(v), 0)); }

  static IntPtr engine;
  static IntPtr Engine(string dir) {
    if (engine != IntPtr.Zero) return engine;
    // Load our own onnxruntime first, by full path. Windows ships an older one that must not be used.
    Load(Path.Combine(dir, Win ? "onnxruntime.dll" : "libonnxruntime.so"));
    engine = Load(Path.Combine(dir, Win ? "sherpa-onnx-c-api.dll" : "libsherpa-onnx-c-api.so"));
    return engine;
  }

  // Listening. Up to three listeners stay in memory, so changing the language takes no time.
  static readonly Dictionary<string, IntPtr> ears = new Dictionary<string, IntPtr>();
  static readonly List<string> used = new List<string>();
  static string kind = "";
  static string Listener(string voice, string lang) {
    if ((lang == "en" || lang == "es") && Have("en")) return "parakeet";
    if (lang.Length == 2 && lang[1] == 'q' || lang == "tl") return lang;
    if ((lang == "te" || lang == "hi" || lang == "ta") && Have("te")) return "omni";
    return "whisper " + lang;
  }
  public static void StartListening(string dir, string voice, string lang, int threads) {
    Folder(dir, voice);
    any = lang == ""; asked = lang; home = dir; cores = threads;
    if (any) { Guess(null); if (Have("te")) Start("te"); if (Have("tl")) Start("tl"); lang = "en"; }
    Start(lang);
  }
  static bool any; static string home = "", asked = ""; static int cores = 2;
  public static string Lang = "", Near = "";
  static void Start(string lang) {
    string dir = home, voice = voiceDir; int threads = cores;
    kind = Listener(voice, lang);
    if (ears.ContainsKey(kind)) { used.Remove(kind); used.Add(kind); return; }
    IntPtr lib = Engine(dir);
    // Offsets are those of SherpaOnnxOfflineRecognizerConfig in sherpa-onnx v1.13.0, 64-bit.
    const int size = 608;
    IntPtr c = Marshal.AllocHGlobal(size);
    Marshal.Copy(new byte[size], 0, c, size);
    Marshal.WriteInt32(c, 0, 16000); Marshal.WriteInt32(c, 4, 80);
    Marshal.WriteInt32(c, 112, threads);
    Marshal.WriteIntPtr(c, 120, Utf8("cpu"));
    Marshal.WriteIntPtr(c, 528, Utf8("greedy_search"));
    if (kind == "parakeet") {
      Marshal.WriteIntPtr(c, 8, Utf8(Path.Combine(voice, "en-encoder.int8.onnx")));
      Marshal.WriteIntPtr(c, 16, Utf8(Path.Combine(voice, "en-decoder.int8.onnx")));
      Marshal.WriteIntPtr(c, 24, Utf8(Path.Combine(voice, "en-joiner.int8.onnx")));
      Marshal.WriteIntPtr(c, 104, Utf8(Path.Combine(voice, "en-tokens.txt")));
      Marshal.WriteIntPtr(c, 128, Utf8("nemo_transducer"));
    } else if (kind.Length == 2) {
      Marshal.WriteIntPtr(c, 40, Utf8(Path.Combine(voice, kind + "-model.int8.onnx")));
      Marshal.WriteIntPtr(c, 104, Utf8(Path.Combine(voice, kind + "-tokens.txt")));
    } else if (kind == "omni") {
      Marshal.WriteIntPtr(c, 304, Utf8(Path.Combine(voice, "te-model.int8.onnx")));
      Marshal.WriteIntPtr(c, 104, Utf8(Path.Combine(voice, "te-tokens.txt")));
    } else {
      Marshal.WriteIntPtr(c, 48, Utf8(Path.Combine(voice, "small-encoder.int8.onnx")));
      Marshal.WriteIntPtr(c, 56, Utf8(Path.Combine(voice, "small-decoder.int8.onnx")));
      Marshal.WriteIntPtr(c, 64, Utf8(lang));
      Marshal.WriteIntPtr(c, 72, Utf8("transcribe"));
      Marshal.WriteInt32(c, 80, 300);
      Marshal.WriteIntPtr(c, 104, Utf8(SafeTokens(voice)));
    }
    IntPtr made = Fn<CreateFn>(lib, "SherpaOnnxCreateOfflineRecognizer")(c);
    if (made == IntPtr.Zero) throw new Exception("Listening could not start.");
    if (used.Count > 4) { Fn<FreeFn>(lib, "SherpaOnnxDestroyOfflineRecognizer")(ears[used[0]]); ears.Remove(used[0]); used.RemoveAt(0); }
    ears[kind] = made; used.Add(kind);
  }
  // Whisper cuts letters of other languages into pieces, and the engine drops the pieces. In this copy of the list each
  // piece is written as %XX, and Plain puts the letters together again.
  static string SafeTokens(string voice) {
    string to = Path.Combine(voice, "safe-tokens.txt");
    if (File.Exists(to)) return to;
    StringBuilder o = new StringBuilder();
    foreach (string l in File.ReadAllLines(Path.Combine(voice, "small-tokens.txt"))) {
      int i = l.LastIndexOf(' '); if (i < 0) continue;
      if (i % 4 != 0) { o.Append(l).Append('\n'); continue; } // the end mark is a plain "="
      StringBuilder t = new StringBuilder();
      foreach (byte x in Convert.FromBase64String(l.Substring(0, i))) { if (x < 128 && x != 37) t.Append((char)x); else t.Append('%').Append(x.ToString("X2")); }
      o.Append(Convert.ToBase64String(Encoding.ASCII.GetBytes(t.ToString()))).Append(l.Substring(i)).Append('\n');
    }
    File.WriteAllText(to + ".part", o.ToString(), new UTF8Encoding(false));
    File.Move(to + ".part", to);
    return to;
  }
  static byte[] Plain(byte[] b) {
    MemoryStream m = new MemoryStream();
    for (int i = 0; i < b.Length; i++) {
      byte v;
      if (b[i] == 37 && i + 2 < b.Length && byte.TryParse(Encoding.ASCII.GetString(b, i + 1, 2), System.Globalization.NumberStyles.AllowHexSpecifier, null, out v)) { m.WriteByte(v); i += 2; }
      else m.WriteByte(b[i]);
    }
    return m.ToArray();
  }

  // Takes the WAV file the page makes (16-bit, 16 kHz, one channel) and returns the result as JSON.
  const string EverydayWords = " you he she we they my your the are was do does did can could will would should what how why when where who which this that and or for with from not yes please open close play stop start set show tell give send read write call find search make add put turn go get help time day today tomorrow morning night music song news weather reminder timer alarm email mail message volume next back more less thank thanks hello hi hey okay ok good bye sagi speak talk say telugu hindi tamil english one two three four five ten minute minutes hour lock up down off new delete save remember about pause louder repeat again translate explain draw sing joke story name ";
  static bool Everyday(string t) { return Everydays(t) > 0; }
  static int Everydays(string t) { int n = 0; foreach (string x in t.ToLowerInvariant().Split(' ', '.', ',', '?', '!')) if (x != "" && EverydayWords.IndexOf(" " + x + " ", StringComparison.Ordinal) >= 0) n++; return n; }
  // Languages with a listener of their own, which is better than the one for all.
  static string Ear(string l) { string k = l == "te" ? "tl" : l == "hi" ? "hq" : l == "ta" ? "tq" : l == "mr" ? "rq" : l == "bn" ? "bq" : l == "pa" ? "pq" : l == "gu" ? "gq" : ""; return k != "" && Have(k) ? k : ""; }
  static string With(string ear, byte[] wav) { Start(ear); return Words(Quiet(wav)); }
  public static string Hear(byte[] wav) {
    // "te,kn": the owner's own language first, then others that they also speak.
    string Near = SagiSpeak.Near ?? "", also = ""; int cut = Near.IndexOf(','); if (cut >= 0) { also = Near.Substring(cut + 1); Near = Near.Substring(0, cut); }
    if (!any && Ear(asked) != "") { Lang = ""; return With(Ear(asked), wav); }
    if (!any) { Lang = ""; return kind == "omni" && asked != "ta" ? Turn(Words(wav.Length < 192044 ? Quiet(wav) : wav), asked) : Words(wav); }
    // Follow the speaker. A quick guess says which language it is. For short sentences that guess is often wrong, so there
    // the words themselves decide: real English words, or clean letters of an Indian language.
    int n = (wav.Length - 44) / 2; float sec = n / 16000f; string l = Guess(wav), top;
    bool indian = Array.IndexOf(Indian, l) >= 0, europe = Array.IndexOf(Europe, l) >= 0, few = sec < 6; double all, pure;
    if (Have("te") && (indian || few)) {
      string p = null; bool real = l == "en", mute = false; int w = 0; double k = real ? 1 : 0;
      if (few && Have("en")) {
        Start("en"); p = Words(wav); k = Known(Text(p), out w); real = k >= 0.75 && w > 0;
        // "Ye bare": real words, but nobody says that. A short sentence needs an everyday word, or the sound of English.
        if (real && Near != "" && w < 7 && l != "en" && !Everyday(Text(p))) { real = false; k = 0; }
        // Clear English: no other listener has to hear it too. That saves a second or more.
        if (l == "en" && k >= 0.85 && w >= 3 && Everydays(Text(p)) >= 2) { Lang = "en"; return p; }
        if (w == 0 && !indian) { p = Words(Quiet(wav)); k = 1; real = true;
          // Nothing in English is not always silence: it can be a sentence in the owner's own language.
          int m; Known(Text(p), out m); if (m == 0 && Near != "") { k = 0; real = false; mute = true; } }
        if (real && w > 1 && !indian && Near == "") { Lang = l == "en" || !europe ? "en" : l; return p; }
      }
      Start("te"); string t = Words(few ? Quiet(wav) : wav); Letters(Text(t), out all, out top, out pure);
      if (mute && (all < 0.9 || Text(t).Trim().Split(' ').Length < 2)) { Lang = "en"; return p; }
      // "Tamila Pesse": no English words, and the Indian listener wrote Latin letters. The Telugu listener always writes what
      // it hears, and that shows whether it was an Indian language.
      if (all < 0.3 && Near != "" && k <= 0.5 && w > 0 && Have("tl")) { Start("tl"); string u = Words(Quiet(wav)); if (SpokenWords(Text(u), Near) != "") { t = u; Letters(Text(t), out all, out top, out pure); } }
      // Somebody who mostly speaks Telugu can say a sentence in Hindi, Tamil or Kannada. Then the small words tell it: "kya" and
      // "pesu" are never Telugu. "I do walleya cinema" is not English either: an unknown word, hardly an everyday one, and a
      // small word of the owner's own language.
      string other = Near == "" ? "" : SpokenWords(Text(t), Near);
      if (other == "hi" && Array.IndexOf(new[] { "pa", "gu", "bn", "or" }, Near) >= 0) other = "";
      if (other != "" && (Clear || k < 0.75 && other != Near || other == Near && k < 0.85 && w > 0 && all >= 0.9 && Everydays(Text(p)) < 2)) { Lang = other; return Ear(other) != "" ? With(Ear(other), wav) : Turn(t, other); }
      if (pure >= 0.9 && top != Near && Array.IndexOf(also.Split(','), top) >= 0) { Lang = top; return Ear(top) != "" ? With(Ear(top), wav) : t; }
      bool yes = pure >= 0.9 && (indian || top == Near) || !real && (indian && all >= 0.5 || all >= 0.6 || Near != "" && k <= 0.5 && all >= 0.3);
      if (yes) {
        // Long old Telugu words look like Malayalam. The owner's own language wins, unless the sound and the letters both say another one.
        bool own = Near != "" && (few || l != top || pure < 0.9 || Array.IndexOf(South, Near) >= 0 && Array.IndexOf(South, top) >= 0);
        string to = own ? Near : !few || l == top ? top : top == "te" || top == "kn" || top == "ml" ? "te" : top == "ta" ? "ta" : "hi";
        Lang = to; if (Ear(to) == "") return Turn(t, to);
        // A second look at what this listener wrote: "tamila pesu" in Telugu letters is still Tamil.
        t = With(Ear(to), wav); string again = Near == "" ? "" : SpokenWords(Text(t), to); if (again == "" || again == to || again == "hi" && Array.IndexOf(new[] { "pa", "gu", "bn", "or" }, to) >= 0) return t;
        Lang = again; return Ear(again) != "" ? With(Ear(again), wav) : Turn(t, again);
      }
      if (p != null && (real || !europe)) { Lang = "en"; return p; }
    }
    if (l == "" || indian && l != "te" && l != "hi" && l != "ta" || l != "en" && !europe && sec < 2.5f) l = "en"; // too short to be sure, or Indian English that looks like Bengali
    Start(l == "en" || europe && Have("en") ? "en" : l);
    Lang = l;
    return Words(wav);
  }
  static readonly string[] Indian = "te kn ml si ta hi ur mr pa ne bn as gu or sd sa".Split(' ');
  static readonly string[] South = { "te", "kn", "ml" };
  static readonly string[] Europe = "es fr de it pt nl pl ru uk cs sk ro hu bg hr sl da sv fi et lv lt mt el".Split(' ');
  static readonly string[] Blocks = "hi bn pa gu or ta te kn ml".Split(' '); // in the order of their letters, from U+0900 on
  static string Text(string json) {
    System.Text.RegularExpressions.Match m = System.Text.RegularExpressions.Regex.Match(json, "\"text\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
    return m.Success ? System.Text.RegularExpressions.Regex.Unescape(m.Groups[1].Value) : "";
  }
  // The same recording with a little silence around it. Short sentences are heard better that way. The last part before the first
  // word is a very soft noise, like a quiet room: right after perfect silence the first letter gets lost ("naku" became "aku").
  static byte[] Quiet(byte[] wav) { byte[] b = new byte[wav.Length + 51200]; Array.Copy(wav, 0, b, 0, 44); uint r = 7; for (int i = 44 + 9600; i < 44 + 19200; i += 2) { r = unchecked(r * 1103515245 + 12345); short v = (short)((int)((r >> 16) % 61) - 30); b[i] = (byte)v; b[i + 1] = (byte)(v >> 8); } Array.Copy(wav, 44, b, 44 + 19200, wav.Length - 44); return b; }
  // How many of the words are real English words.
  static HashSet<string> english;
  static double Known(string t, out int words) {
    if (english == null) {
      english = new HashSet<string>(); string f = Path.Combine(home, "lexicon-us-en.txt");
      if (File.Exists(f)) foreach (string x in File.ReadAllLines(f)) { int i = x.IndexOf(' '); if (i > 0) english.Add(x.Substring(0, i).ToLowerInvariant()); }
    }
    words = 0; int good = 0;
    foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(t.ToLowerInvariant(), "[\\p{L}]+(?:'[a-z]+)?|\\d+")) { words++; if (english.Contains(m.Value) || char.IsDigit(m.Value[0]) || m.Value == "sagi") good++; }
    return words == 0 ? 0 : (double)good / words;
  }
  // all: the share of Indian letters. top: the language with the most letters, and pure: its share.
  static void Letters(string t, out double all, out string top, out double pure) {
    int[] c = new int[9]; int n = 0, a = 0, best = 0; top = ""; all = pure = 0;
    foreach (char x in t) { if (x >= 0x900 && x < 0xD80) { c[(x - 0x900) >> 7]++; a++; n++; } else if (char.IsLetter(x)) n++; }
    if (n < 2) return;
    for (int i = 0; i < 9; i++) if (c[i] > best) { best = c[i]; top = Blocks[i]; }
    all = (double)a / n; pure = (double)best / n;
  }
  // The letters of these languages stand in the same order, so a sound written in a neighbour's letters can be written in the right ones.
  static string Turn(string t, string to) {
    if (to == "mr" || to == "ne") to = "hi"; int k = Array.IndexOf(Blocks, to), b = 0x900 + 0x80 * k; if (k < 0) return t; // Marathi is written like Hindi
    if (to == "ta") return Tamil(t); StringBuilder o = new StringBuilder();
    foreach (char x in t) { char y = x >= 0x900 && x < 0xD80 && x != 0x964 && x != 0x965 ? (char)(b + (x & 0x7F)) : x; if (y != 0xC3C) o.Append(y); }
    return o.ToString();
  }
  // The same sound is written differently by each listener. A folded word keeps only what all of them hear: "peesu", "pesa" and
  // "besu" become one. The letters of all Indian languages stand in the same order, so one table is enough.
  static readonly string Folds = "00282800000505070709090000000f0f0f00090909151515152838383838281f1f1f1f282424242428282a2a2a2a2e2f3030323232353838383900000000003f3f414100000047474700414141000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000", Chillu = "282830323215";
  static string Fold(string w) {
    StringBuilder o = new StringBuilder();
    foreach (char c in w) {
      if (c < 0x900 || c >= 0xD80) continue;
      int x = c & 0x7F; x = c >= 0xD7A ? Convert.ToInt32(Chillu.Substring((x - 0x7A) * 2, 2), 16) : Convert.ToInt32(Folds.Substring(x * 2, 2), 16);
      if (x > 0 && (o.Length == 0 || o[o.Length - 1] != (char)x)) o.Append((char)x);
    }
    return o.ToString();
  }
  static readonly string[] Tongues = { "te", "hi", "ta", "kn", "ml", "mr" }, Called = { "\u0c24\u0c46\u0c32\u0c41\u0c17\u0c41", "\u0c39\u0c3f\u0c02\u0c26\u0c3f", "\u0c24\u0c2e\u0c3f\u0c33", "\u0c15\u0c28\u0c21", "\u0c2e\u0c32\u0c2f\u0c3e\u0c33 \u0c2e\u0c32\u0c2f\u0c3e\u0c32 \u0c2e\u0c32\u0c4d\u0c2f\u0c3e\u0c32", "\u092e\u0930\u093e\u0920\u0940" };
  static Dictionary<string, HashSet<string>> small; // for each language; a word that ends with * may go on
  // Which Indian language the small everyday words belong to, or "" when they do not tell. The owner's own language wins when
  // it has as many of them.
  static bool Clear; // beyond doubt: two or more such words, and nearly half of the sentence
  static string SpokenWords(string t, string near) {
    if (small == null) {
      small = new Dictionary<string, HashSet<string>>(); foreach (string l in Tongues) small[l] = new HashSet<string>();
      string f = Path.Combine(home, "small-words.txt");
      if (File.Exists(f)) foreach (string line in File.ReadAllLines(f, Encoding.UTF8)) { string[] p = line.Split(' '); if (small.ContainsKey(p[0])) for (int i = 1; i < p.Length; i++) small[p[0]].Add(Fold(p[i]) + (p[i].EndsWith("*") ? "*" : "")); }
    }
    List<string> words = new List<string>();
    foreach (string w in t.Split(' ', ',', '.', '?', '!', '\u0964')) { string k = Fold(w); if (k != "") words.Add(k); }
    Dictionary<string, int> hits = new Dictionary<string, int>(); Dictionary<string, bool> named = new Dictionary<string, bool>();
    for (int a = 0; a < Tongues.Length; a++) {
      string l = Tongues[a]; hits[l] = 0; named[l] = false;
      foreach (string w in words) {
        bool ok = small[l].Contains(w);
        for (int i = 3; !ok && i <= w.Length; i++) ok = small[l].Contains(w.Substring(0, i) + "*");
        if (ok) hits[l]++;
        foreach (string c in Called[a].Split(' ')) if (w.StartsWith(Fold(c), StringComparison.Ordinal)) named[l] = true;
      }
    }
    string best = ""; int n = 0;
    foreach (string l in Tongues) if (hits[l] > n || hits[l] == n && l == near) { best = l; n = hits[l]; }
    int own = near != "" && hits.ContainsKey(near) ? hits[near] : 0;
    Clear = n > 1 && n * 5 >= words.Count * 2;
    return n == 0 || best != near && (own >= n || n * 5 < words.Count || n < 2 && words.Count > 2 && !named[best]) ? "" : best;
  }
  // Tamil has fewer letters than its neighbours, so several of theirs become one.
  static string Tamil(string t) {
    StringBuilder o = new StringBuilder();
    for (int i = 0; i < t.Length; i++) {
      char c = t[i]; if (c < 0x900 || c >= 0xD80 || c == 0x964 || c == 0x965 || c >= 0xB80 && c < 0xC00) { o.Append(c); continue; }
      int x = c & 0x7F;
      if (x == 1 || x == 2) { // the nasal sound takes the place of the next letter
        int n = i + 1 < t.Length ? t[i + 1] & 0x7F : 0;
        x = n >= 0x15 && n <= 0x18 ? 0x19 : n >= 0x1A && n <= 0x1D ? 0x1E : n >= 0x1F && n <= 0x22 ? 0x23 : n >= 0x24 && n <= 0x27 ? 0x28 : 0x2E;
        o.Append((char)(0xB80 + x)).Append('\u0bcd'); continue;
      }
      if (x == 0x3C || x == 0x0B || x == 0x43) continue;
      x = x >= 0x15 && x <= 0x18 ? 0x15 : x == 0x1B || x >= 0x36 && x <= 0x38 ? 0x1A : x == 0x1D ? 0x1C : x >= 0x1F && x <= 0x22 ? 0x1F : x >= 0x24 && x <= 0x27 ? 0x24 : x >= 0x2A && x <= 0x2D ? 0x2A : x;
      o.Append((char)(0xB80 + x));
    }
    return o.ToString();
  }
  // Which language is spoken, as two letters. Without a recording it only gets ready.
  static IntPtr ear0;
  static string Guess(byte[] wav) {
    IntPtr lib = Engine(home);
    if (ear0 == IntPtr.Zero) {
      IntPtr c = Marshal.AllocHGlobal(40); Marshal.Copy(new byte[40], 0, c, 40);
      Marshal.WriteIntPtr(c, 0, Utf8(Path.Combine(voiceDir, "small-encoder.int8.onnx")));
      Marshal.WriteIntPtr(c, 8, Utf8(Path.Combine(voiceDir, "small-decoder.int8.onnx")));
      Marshal.WriteInt32(c, 24, cores); Marshal.WriteIntPtr(c, 32, Utf8("cpu"));
      ear0 = Fn<CreateFn>(lib, "SherpaOnnxCreateSpokenLanguageIdentification")(c);
      if (ear0 == IntPtr.Zero) throw new Exception("Listening could not start.");
    }
    if (wav == null) return "";
    IntPtr s = Fn<PtrFn>(lib, "SherpaOnnxSpokenLanguageIdentificationCreateOfflineStream")(ear0);
    try {
      float[] f = new float[(wav.Length - 44) / 2]; for (int i = 0; i < f.Length; i++) f[i] = BitConverter.ToInt16(wav, 44 + i * 2) / 32768f;
      Fn<AcceptFn>(lib, "SherpaOnnxAcceptWaveformOffline")(s, 16000, f, f.Length);
      IntPtr r = Fn<PairPtr>(lib, "SherpaOnnxSpokenLanguageIdentificationCompute")(ear0, s);
      if (r == IntPtr.Zero) return "en";
      string l = Marshal.PtrToStringAnsi(Marshal.ReadIntPtr(r)) ?? "en";
      Fn<FreeFn>(lib, "SherpaOnnxDestroySpokenLanguageIdentificationResult")(r);
      return l;
    } finally { Fn<FreeFn>(lib, "SherpaOnnxDestroyOfflineStream")(s); }
  }
  // The sound of a voice as a list of numbers. The same person gives nearly the same numbers with every sentence, so the page can
  // tell whether the owner is speaking. Nothing is stored here, and nothing leaves the computer. helper/who.go does the same on Mac.
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int SizeFn(IntPtr a);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int ReadyFn(IntPtr a, IntPtr b);
  static IntPtr whoEar;
  public static string Who(string dir, string voice, byte[] wav) {
    string f = Path.Combine(voice, "me.onnx"); if (!File.Exists(f)) throw new Exception("missing"); IntPtr lib = Engine(dir);
    if (whoEar == IntPtr.Zero) {
      IntPtr c = Marshal.AllocHGlobal(24); Marshal.Copy(new byte[24], 0, c, 24); Marshal.WriteIntPtr(c, 0, Utf8(f)); Marshal.WriteInt32(c, 8, 2); Marshal.WriteIntPtr(c, 16, Utf8("cpu"));
      whoEar = Fn<CreateFn>(lib, "SherpaOnnxCreateSpeakerEmbeddingExtractor")(c); if (whoEar == IntPtr.Zero) throw new Exception("The voice check could not start.");
    }
    float[] x = new float[(wav.Length - 44) / 2]; if (x.Length < 8000) throw new Exception("too short"); for (int i = 0; i < x.Length; i++) x[i] = BitConverter.ToInt16(wav, 44 + i * 2) / 32768f;
    IntPtr s = Fn<PtrFn>(lib, "SherpaOnnxSpeakerEmbeddingExtractorCreateStream")(whoEar);
    try {
      Fn<AcceptFn>(lib, "SherpaOnnxOnlineStreamAcceptWaveform")(s, 16000, x, x.Length); Fn<FreeFn>(lib, "SherpaOnnxOnlineStreamInputFinished")(s);
      if (Fn<ReadyFn>(lib, "SherpaOnnxSpeakerEmbeddingExtractorIsReady")(whoEar, s) == 0) throw new Exception("too short");
      IntPtr p = Fn<PairPtr>(lib, "SherpaOnnxSpeakerEmbeddingExtractorComputeEmbedding")(whoEar, s); if (p == IntPtr.Zero) throw new Exception("No result.");
      float[] v = new float[Fn<SizeFn>(lib, "SherpaOnnxSpeakerEmbeddingExtractorDim")(whoEar)]; Marshal.Copy(p, v, 0, v.Length); Fn<FreeFn>(lib, "SherpaOnnxSpeakerEmbeddingExtractorDestroyEmbedding")(p);
      return string.Join(",", Array.ConvertAll(v, delegate(float y) { return y.ToString("0.0000", System.Globalization.CultureInfo.InvariantCulture); }));
    } finally { Fn<FreeFn>(lib, "SherpaOnnxDestroyOnlineStream")(s); }
  }
  static string Words(byte[] wav) {
    int n = (wav.Length - 44) / 2, room = 29 * 16000 - n;
    bool whisper = kind.StartsWith("whisper");
    // Whisper writes long sentences in other languages only when it has time for them.
    float[] f = new float[whisper && kind != "whisper en" && room > 0 ? n + Math.Min(room, 14 * 16000) : n];
    for (int i = 0; i < n; i++) f[i] = BitConverter.ToInt16(wav, 44 + i * 2) / 32768f;
    IntPtr s = Fn<PtrFn>(engine, "SherpaOnnxCreateOfflineStream")(ears[kind]);
    try {
      Fn<AcceptFn>(engine, "SherpaOnnxAcceptWaveformOffline")(s, 16000, f, f.Length);
      Fn<PairFn>(engine, "SherpaOnnxDecodeOfflineStream")(ears[kind], s);
      IntPtr j = Fn<PtrFn>(engine, "SherpaOnnxGetOfflineStreamResultAsJson")(s);
      if (j == IntPtr.Zero) throw new Exception("No result.");
      int len = 0; while (Marshal.ReadByte(j, len) != 0) len++;
      byte[] b = new byte[len]; Marshal.Copy(j, b, 0, len);
      Fn<FreeFn>(engine, "SherpaOnnxDestroyOfflineStreamResultJson")(j);
      return Encoding.UTF8.GetString(whisper ? Plain(b) : b).Replace("\uFFFD", "");
    } finally { Fn<FreeFn>(engine, "SherpaOnnxDestroyOfflineStream")(s); }
  }

  static IntPtr Mouth(string dir, string lang, int threads) {
    if (mouths.ContainsKey(lang)) return mouths[lang];
    IntPtr lib = Engine(dir);
    generate = Fn<GenerateFn>(lib, "SherpaOnnxOfflineTtsGenerate");
    free = Fn<FreeFn>(lib, "SherpaOnnxDestroyOfflineTtsGeneratedAudio");
    // Offsets are those of SherpaOnnxOfflineTtsConfig in sherpa-onnx v1.13.0, 64-bit.
    const int size = 448;
    IntPtr c = Marshal.AllocHGlobal(size);
    Marshal.Copy(new byte[size], 0, c, size);
    if (lang != "en" && lang != "hi") { // a voice of its own, not one of Kokoro's
      Marshal.WriteIntPtr(c, 0, Utf8(Path.Combine(dir, lang + ".onnx")));
      Marshal.WriteIntPtr(c, 16, Utf8(Path.Combine(dir, lang + "-tokens.txt")));
      if (lang != "in") Marshal.WriteIntPtr(c, 24, Utf8(Path.Combine(dir, "espeak-ng-data"))); // that one reads letters, the others need the rules of the language
      PutFloat(c, 32, 0.667f); PutFloat(c, 36, 0.8f); PutFloat(c, 40, 1f);
    } else {
      Marshal.WriteIntPtr(c, 128, Utf8(Path.Combine(dir, "model.onnx")));
      Marshal.WriteIntPtr(c, 136, Utf8(Path.Combine(dir, "voices.bin")));
      Marshal.WriteIntPtr(c, 144, Utf8(Path.Combine(dir, "tokens.txt")));
      Marshal.WriteIntPtr(c, 152, Utf8(Path.Combine(dir, "espeak-ng-data")));
      PutFloat(c, 160, 1f);
      if (lang == "hi") Marshal.WriteIntPtr(c, 184, Utf8("hi"));
      else Marshal.WriteIntPtr(c, 176, Utf8(Path.Combine(dir, "lexicon-us-en.txt") + "," + Path.Combine(dir, "lexicon-zh.txt")));
    }
    Marshal.WriteInt32(c, 56, threads);
    Marshal.WriteIntPtr(c, 64, Utf8("cpu"));
    Marshal.WriteInt32(c, 424, 1);
    PutFloat(c, 440, 0.2f);
    IntPtr made = Fn<CreateFn>(lib, "SherpaOnnxCreateOfflineTts")(c);
    if (made == IntPtr.Zero) throw new Exception("The voice could not start.");
    mouths[lang] = made;
    return made;
  }

  // The voices inside the Indian voice file.
  static readonly string[] IndianVoice = "te 19 ta 18 kn 8 ml 11 mr 12 bn 2 pa 15 ne 14".Split(' ');
  // Returns a complete WAV file.
  public static byte[] Say(string dir, string voice, string text, int sid, float speed, string lang, int threads) {
    Folder(dir, voice);
    int own = Array.IndexOf(IndianVoice, lang);
    if (own >= 0 && Have("in") && (lang != "te" || !Have("te"))) { // Telugu has a better voice of its own
      lang = "in"; sid = int.Parse(IndianVoice[own + 1]); }
    else if (lang != "en" && lang != "tl" && lang != "in" && Have(lang)) sid = 0;
    else if (lang != "hi") lang = "en";
    IntPtr tts = Mouth(dir, lang, threads);
    IntPtr t = Utf8(text);
    IntPtr a = IntPtr.Zero;
    try {
      a = generate(tts, t, sid, speed);
      if (a == IntPtr.Zero) throw new Exception("The voice made no sound.");
      int n = Marshal.ReadInt32(a, 8), rate = Marshal.ReadInt32(a, 12);
      float[] f = new float[n];
      if (n > 0) Marshal.Copy(Marshal.ReadIntPtr(a), f, 0, n);
      MemoryStream m = new MemoryStream(44 + n * 2);
      BinaryWriter w = new BinaryWriter(m);
      w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + n * 2); w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
      w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(rate); w.Write(rate * 2); w.Write((short)2); w.Write((short)16);
      w.Write(Encoding.ASCII.GetBytes("data")); w.Write(n * 2);
      foreach (float x in f) w.Write((short)(Math.Max(-1f, Math.Min(1f, x)) * 32767));
      w.Flush();
      return m.ToArray();
    } finally { Marshal.FreeHGlobal(t); if (a != IntPtr.Zero) free(a); }
  }

  // Better listening and more voices. They are large, so Sagi downloads them only when the owner presses Download.
  // Every file has a fixed version and is checked before it is used. helper/extra.go does the same on Mac.
  class Part { public string Dir, Name, Url, Sum; public long Size; public Part(string d, string n, string u, long s, string h) { Dir = d; Name = n; Url = "https://huggingface.co/" + u; Size = s; Sum = h; } }
  const string P = "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/47ae16ffe8296c615b38407145d645adf5f9e8c0/";
  const string O = "csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/resolve/6abf1ece20cd2308bdb7d13cd78ec1c44fa4c094/";
  const string C = "csndhanasekar/sherpa-onnx-indicconformer-te-int8/resolve/638940e6fe0302e50042e865a26d5e45579ebce5/";
  static readonly Dictionary<string, Part[]> extras = new Dictionary<string, Part[]> {
    // Tells voices apart (3D-Speaker CAM++, Apache 2.0).
    { "me", new[] { new Part("voice", "me.onnx", "csukuangfj/speaker-embedding-models/resolve/3b5eb92b942ace929e479b6987108d291438547f/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx", 29596979, "98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5") } },
    // Better listening for Indian languages (AI4Bharat IndicConformer).
    { "rq", new[] {
      new Part("voice", "rq-tokens.txt", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"),
      new Part("voice", "rq-model.int8.onnx", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/mr/model.int8.onnx", 197595593, "1ea81e55c4b9b12624c9d02a5b9c1b6f7c871c78a55ff52d333f81cb5136eaf2") } },
    { "bq", new[] {
      new Part("voice", "bq-tokens.txt", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"),
      new Part("voice", "bq-model.int8.onnx", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/bn/model.int8.onnx", 197595578, "e9120a534f69df065314be468bf15579f1b92a4cd8c07ad119b80b69244718a8") } },
    { "pq", new[] {
      new Part("voice", "pq-tokens.txt", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"),
      new Part("voice", "pq-model.int8.onnx", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/pa/model.int8.onnx", 197595548, "ccd02e5ae7e71b6719de517c2819ce570247c1d9e79b3348e76cfd5eb3e5dbbc") } },
    { "gq", new[] {
      new Part("voice", "gq-tokens.txt", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"),
      new Part("voice", "gq-model.int8.onnx", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/gu/model.int8.onnx", 197595461, "822ed7f0b809bbd479275bf91c913d05564b88c0d082bbcba2f37999b88cb598") } },
    { "hq", new[] {
      new Part("voice", "hq-tokens.txt", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"),
      new Part("voice", "hq-model.int8.onnx", "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/hi/model.int8.onnx", 197595593, "915c71e04dd7e5378a4057fdebb252b3a587188e4e99db6d7ce0909ad5ad05fa") } },
    { "tq", new[] {
      new Part("voice", "tq-tokens.txt", "csndhanasekar/sherpa-onnx-indicconformer-ta-int8/resolve/a41ba03ed8e489eda5e108cb49099b7c9cf83e8b/tokens.txt", 3299, "61c6ad5e1d4b28ebbd38853209cf169bdc4dcd62cc32d9ec5185f3530371636d"),
      new Part("voice", "tq-model.int8.onnx", "csndhanasekar/sherpa-onnx-indicconformer-ta-int8/resolve/a41ba03ed8e489eda5e108cb49099b7c9cf83e8b/model.int8.onnx", 137563718, "dfedd42ca1a143fa0f08808b6b5d8f03d1a86e904d68375b335e39417128c0de") } },
    // Indian languages (AI4Bharat, CC BY 4.0) and one voice each for more languages of the world (Piper).
    { "in", new[] {
      new Part("speak", "in-tokens.txt", "MatiasLin/sherpa-onnx-vits-rasa-13/resolve/b5afd4e991e3bdd6195528de650e2ed219d47506/tokens.txt", 9556, "32ad56b2533484ccd61f8c783cc32b1f90ae06e65469476548c2f832eb6d3a9c"),
      new Part("speak", "in.onnx", "MatiasLin/sherpa-onnx-vits-rasa-13/resolve/b5afd4e991e3bdd6195528de650e2ed219d47506/model.onnx", 123338635, "4473f8d0b6f738196c1626bbf337cda99b34749b638bb7234c4cb8e1992bf804") } },
    { "de", new[] {
      new Part("speak", "de-tokens.txt", "csukuangfj/vits-piper-de_DE-thorsten-medium/resolve/da8bed7888b27d17e1aa8fbd53e6703ab939583a/tokens.txt", 907, "2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36"),
      new Part("speak", "de.onnx", "csukuangfj/vits-piper-de_DE-thorsten-medium/resolve/da8bed7888b27d17e1aa8fbd53e6703ab939583a/de_DE-thorsten-medium.onnx", 63201421, "1c305abe13dda2f50a9783da3e7645396833cdf2d09f24fa9a823c91293d65a6") } },
    { "fr", new[] {
      new Part("speak", "fr-tokens.txt", "csukuangfj/vits-piper-fr_FR-siwis-medium/resolve/6b956227093bc8f9c05e5549508c4a510e97ef26/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"),
      new Part("speak", "fr.onnx", "csukuangfj/vits-piper-fr_FR-siwis-medium/resolve/6b956227093bc8f9c05e5549508c4a510e97ef26/fr_FR-siwis-medium.onnx", 63201421, "830f55d861ce7c8a442fd5593890ff5ee50c9d5efd4c4f42d24d537fe46d2d52") } },
    { "es", new[] {
      new Part("speak", "es-tokens.txt", "csukuangfj/vits-piper-es_MX-claude-high/resolve/802b53b82c60d3de4f8b965314ac99bbec2499b0/tokens.txt", 940, "ef3a7e4a8d1af0c9d4dc45aaae1a6242ebe24a7ed6f3d025a49eb29682784c6d"),
      new Part("speak", "es.onnx", "csukuangfj/vits-piper-es_MX-claude-high/resolve/802b53b82c60d3de4f8b965314ac99bbec2499b0/es_MX-claude-high.onnx", 63122441, "f5eceb904655a60141037d957f21e6257efa93b8c8b7b818c0c57396217bcb1c") } },
    { "pt", new[] {
      new Part("speak", "pt-tokens.txt", "csukuangfj/vits-piper-pt_BR-faber-medium/resolve/4f385076a8f9d5bc7b4cd9fea4dc77e6e8ca8167/tokens.txt", 907, "2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36"),
      new Part("speak", "pt.onnx", "csukuangfj/vits-piper-pt_BR-faber-medium/resolve/4f385076a8f9d5bc7b4cd9fea4dc77e6e8ca8167/pt_BR-faber-medium.onnx", 63201428, "39fb6b580d6d40a3230b7a9d0851d282074537b9694892b5b3cd90ff87c6cbb3") } },
    { "nl", new[] {
      new Part("speak", "nl-tokens.txt", "csukuangfj/vits-piper-nl_BE-nathalie-medium/resolve/1356793b677b4effa325817d758902c88d775709/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"),
      new Part("speak", "nl.onnx", "csukuangfj/vits-piper-nl_BE-nathalie-medium/resolve/1356793b677b4effa325817d758902c88d775709/nl_BE-nathalie-medium.onnx", 63201420, "d6901ce5548dc4ca2d7f42fd5e53647fdd790b5b6a4350aa8b4e24adc3e903dc") } },
    { "pl", new[] {
      new Part("speak", "pl-tokens.txt", "csukuangfj/vits-piper-pl_PL-gosia-medium/resolve/bdee685fb766e9f9c97caa75094f9a3d13441521/tokens.txt", 907, "2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36"),
      new Part("speak", "pl.onnx", "csukuangfj/vits-piper-pl_PL-gosia-medium/resolve/bdee685fb766e9f9c97caa75094f9a3d13441521/pl_PL-gosia-medium.onnx", 63201421, "6e02e04a26ff2a96fe5780dad58df0d5249177ba96a6bbe1fe2ba5a6714d17e4") } },
    { "cs", new[] {
      new Part("speak", "cs-tokens.txt", "csukuangfj/vits-piper-cs_CZ-jirka-medium/resolve/14061e2f0c1b212be50bc32445e77b490c041ef4/tokens.txt", 954, "620e1aecf1a68fea3ba5850d137b0138fa2037c9b372dad13b95a2a215d0849a"),
      new Part("speak", "cs.onnx", "csukuangfj/vits-piper-cs_CZ-jirka-medium/resolve/14061e2f0c1b212be50bc32445e77b490c041ef4/cs_CZ-jirka-medium.onnx", 63201422, "d41a2b0a0d488c5796b8eed3403155ee0556b7642268111f655334df97e918b8") } },
    { "sv", new[] {
      new Part("speak", "sv-tokens.txt", "csukuangfj/vits-piper-sv_SE-nst-medium/resolve/04df2eea5794c14b235bb25f35f69bf4f7d5592d/tokens.txt", 763, "42d1a69ed2b91a51928a711aa228ed9f3dc021c6d359a3e9c4f37eb1d20f80bd"),
      new Part("speak", "sv.onnx", "csukuangfj/vits-piper-sv_SE-nst-medium/resolve/04df2eea5794c14b235bb25f35f69bf4f7d5592d/sv_SE-nst-medium.onnx", 63104654, "61dd6f6a45801fb51117a74cff17957428d7156d747b163fa1fbb9c1df26278d") } },
    { "ro", new[] {
      new Part("speak", "ro-tokens.txt", "csukuangfj/vits-piper-ro_RO-mihai-medium/resolve/b7955c4f2151846c863e197689ec2bcb74b1de8d/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"),
      new Part("speak", "ro.onnx", "csukuangfj/vits-piper-ro_RO-mihai-medium/resolve/b7955c4f2151846c863e197689ec2bcb74b1de8d/ro_RO-mihai-medium.onnx", 63201423, "bbeedb8a14a28a089c5bc47e689dc6053c6190abbd00d591033de0f4ed6eae8b") } },
    { "vi", new[] {
      new Part("speak", "vi-tokens.txt", "csukuangfj/vits-piper-vi_VN-vais1000-medium/resolve/3d92898cf942406c23330da466a831d3d923c2a2/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"),
      new Part("speak", "vi.onnx", "csukuangfj/vits-piper-vi_VN-vais1000-medium/resolve/3d92898cf942406c23330da466a831d3d923c2a2/vi_VN-vais1000-medium.onnx", 63201425, "7264e130a2f2e62c2dd586e3790ba054b669f9f72a2bdb2c0d60207136611576") } },
    { "tl", new[] {
      new Part("voice", "tl-tokens.txt", C + "tokens.txt", 2963, "02488cdcc1e893b392b1ba24f47508e7b7c64b117be249a0d09c5d8b65ecdfcb"),
      new Part("voice", "tl-model.int8.onnx", C + "model.int8.onnx", 137563720, "076cce7dfc7103d35776323c29cb13422be914d58018f625c08cbb0471683359") } },
    { "en", new[] {
      new Part("voice", "en-tokens.txt", P + "tokens.txt", 93939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"),
      new Part("voice", "en-joiner.int8.onnx", P + "joiner.int8.onnx", 6355277, "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98"),
      new Part("voice", "en-decoder.int8.onnx", P + "decoder.int8.onnx", 11845274, "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5"),
      new Part("voice", "en-encoder.int8.onnx", P + "encoder.int8.onnx", 653312901, "269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8") } },
    { "te", new[] {
      new Part("speak", "te.onnx", "rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/te/te_IN/padmavathi/medium/te_IN-padmavathi-medium.onnx", 63516050, "414aa5960d91ceb6e45bbdf8c27fdc71af09f205130d7be4e99470f3c2cfa57d"),
      new Part("voice", "te-tokens.txt", O + "tokens.txt", 86423, "a7a044c52cb29cbe8b0dc1953e92cefd4ca16b0ed968177b6beab21f9a7d0b31"),
      new Part("voice", "te-model.int8.onnx", O + "model.int8.onnx", 365352120, "e7c4e54ee4c4c47829cc6667d5d00ed8ea7bef1dcfeef0fce766f77752a2726c") } }
  };
  static string speakDir, voiceDir;
  static readonly Dictionary<string, string> now = new Dictionary<string, string>();
  static readonly List<string> busy = new List<string>();
  static void Folder(string speak, string voice) { speakDir = speak; voiceDir = voice; }
  static string Where(Part p) { return Path.Combine(p.Dir == "speak" ? speakDir : voiceDir, p.Name); }
  static bool Have(string k) { if (!extras.ContainsKey(k)) return false; foreach (Part p in extras[k]) if (!File.Exists(Where(p))) return false; return true; }
  // "ready", "missing", a number while downloading, or "error: ..."
  public static string Extra(string speak, string voice, string k, bool start) {
    Folder(speak, voice);
    if (!extras.ContainsKey(k)) throw new Exception("Sagi does not know that voice.");
    if (Have(k)) return "ready";
    lock (now) {
      if (start && !busy.Contains(k)) { busy.Add(k); now[k] = "0"; Thread t = new Thread(delegate() { Get(k); }); t.IsBackground = true; t.Start(); }
      return now.ContainsKey(k) ? now[k] : "missing";
    }
  }
  public static bool Busy { get { lock (now) return busy.Count > 0; } }
  static void Get(string k) {
    long all = 0, before = 0; string bad = null;
    foreach (Part p in extras[k]) all += p.Size;
    try {
      foreach (Part p in extras[k]) {
        long b = before;
        if (!File.Exists(Where(p))) Fetch(p, delegate(long n) { lock (now) now[k] = ((b + n) * 100 / all).ToString(); });
        before += p.Size;
      }
    } catch (Exception e) { bad = e.Message; }
    lock (now) { busy.Remove(k); if (bad == null) now.Remove(k); else now[k] = "error: " + bad; }
  }
  // Downloads one file. A lost connection continues where it stopped.
  static void Fetch(Part p, Action<long> tell) {
    string to = Where(p), tmp = to + ".part";
    ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
    for (int t = 0; t < 6; t++) {
      if (t > 0) Thread.Sleep(t * 2000);
      bool full = false;
      using (FileStream f = new FileStream(tmp, FileMode.OpenOrCreate, FileAccess.ReadWrite)) {
        long at = f.Seek(0, SeekOrigin.End);
        if (at < p.Size) {
          try {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(p.Url);
            r.UserAgent = "Sagi"; r.Timeout = 30000; r.ReadWriteTimeout = 30000; if (at > 0) r.AddRange(at);
            using (HttpWebResponse a = (HttpWebResponse)r.GetResponse()) using (Stream s = a.GetResponseStream()) {
              if (a.StatusCode == HttpStatusCode.OK && at > 0) { f.SetLength(0); at = 0; }
              byte[] b = new byte[1 << 18]; int n;
              while (at <= p.Size && (n = s.Read(b, 0, b.Length)) > 0) {
                try { f.Write(b, 0, n); f.Flush(); } catch (IOException) { throw new InvalidOperationException("There is not enough free space on this computer."); }
                at += n; tell(at);
              }
            }
          } catch (WebException) { } catch (IOException) { }
        }
        if (at < p.Size) continue;
        f.Seek(0, SeekOrigin.Begin);
        using (SHA256 h = SHA256.Create()) full = BitConverter.ToString(h.ComputeHash(f)).Replace("-", "").ToLowerInvariant() == p.Sum;
        if (full && p.Name == "te.onnx") { byte[] n = Notes(); f.Seek(0, SeekOrigin.End); f.Write(n, 0, n.Length); }
        if (full && p.Name == "in.onnx") { byte[] n = Calm(); f.Seek(0, SeekOrigin.End); f.Write(n, 0, n.Length); }
      }
      if (full) { File.Move(tmp, to); return; }
      File.Delete(tmp);
    }
    throw new Exception("The download stopped. Check your internet connection and try again.");
  }
  // The Indian voice wants to know its mood, but the speech engine does not send one. So the mood "talking" (4) is added to
  // the end of the file as a fixed value.
  static byte[] Calm() {
    byte[] n = Encoding.ASCII.GetBytes("emotion_id"), t = Join(new byte[] { 8, 1, 16, 7, 56, 4, 66, (byte)n.Length }, n), g = Join(new byte[] { 42, (byte)t.Length }, t);
    return Join(new byte[] { 58, (byte)g.Length }, g);
  }
  static byte[] Join(byte[] a, byte[] b) { byte[] o = new byte[a.Length + b.Length]; a.CopyTo(o, 0); b.CopyTo(o, a.Length); return o; }
  // The speech engine reads these notes from the end of the voice file. The voice itself does not have them.
  static byte[] Notes() {
    MemoryStream o = new MemoryStream();
    foreach (string x in new[] { "model_type=vits", "comment=piper", "language=Telugu", "voice=te", "has_espeak=1", "n_speakers=1", "sample_rate=22050" }) {
      string[] kv = x.Split('=');
      o.WriteByte(114); o.WriteByte((byte)(kv[0].Length + kv[1].Length + 4));
      o.WriteByte(10); o.WriteByte((byte)kv[0].Length); o.Write(Encoding.ASCII.GetBytes(kv[0]), 0, kv[0].Length);
      o.WriteByte(18); o.WriteByte((byte)kv[1].Length); o.Write(Encoding.ASCII.GetBytes(kv[1]), 0, kv[1].Length);
    }
    return o.ToArray();
  }
}
