import AVFoundation
import CryptoKit
import Foundation

/// The two files of Sagi's own voice (Kokoro). They have a fixed version and are checked before they are used.
@MainActor final class MouthFiles: NSObject, ObservableObject, URLSessionDownloadDelegate {
  private static let from = "https://huggingface.co/csukuangfj/kokoro-int8-multi-lang-v1_0/resolve/57adb37fc0e8d4bd430cfc1b8f8c2294945b9af2/"
  nonisolated static let files: [(name: String, size: Int64, sum: String)] = [("model.int8.onnx", 114_202_993, "75635ea3b85a32d00094dcdd61a258aba87c160f7c264c304a7b3ae9d734195e"), ("voices.bin", 28_200_960, "1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29")]
  nonisolated static func path(_ n: String) -> URL { let f = Store.folder.appending(path: "voice"); try? FileManager.default.createDirectory(at: f, withIntermediateDirectories: true); return f.appending(path: n) }
  nonisolated static var here: Bool { files.allSatisfy { FileManager.default.fileExists(atPath: path($0.name).path) } }
  @Published var ready = MouthFiles.here; @Published var busy = false; @Published var part = 0.0; @Published var state = ""
  private var session: URLSession!, done: Int64 = 0
  override init() { super.init(); let c = URLSessionConfiguration.default; c.waitsForConnectivity = true; c.timeoutIntervalForResource = 86400; session = URLSession(configuration: c, delegate: self, delegateQueue: nil) }
  func start() { if busy || ready { return }; busy = true; state = ""; next() }
  private func next() {
    done = 0; for f in Self.files { if FileManager.default.fileExists(atPath: Self.path(f.name).path) { done += f.size; continue }; let t = session.downloadTask(with: URL(string: Self.from + f.name)!); t.taskDescription = f.name; t.resume(); return }
    busy = false; ready = true
  }
  nonisolated func urlSession(_ s: URLSession, downloadTask t: URLSessionDownloadTask, didWriteData: Int64, totalBytesWritten n: Int64, totalBytesExpectedToWrite: Int64) { Task { @MainActor in self.part = Double(self.done + n) / 142_403_953 } }
  nonisolated func urlSession(_ s: URLSession, downloadTask t: URLSessionDownloadTask, didFinishDownloadingTo l: URL) {
    guard let f = Self.files.first(where: { $0.name == t.taskDescription }) else { Task { @MainActor in self.busy = false; self.state = "The voice download failed. Please try again." }; return }
    guard let d = try? Data(contentsOf: l, options: .mappedIfSafe) else { Task { @MainActor in self.busy = false; self.state = "Sagi could not read the voice file. Please try again." }; return }
    let good = SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() == f.sum
    var saved = false
    if good { let u = Self.path(f.name); try? FileManager.default.removeItem(at: u); do { try FileManager.default.moveItem(at: l, to: u); saved = true } catch { saved = false }; if saved { var v = URLResourceValues(); v.isExcludedFromBackup = true; try? u.setResourceValues(v) } }
    Task { @MainActor in if good, saved || FileManager.default.fileExists(atPath: Self.path(f.name).path) { self.next() } else { self.busy = false; self.state = good ? "Sagi could not save the voice file. Check free space and try again." : "The download was damaged. Please try again." } }
  }
  nonisolated func urlSession(_ s: URLSession, task t: URLSessionTask, didCompleteWithError e: Error?) { if e != nil { Task { @MainActor in self.busy = false; self.state = "The download stopped. Check your internet and try again." } } }
}

/// Speaks English with Sagi's own voice, sentence by sentence, so that the first words come quickly.
final class Mouth: @unchecked Sendable {
  private let queue = DispatchQueue(label: "sagi.mouth", qos: .userInitiated), lock = NSLock(); private var engine: OpaquePointer?, tried = false, turn = 0
  private let out = AVAudioEngine(), player = AVAudioPlayerNode(); private var format: AVAudioFormat?
  private var now: Int { lock.lock(); defer { lock.unlock() }; return turn }
  private func load() -> OpaquePointer? {
    if tried { return engine }; tried = true; guard MouthFiles.here, let b = Bundle.main.resourceURL?.appending(path: "speak") else { return nil }
    var c = SherpaOnnxOfflineTtsConfig(), keep: [UnsafeMutablePointer<CChar>] = []; defer { keep.forEach { free($0) } }
    func s(_ t: String) -> UnsafePointer<CChar> { let p = strdup(t)!; keep.append(p); return UnsafePointer(p) }
    c.model.kokoro.model = s(MouthFiles.path("model.int8.onnx").path); c.model.kokoro.voices = s(MouthFiles.path("voices.bin").path); c.model.kokoro.tokens = s(b.appending(path: "tokens.txt").path); c.model.kokoro.data_dir = s(b.appending(path: "espeak-ng-data").path); c.model.kokoro.lexicon = s(b.appending(path: "lexicon-us-en.txt").path); c.model.kokoro.length_scale = 1
    c.model.num_threads = 3; c.model.provider = s("cpu"); c.max_num_sentences = 1; engine = SherpaOnnxCreateOfflineTts(&c); return engine
  }
  static func sentences(_ t: String) -> [String] {
    var l: [String] = []; t.enumerateSubstrings(in: t.startIndex..., options: .bySentences) { s, _, _, _ in if let s = s?.trimmingCharacters(in: .whitespacesAndNewlines), s.rangeOfCharacter(from: .alphanumerics) != nil { l.append(s) } }
    return l.reduce(into: []) { a, s in if let e = a.last, e.count < 12 { a[a.count - 1] = e + " " + s } else { a.append(s) } } }
  /// The samples of one sentence. Used by the test too.
  func make(_ s: String) -> (samples: [Float], rate: Double)? { guard let e = load(), let a = SherpaOnnxOfflineTtsGenerate(e, s, 2, 0.9) else { return nil }; defer { SherpaOnnxDestroyOfflineTtsGeneratedAudio(a) }; return (Array(UnsafeBufferPointer(start: a.pointee.samples, count: Int(a.pointee.n))), Double(a.pointee.sample_rate)) }
  func warm() { queue.async { _ = self.load() } }
  /// `done` gets false when this voice cannot speak, so that another one can.
  func say(_ t: String, _ done: @escaping (Bool) -> Void) {
    lock.lock(); turn += 1; let mine = turn; lock.unlock()
    queue.async { let l = Self.sentences(t), all = DispatchGroup(); var played = false
      for s in l { if self.now != mine { return }; guard let a = self.make(s), !a.samples.isEmpty, self.now == mine else { if self.now != mine { return }; continue }
        guard let f = AVAudioFormat(standardFormatWithSampleRate: a.rate, channels: 1), let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: AVAudioFrameCount(a.samples.count)) else { continue }
        b.frameLength = b.frameCapacity; a.samples.withUnsafeBufferPointer { b.floatChannelData![0].update(from: $0.baseAddress!, count: a.samples.count) }
        if self.format == nil { self.format = f; self.out.attach(self.player); self.out.connect(self.player, to: self.out.mainMixerNode, format: f) }
        do { if !self.out.isRunning { try self.out.start() } } catch { done(false); return }; if !self.player.isPlaying { self.player.play() }
        played = true; all.enter(); self.player.scheduleBuffer(b, completionCallbackType: .dataPlayedBack) { _ in all.leave() } }
      if !played { done(false) } else { all.notify(queue: .main) { if self.now == mine { done(true) } } } }
  }
  func hush() { lock.lock(); turn += 1; lock.unlock(); if format != nil { player.stop(); out.stop() } }
}
