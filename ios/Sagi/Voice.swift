import AVFoundation
import Speech

/// Listening and speaking, with what iOS already has.
@MainActor final class Voice: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
  @Published var words = ""; private(set) var inLanguage = ""; @Published var level: Float = 0; @Published var listening = false; @Published var waiting = false; private var turn = 0; @Published var speaking = false
  private let engine = AVAudioEngine(), apple = AVSpeechSynthesizer(); private var task: SFSpeechRecognitionTask?, request: SFSpeechAudioBufferRecognitionRequest?, after: (() -> Void)?, wait: Task<Void, Never>?
  override init() { super.init(); apple.delegate = self }
  enum Trouble: LocalizedError { case off, language; var errorDescription: String? { self == .off ? "Please allow the microphone and speech for Sagi in the iPhone settings." : "This language cannot be heard on this phone right now." } }

  static func allowed() async -> Bool { let s = await withCheckedContinuation { k in SFSpeechRecognizer.requestAuthorization { k.resume(returning: $0 == .authorized) } }; guard s else { return false }; return await AVAudioApplication.requestRecordPermission() }
  /// Waits for "Hey Sagi". Gives back what was said after it. Used only while Sagi is open on the screen.
  static func called(_ s: String) -> String? { guard let r = s.range(of: #"\b(?:hey|hay|hi|hello|ok|okay|a)[ ,]+(?:s[ao]+g+h?(?:i|ee|y|ie|e|a)|sagee|saggy|soggy|sakhi|psyche|sergey|saki|suggy)\b[ ,.!?]*"#, options: [.regularExpression, .caseInsensitive]) else { return nil }; return String(s[r.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines) }
  func waitForName(_ language: String) async -> String? { waiting = true; defer { waiting = false }
    while !Task.isCancelled { guard let s = try? await listen(language, quiet: 1.2, patience: 40) else { try? await Task.sleep(for: .seconds(3)); continue }; if Task.isCancelled { return nil }; if let r = Self.called(s) { return r } }; return nil }
  /// Listens until it is quiet for a moment, and gives back what was said.
  func listen(_ language: String, also: String? = nil, quiet: Double = 1.4, patience: Double = 9, fair: Bool = false) async throws -> String {
    guard await Self.allowed() else { throw Trouble.off }; stop(); guard let ear = SFSpeechRecognizer(locale: Locale(identifier: language)), ear.isAvailable else { throw Trouble.language }
    let a = AVAudioSession.sharedInstance(); try a.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .duckOthers]); try a.setActive(true, options: .notifyOthersOnDeactivation)
    let r = SFSpeechAudioBufferRecognitionRequest(); r.shouldReportPartialResults = true; r.addsPunctuation = true; if ear.supportsOnDeviceRecognition { r.requiresOnDeviceRecognition = true }; r.contextualStrings = Self.names; let heard = Heard(); let two = also.map { !$0.isEmpty && $0.prefix(2) != language.prefix(2) } ?? false; request = r; words = ""; inLanguage = String(language.prefix(2))
    let n = engine.inputNode, f = n.outputFormat(forBus: 0); guard f.sampleRate > 0 else { throw Trouble.off }; n.removeTap(onBus: 0)
    n.installTap(onBus: 0, bufferSize: 2048, format: f) { [weak self] b, _ in r.append(b); if two { heard.keep(b) }; guard let d = b.floatChannelData?[0] else { return }; var e: Float = 0; for i in 0..<Int(b.frameLength) { e += d[i] * d[i] }; let v = min(1, sqrt(e / Float(max(1, b.frameLength))) * 9); Task { @MainActor in self?.level = v } }
    engine.prepare(); try engine.start(); listening = true; turn += 1; let mine = turn; defer { if turn == mine { stop() } }; var last = Date(), said = "", over = false, sure = 0.0; let begin = Date()
    task = ear.recognitionTask(with: r) { res, err in Task { @MainActor in if let s = res?.bestTranscription.formattedString, s != said { said = s; self.words = s; last = Date() }; if let res, res.isFinal { sure = Self.sure(res) }; if err != nil || res?.isFinal == true { over = true } } }
    while listening, !over { try await Task.sleep(for: .milliseconds(100)); if said.isEmpty ? Date().timeIntervalSince(begin) > patience : Date().timeIntervalSince(last) > quiet { break } }
    // Which language was it? The same sound is read again in the other language, and the surer one wins.
    if two, let also, !said.isEmpty, turn == mine {
      if engine.isRunning { engine.stop() }; n.removeTap(onBus: 0); level = 0; if !over { r.endAudio(); let t = Date(); while !over, Date().timeIntervalSince(t) < 1.5 { try await Task.sleep(for: .milliseconds(50)) } }
      if fair || sure < 0.85, let o = await Self.read(heard.all, also), turn == mine, o.1 > sure + (said.split(separator: " ").count < 3 ? 0.15 : 0), !o.0.isEmpty { said = o.0; words = said; inLanguage = String(also.prefix(2)) }
    }
    return said.trimmingCharacters(in: .whitespacesAndNewlines)
  }
  static let names = ["Sagi", "Hey Sagi", "Bye Sagi", "Set a reminder", "Remind me", "YouTube", "Telugu", "Brave", "Bhanu Vejendla"]
  /// Keeps the sound of one sentence, in memory only.
  final class Heard: @unchecked Sendable { private var l: [AVAudioPCMBuffer] = []; private let k = NSLock()
    func keep(_ b: AVAudioPCMBuffer) { guard let c = AVAudioPCMBuffer(pcmFormat: b.format, frameCapacity: b.frameLength), let from = b.floatChannelData, let to = c.floatChannelData else { return }; c.frameLength = b.frameLength
      for i in 0..<Int(b.format.channelCount) { to[i].update(from: from[i], count: Int(b.frameLength)) }; k.lock(); l.append(c); k.unlock() }
    var all: [AVAudioPCMBuffer] { k.lock(); defer { k.unlock() }; return l } }
  /// How sure the phone is about the words, from 0 to 1.
  static func sure(_ r: SFSpeechRecognitionResult) -> Double { let l = r.bestTranscription.segments.map { Double($0.confidence) }; return l.isEmpty ? 0 : l.reduce(0, +) / Double(l.count) }
  static func read(_ sound: [AVAudioPCMBuffer], _ language: String) async -> (String, Double)? {
    guard !sound.isEmpty, let ear = SFSpeechRecognizer(locale: Locale(identifier: language)), ear.isAvailable else { return nil }
    let r = SFSpeechAudioBufferRecognitionRequest(); r.shouldReportPartialResults = false; r.addsPunctuation = true; r.contextualStrings = names; if ear.supportsOnDeviceRecognition { r.requiresOnDeviceRecognition = true }; for b in sound { r.append(b) }; r.endAudio()
    var out: (String, Double)?, over = false; let t = ear.recognitionTask(with: r) { res, err in Task { @MainActor in if let res, res.isFinal { out = (res.bestTranscription.formattedString, sure(res)); over = true }; if err != nil { over = true } } }
    let begin = Date(); while !over, Date().timeIntervalSince(begin) < 5, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(50)) }; if !over { t.cancel() }; return out }
  func stop() { listening = false; level = 0; if engine.isRunning { engine.stop() }; engine.inputNode.removeTap(onBus: 0); request?.endAudio(); task?.cancel(); task = nil; request = nil }

  static func voice(_ language: String, _ id: String = "") -> AVSpeechSynthesisVoice? { if !id.isEmpty, let v = AVSpeechSynthesisVoice(identifier: id), v.language.prefix(2) == language.prefix(2) { return v }; let l = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.prefix(2) == language.prefix(2) }; return l.max { score($0, language) < score($1, language) } ?? AVSpeechSynthesisVoice(language: language) }
  private static func score(_ v: AVSpeechSynthesisVoice, _ l: String) -> Int { v.quality.rawValue * 10 + (v.gender == .female ? 5 : 0) + (v.language == l ? 3 : 0) - (v.voiceTraits.contains(.isNoveltyVoice) ? 100 : 0) }
  /// Sagi's own voice, and whether this is a spoken conversation. Only then the microphone stays ready while she speaks.
  let mouth = MouthFiles(), own = Mouth(); var calling = false, pace = 1.0; private var said = 0
  func say(_ s: String, _ id: String = "", to: String? = nil, _ done: (() -> Void)? = nil) {
    hush(); let t = s.replacingOccurrences(of: #"https?://\S+|[*_#`>]"#, with: "", options: .regularExpression); let code = to ?? Tongue.of(t) ?? "en", l = code == "en" ? "en-US" : code
    let a = AVAudioSession.sharedInstance(); if calling { try? a.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .duckOthers]) } else { try? a.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers]) }; try? a.setActive(true)
    after = done; speaking = true; said += 1; let mine = said
    if l == "en-US", id.isEmpty, mouth.ready { own.pace = Float(0.9 * pace); own.say(t.replacingOccurrences(of: "Vejendla", with: "Vay-jundla")) { ok in Task { @MainActor in if self.said == mine, self.speaking { if ok { self.over() } else { self.byApple(t, l, id) } } } } } else { byApple(t, l, id) }
  }
  private func byApple(_ t: String, _ l: String, _ id: String) { let u = AVSpeechUtterance(string: l.hasPrefix("en") ? t.replacingOccurrences(of: "Sagi", with: "Sah-ghee").replacingOccurrences(of: "Vejendla", with: "Vay-jundla") : Tongue.owner(t, l)); u.voice = Self.voice(l, id); u.rate = AVSpeechUtteranceDefaultSpeechRate * Float(0.97 * pace); apple.speak(u) }
  private func over() { speaking = false; let f = after; after = nil; f?() }
  func hush() { if speaking { said += 1; own.hush() }; let f = after; after = nil; if apple.isSpeaking { apple.stopSpeaking(at: .immediate) }; speaking = false; f?() }
  nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { Task { @MainActor in self.over() } }
}
