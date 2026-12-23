// Small bridge to the sherpa-onnx speech engine. Keeps the voice in memory so answers start quickly.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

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

  static readonly bool Win = Path.DirectorySeparatorChar == '\\';
  static IntPtr tts;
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

  // Listening. The model stays in memory, so your words appear quickly.
  static IntPtr ears;
  static string earsLang;
  public static void StartListening(string dir, string voice, string lang, int threads) {
    if (ears != IntPtr.Zero && earsLang == lang) return;
    IntPtr lib = Engine(dir);
    // Offsets are those of SherpaOnnxOfflineRecognizerConfig in sherpa-onnx v1.13.0, 64-bit.
    const int size = 608;
    IntPtr c = Marshal.AllocHGlobal(size);
    Marshal.Copy(new byte[size], 0, c, size);
    Marshal.WriteInt32(c, 0, 16000); Marshal.WriteInt32(c, 4, 80);
    Marshal.WriteIntPtr(c, 48, Utf8(Path.Combine(voice, "small-encoder.int8.onnx")));
    Marshal.WriteIntPtr(c, 56, Utf8(Path.Combine(voice, "small-decoder.int8.onnx")));
    Marshal.WriteIntPtr(c, 64, Utf8(lang));
    Marshal.WriteIntPtr(c, 72, Utf8("transcribe"));
    Marshal.WriteInt32(c, 80, 300);
    Marshal.WriteIntPtr(c, 104, Utf8(Path.Combine(voice, "small-tokens.txt")));
    Marshal.WriteInt32(c, 112, threads);
    Marshal.WriteIntPtr(c, 120, Utf8("cpu"));
    Marshal.WriteIntPtr(c, 528, Utf8("greedy_search"));
    IntPtr old = ears;
    IntPtr made = Fn<CreateFn>(lib, "SherpaOnnxCreateOfflineRecognizer")(c);
    if (made == IntPtr.Zero) throw new Exception("Listening could not start.");
    ears = made; earsLang = lang;
    if (old != IntPtr.Zero) Fn<FreeFn>(lib, "SherpaOnnxDestroyOfflineRecognizer")(old);
  }
  // Takes the WAV file the page makes (16-bit, 16 kHz, one channel) and returns the result as JSON.
  public static string Hear(byte[] wav) {
    int n = (wav.Length - 44) / 2;
    float[] f = new float[n];
    for (int i = 0; i < n; i++) f[i] = BitConverter.ToInt16(wav, 44 + i * 2) / 32768f;
    IntPtr s = Fn<PtrFn>(engine, "SherpaOnnxCreateOfflineStream")(ears);
    try {
      Fn<AcceptFn>(engine, "SherpaOnnxAcceptWaveformOffline")(s, 16000, f, n);
      Fn<PairFn>(engine, "SherpaOnnxDecodeOfflineStream")(ears, s);
      IntPtr j = Fn<PtrFn>(engine, "SherpaOnnxGetOfflineStreamResultAsJson")(s);
      if (j == IntPtr.Zero) throw new Exception("No result.");
      int len = 0; while (Marshal.ReadByte(j, len) != 0) len++;
      byte[] b = new byte[len]; Marshal.Copy(j, b, 0, len);
      Fn<FreeFn>(engine, "SherpaOnnxDestroyOfflineStreamResultJson")(j);
      return Encoding.UTF8.GetString(b);
    } finally { Fn<FreeFn>(engine, "SherpaOnnxDestroyOfflineStream")(s); }
  }

  public static void Start(string dir, int threads) {
    if (tts != IntPtr.Zero) return;
    IntPtr lib = Engine(dir);
    generate = Fn<GenerateFn>(lib, "SherpaOnnxOfflineTtsGenerate");
    free = Fn<FreeFn>(lib, "SherpaOnnxDestroyOfflineTtsGeneratedAudio");
    // Offsets are those of SherpaOnnxOfflineTtsConfig in sherpa-onnx v1.13.0, 64-bit.
    const int size = 448;
    IntPtr c = Marshal.AllocHGlobal(size);
    Marshal.Copy(new byte[size], 0, c, size);
    Marshal.WriteIntPtr(c, 128, Utf8(Path.Combine(dir, "model.onnx")));
    Marshal.WriteIntPtr(c, 136, Utf8(Path.Combine(dir, "voices.bin")));
    Marshal.WriteIntPtr(c, 144, Utf8(Path.Combine(dir, "tokens.txt")));
    Marshal.WriteIntPtr(c, 152, Utf8(Path.Combine(dir, "espeak-ng-data")));
    PutFloat(c, 160, 1f);
    Marshal.WriteIntPtr(c, 176, Utf8(Path.Combine(dir, "lexicon-us-en.txt") + "," + Path.Combine(dir, "lexicon-zh.txt")));
    Marshal.WriteInt32(c, 56, threads);
    Marshal.WriteIntPtr(c, 64, Utf8("cpu"));
    Marshal.WriteInt32(c, 424, 1);
    PutFloat(c, 440, 0.2f);
    tts = Fn<CreateFn>(lib, "SherpaOnnxCreateOfflineTts")(c);
    if (tts == IntPtr.Zero) throw new Exception("The voice could not start.");
  }

  // Returns a complete WAV file.
  public static byte[] Say(string text, int sid, float speed) {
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
}
