import AppIntents
import SwiftUI

@main struct SagiApp: App {
  @StateObject private var me = Me()
  @Environment(\.scenePhase) private var phase
  var body: some Scene { WindowGroup { Root().environmentObject(me).environmentObject(me.store).environmentObject(me.voice).environmentObject(me.download).environmentObject(me.link).environmentObject(me.voice.mouth).tint(.gold)
    .onChange(of: phase) { _, p in if p == .active { me.wake() } else if p == .background { me.rest() } } } }
}
struct TalkToSagi: AppIntent { static var title: LocalizedStringResource = "Talk to Sagi"; static var openAppWhenRun = true; @MainActor func perform() async throws -> some IntentResult { Me.talkSoon = true; NotificationCenter.default.post(name: .talk, object: nil); return .result() } }
struct Shortcuts: AppShortcutsProvider { static var appShortcuts: [AppShortcut] { AppShortcut(intent: TalkToSagi(), phrases: ["Talk to \(.applicationName)", "Hey \(.applicationName)", "Open \(.applicationName)"], shortTitle: "Talk to Sagi", systemImageName: "waveform") } }
extension Notification.Name { static let talk = Notification.Name("talk") }

/// The conversation: what is on the screen, who is answering, and hands-free talking.
@MainActor final class Me: ObservableObject {
  static var talkSoon = false
  let store = Store(), voice = Voice(), download = Download(), link: Link, agent: Agent
  @Published var chat = Chat(id: newId(), title: "", t: 0, m: [])
  @Published var busy = false; @Published var note = ""; @Published var talking = false; @Published var talkState = ""; @Published var text = ""
  private var work: Task<Void, Never>?, loading: Task<Void, Error>?
  init() { link = Link(store); agent = Agent(store); NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { _ in Task { @MainActor in if !self.busy { self.agent.brain.unload(); self.loading = nil } } } }
  /// "Hey Sagi" while the app is open. Everything that uses the microphone or speaks stops the waiting first.
  private var ear: Task<Void, Never>?
  func listenForName() { ear?.cancel(); ear = nil; guard store.settings.hey == true, download.ready, UIApplication.shared.applicationState == .active, !talking, !busy, !voice.speaking else { return }
    ear = Task { if let rest = await voice.waitForName(store.settings.language), !Task.isCancelled { ear = nil; talk(first: rest) } } }
  func deaf() { if ear != nil { ear?.cancel(); ear = nil; voice.stop() } }
  func wake() { agent.brain.paused = false; listenForName(); if download.ready { _ = load() }; if voice.mouth.ready { voice.own.warm() }; store.ring(); Task { await link.sync(); if let c = store.chats.first(where: { $0.id == chat.id }), !busy { chat = c } }; if Me.talkSoon { Me.talkSoon = false; talk() } }
  /// Sagi keeps its AI ready while the phone has room for it, so coming back is quick. The memory warning above frees it.
  func rest() { deaf(); endTalk(); agent.brain.paused = true }
  @discardableResult func load() -> Task<Void, Error> { if let l = loading { return l }; let b = agent.brain; let s = agent.system(); let t = Task { try await b.load(Download.file.path); await b.warm(s) }; loading = t; return t }
  func fresh() { stop(); chat = Chat(id: newId(), title: "", t: 0, m: []) }
  func open(_ c: Chat) { stop(); chat = c }
  func delete(_ id: String) { if chat.id == id { fresh() }; store.remove(id); if link.paired { Task { await link.sync() } } }
  /// Interrupt while Sagi is thinking: the answer stops, the conversation goes on.
  func stopThinking() { agent.brain.stop() }
  func stop() { agent.brain.stop(); work?.cancel(); voice.hush() }

  func send(_ heard: String, spoken: Bool = false) async {
    let said = spoken ? Tongue.heard(heard) : heard, t = said.trimmingCharacters(in: .whitespacesAndNewlines); if t.isEmpty || busy { return }; deaf(); defer { if !talking { listenForName() } }; busy = true; voice.hush(); if chat.title.isEmpty { chat.title = String(t.replacingOccurrences(of: "\n", with: " ").prefix(60)) }
    let old = chat.m.last { $0.r == "assistant" }?.c ?? ""; chat.m.append(Message(r: "user", c: t)); chat.t = Date().timeIntervalSince1970 * 1000; store.put(chat); let mine = chat.id; var out = ("", "")
    chat.m.append(Message(r: "assistant", c: "")); let show: (String, String) -> Void = { c, d in if self.chat.id == mine, self.busy, !self.chat.m.isEmpty { self.chat.m[self.chat.m.count - 1].c = c; self.chat.m[self.chat.m.count - 1].did = d } }
    var whole = chat; whole.m.removeLast()
    do {
      if spoken, old.count > 30, Tongue.again(t) { out = (old, "") } else if t.range(of: #"^what did i (?:just )?(?:ask|say)(?: you)?(?: just now)?[?. ]*$"#, options: [.regularExpression, .caseInsensitive]) != nil, let q = whole.m.dropLast().last(where: { $0.r == "user" })?.c { out = ("You said: \"" + q + "\"", "") }
      else if let l = agent.local(t) { out = l }
      else if link.paired, store.settings.usePc || download.ready && link.online && Tongue.indian(Tongue.asked(t) ?? Tongue.of(t)) { do { out = try await onPc(t, show); if !store.settings.usePc, out.0.isEmpty || out.0.hasPrefix("Sagi lost its connection") || out.0.hasPrefix("Something went wrong") || out.0.hasPrefix("Sagi did not") { throw Link.Trouble.away } } catch Link.Trouble.away where download.ready { link.online = false; if store.settings.usePc { note = "Your computer is not reachable, so your phone answers." }; out = try await onPhone(whole, spoken, show) } }
      else if download.ready { if Tongue.indian(Tongue.asked(t) ?? Tongue.of(t)) { note = "The small AI in the phone is weak in this language. With Sagi open on your computer it is much better." }; out = try await onPhone(whole, spoken, show) } else { out = ("Please download the AI first, in the settings.", "") }
    } catch is CancellationError { out = (chat.id == mine ? chat.m.last?.c ?? "" : "", "Stopped") } catch { out = (error.localizedDescription, "") }
    whole.m.append(Message(r: "assistant", c: out.0, did: out.1)); if store.settings.dropped?[mine] != nil { busy = false; return }; whole.t = Date().timeIntervalSince1970 * 1000; store.put(whole); if chat.id == mine { chat = whole }; busy = false
    if spoken || store.settings.speak, out.1 != "Stopped" { if spoken { voice.pace = store.settings.pace ?? 1; voice.say(out.0, store.settings.voice) } else { sayIt(out.0) } }; if link.paired { Task { await link.sync() } }
  }
  private func onPhone(_ c: Chat, _ spoken: Bool, _ show: @escaping (String, String) -> Void) async throws -> (String, String) { if !agent.brain.ready { show("", "Waking up...") }; do { try await load().value } catch { loading = nil; throw error }; try Task.checkCancellation(); 
    do { return try await agent.answer(c, spoken: spoken, show: show) } catch Brain.Trouble.engine { agent.brain.unload(); loading = nil; show("", "One moment..."); try await load().value; return try await agent.answer(c, spoken: spoken, show: show) } }
  private func onPc(_ t: String, _ show: @escaping (String, String) -> Void) async throws -> (String, String) { await link.sync(); let a = try await link.ask(["text": String(t.prefix(8000)), "chat": chat.id, "make": true, "title": chat.title], first: 90) { show($0.text, $0.did) }; return (a.text, a.did) }
  func start(_ t: String) { work = Task { await send(t) } }

  // ---- hands-free: listen, answer, listen again
  func talk(first said: String = "") { if talking { return }; deaf(); stop(); talking = true; voice.calling = true; work = Task { var quiet = 0, first = said
    while talking, !Task.isCancelled { talkState = "Listening"
      do { let s = first.count > 3 ? first : try await voice.listen(store.settings.language, also: store.settings.also); first = ""; if !talking { break }; if s.isEmpty { quiet += 1; if quiet > 1 { break }; continue }; quiet = 0
        if s.lowercased().range(of: #"^(ok(ay)?[, ]+|thank(s| you)[, ]+)*(good ?)?(bye|by|buy|stop|goodbye)( bye)?[, ]*(s[ao]\w{0,3}g\w{0,3})?[.! ]*$"#, options: .regularExpression) != nil { talkState = "Goodbye"; await speak("Bye" + (store.settings.name.isEmpty ? "" : " " + store.settings.name) + ". Talk to you soon."); break }
        talkState = "Thinking"; let asker = Task { await askAloud() }; await send(s, spoken: true); asker.cancel(); if !talking { break }; talkState = "Speaking"; while voice.speaking, talking { try await Task.sleep(for: .milliseconds(120)) }
      } catch is CancellationError { break } catch { note = error.localizedDescription; break } }
    talking = false; voice.calling = false; voice.stop(); listenForName() } }
  /// The computer wants a Yes while the owner is talking: Sagi asks aloud and listens for the answer.
  private func askAloud() async {
    while !Task.isCancelled, talking {
      guard let q = link.question else { try? await Task.sleep(for: .milliseconds(200)); continue }
      talkState = "Yes or no?"; await speak(q.q + " " + q.rows.map { $0.joined(separator: ": ").prefix(400) }.joined(separator: ". ") + ". Yes or no?"); var tries = 0
      while !Task.isCancelled, talking, link.question == q, tries < 5 { tries += 1; guard let s = try? await voice.listen(store.settings.language, also: store.settings.also) else { break }; if let d = Self.decide(s) { if link.question == q { link.reply(d) } } else if !s.isEmpty { await speak("Please say yes or no.") } }
      while !Task.isCancelled, link.question == q { try? await Task.sleep(for: .milliseconds(200)) }; if talking { talkState = "Thinking" }
    }
  }
  static func decide(_ s: String) -> Bool? {
    let t = s.lowercased().replacingOccurrences(of: "\u{2019}", with: "'").replacingOccurrences(of: #"[.,!?;:\u0964-]+"#, with: " ", options: .regularExpression).replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces); if t.isEmpty || t.split(separator: " ").count > 12 { return nil }
    if t.range(of: #"^(?:uh |um |oh )*(?:no|nope|nah|don\'?t|do not|cancel|stop|never mind|not now|leave it|vaddu|nahi|nahin|\u0c35\u0c26\u0c4d\u0c26\u0c41|\u0928\u0939\u0940\u0902)\b"#, options: .regularExpression) != nil { return false }; if t.range(of: #"^(?:please|thank you|thanks|sagi|and|just|now|uh|um| )+$"#, options: .regularExpression) != nil { return nil }
    return t.range(of: #"^(?:(?:yes|yeah|yep|yup|ya|ok|okay|sure|fine|right|correct|confirm|perfect|alright|go ahead|do it|(?:save|send|add|open|delete|move|read|play|search|look)(?: (?:it|that|this|now))*|please|thank you|thanks|sagi|and|just|now|uh|um|avunu|sare|haan?|\u0c05\u0c35\u0c41\u0c28\u0c41|\u0c38\u0c30\u0c47|\u0939\u093e\u0901|\u0939\u093e\u0902)(?=$|\s) ?)+$"#, options: .regularExpression) != nil ? true : nil
  }
  private func speak(_ s: String) async { voice.pace = store.settings.pace ?? 1; voice.say(s, store.settings.voice); while voice.speaking, talking { try? await Task.sleep(for: .milliseconds(120)) } }
  /// Speaks an answer. Sagi must not hear itself, so it waits for its name again only afterwards.
  func sayIt(_ s: String) { deaf(); voice.pace = store.settings.pace ?? 1; voice.say(s, store.settings.voice) { Task { @MainActor in self.listenForName() } } }
  func endTalk() { if talking { talking = false; voice.stop(); stop() } }
  func dictate() { if voice.listening, !voice.waiting { voice.stop(); return }; deaf(); work = Task { defer { listenForName() }; do { let s = try await voice.listen(store.settings.language, also: store.settings.also, quiet: 2); if !s.isEmpty { text = (text.isEmpty ? "" : text + " ") + Tongue.heard(s) } } catch is CancellationError {} catch { note = error.localizedDescription } } }
}
