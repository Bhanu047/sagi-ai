import AppIntents
import SwiftUI
import UserNotifications

@main struct SagiApp: App {
  @StateObject private var me = Me()
  @Environment(\.scenePhase) private var phase
  var body: some Scene { WindowGroup { Root().environmentObject(me).environmentObject(me.store).environmentObject(me.voice).environmentObject(me.download).environmentObject(me.link).environmentObject(me.voice.mouth).tint(.gold)
    .onChange(of: phase) { _, p in if p == .active { me.wake() } else if p == .background { me.rest() } } } }
}
struct TalkToSagi: AppIntent { static var title: LocalizedStringResource = "Talk to Sagi"; static var openAppWhenRun = true; @MainActor func perform() async throws -> some IntentResult { Me.talkSoon = true; NotificationCenter.default.post(name: .talk, object: nil); return .result() } }
struct Shortcuts: AppShortcutsProvider { static var appShortcuts: [AppShortcut] { AppShortcut(intent: TalkToSagi(), phrases: ["Talk to \(.applicationName)", "Hey \(.applicationName)", "Open \(.applicationName)"], shortTitle: "Talk to Sagi", systemImageName: "waveform") } }
extension Notification.Name { static let talk = Notification.Name("talk") }

/// Messages from iOS: they are shown while Sagi is open too, and a tap on the morning call starts it.
final class Bell: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
  var morning: (@MainActor () -> Void)?
  func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async { if r.notification.request.identifier.hasPrefix("morning") { await MainActor.run { morning?() } } }
}

/// The conversation: what is on the screen, who is answering, and hands-free talking.
@MainActor final class Me: ObservableObject {
  static var talkSoon = false
  let store = Store(), voice = Voice(), download = Download(), link: Link, agent: Agent
  @Published var chat = Chat(id: newId(), title: "", t: 0, m: [])
  @Published var busy = false; @Published var note = ""; @Published var talking = false; @Published var talkState = ""; @Published var text = ""
  private var work: Task<Void, Never>?, loading: Task<Void, Error>?
  /// The two languages of the live translator, while it is on.
  @Published var pair: (String, String)?; private let bell = Bell()
  init() { link = Link(store); agent = Agent(store); UNUserNotificationCenter.current().delegate = bell; bell.morning = { [weak self] in self?.morning() }; NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { _ in Task { @MainActor in if !self.busy { self.agent.brain.unload(); self.loading = nil } } } }
  /// "Hey Sagi" while the app is open. Everything that uses the microphone or speaks stops the waiting first.
  private var ear: Task<Void, Never>?
  func listenForName() { ear?.cancel(); ear = nil; guard store.settings.hey == true, download.ready, UIApplication.shared.applicationState == .active, !talking, !busy, !voice.speaking else { return }
    ear = Task { if let rest = await voice.waitForName(store.settings.language), !Task.isCancelled { ear = nil; talk(first: rest) } } }
  func deaf() { if ear != nil { ear?.cancel(); ear = nil; voice.stop() } }
  func wake() { agent.brain.paused = false; listenForName(); if download.ready { _ = load() }; if voice.mouth.ready { voice.own.warm() }; Local.shared.wake(store); store.ring(); Task { await link.sync(); if let c = store.chats.first(where: { $0.id == chat.id }), !busy { chat = c } }; if Me.talkSoon { Me.talkSoon = false; talk() } }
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
      else if let p = Local.shared.pair(t, String(store.settings.language.prefix(2))) { if p.0 == "ask" { out = ("Which languages? For example: \"Translate between English and Spanish.\"", "") } else if !(await reach()) { out = (Self.needsPc, "") } else { pair = p; out = ("Okay. I translate between " + Tongue.name(p.0) + " and " + Tongue.name(p.1) + ". Speak one after the other. Say \"Stop translating\" when you are done.", "") } }
      else if Local.shared.asksPc(t) { do { if !link.paired { throw Link.Trouble.away }; out = try await onPc(t, show) } catch Link.Trouble.away { out = ("Your calendar is in Sagi on your computer, and I cannot reach it now. I do not guess, because a wrong time could make you miss something.", "") } }
      else if let l = agent.local(t) { out = l }
      else if link.paired, store.settings.usePc || Tongue.indian(Tongue.asked(t) ?? Tongue.of(t)) { do { if !link.online, !(await reach()) { throw Link.Trouble.away }; out = try await onPc(t, show); if !store.settings.usePc, out.0.isEmpty || out.0.hasPrefix("Sagi lost its connection") || out.0.hasPrefix("Something went wrong") || out.0.hasPrefix("Sagi did not") { throw Link.Trouble.away } } catch Link.Trouble.away where download.ready || Tongue.cannot(Tongue.asked(t) ?? Tongue.of(t)) != nil { link.online = false; if let no = Tongue.cannot(Tongue.asked(t) ?? Tongue.of(t)) { out = (no, "") } else { if store.settings.usePc { note = "Your computer is not reachable, so your phone answers." }; out = try await onPhone(whole, spoken, show) } } }
      else if let no = Tongue.cannot(Tongue.asked(t) ?? Tongue.of(t)) { out = (no, "") }
      else if download.ready { if Tongue.indian(Tongue.asked(t) ?? Tongue.of(t)) { note = "The small AI in the phone is weak in this language. With Sagi open on your computer it is much better." }; out = try await onPhone(whole, spoken, show) } else { out = ("Please download the AI first, in the settings.", "") }
    } catch is CancellationError { out = (chat.id == mine ? chat.m.last?.c ?? "" : "", "Stopped") } catch { out = (error.localizedDescription, "") }
    whole.m.append(Message(r: "assistant", c: out.0, did: out.1)); if store.settings.dropped?[mine] != nil { busy = false; return }; whole.t = Date().timeIntervalSince1970 * 1000; store.put(whole); if chat.id == mine { chat = whole }; busy = false
    if pair != nil, !talking { talk(tell: out.0); return }
    if spoken || store.settings.speak, out.1 != "Stopped" { if spoken { voice.pace = store.settings.pace ?? 1; voice.say(out.0, store.settings.voice) } else { sayIt(out.0) } }; if link.paired { Task { await link.sync() } }
  }
  private func onPhone(_ c: Chat, _ spoken: Bool, _ show: @escaping (String, String) -> Void) async throws -> (String, String) { if !agent.brain.ready { show("", "Waking up...") }; do { try await load().value } catch { loading = nil; throw error }; try Task.checkCancellation(); 
    do { return try await agent.answer(c, spoken: spoken, show: show) } catch Brain.Trouble.engine { agent.brain.unload(); loading = nil; show("", "One moment..."); try await load().value; return try await agent.answer(c, spoken: spoken, show: show) } }
  private func onPc(_ t: String, _ show: @escaping (String, String) -> Void) async throws -> (String, String) { await link.sync(); let a = try await link.ask(["text": String(t.prefix(8000)), "chat": chat.id, "make": true, "title": chat.title], first: 90) { show($0.text, $0.did) }; return (a.text, a.did) }
  func start(_ t: String) { work = Task { await send(t) } }

  // ---- hands-free: listen, answer, listen again
  func talk(first said: String = "", tell: String = "") { if talking { return }; deaf(); stop(); talking = true; voice.calling = true; work = Task { var quiet = 0, first = said
    if !tell.isEmpty { talkState = "Speaking"; await speak(tell) }
    while talking, !Task.isCancelled { talkState = pair == nil ? "Listening" : Tongue.name(pair!.0) + " or " + Tongue.name(pair!.1)
      if let p = pair { if await !interpret(p, &quiet) { break }; continue }
      do { let s = first.count > 3 ? first : try await voice.listen(store.settings.language, also: store.settings.also); first = ""; if !talking { break }; if s.isEmpty { quiet += 1; if quiet > 1 { break }; continue }; quiet = 0
        if s.lowercased().range(of: #"^(ok(ay)?[, ]+|thank(s| you)[, ]+)*(good ?)?(bye|by|buy|stop|goodbye)( bye)?[, ]*(s[ao]\w{0,3}g\w{0,3})?[.! ]*$"#, options: .regularExpression) != nil { talkState = "Goodbye"; await speak("Bye" + (store.settings.name.isEmpty ? "" : " " + store.settings.name) + ". Talk to you soon."); break }
        talkState = "Thinking"; let asker = Task { await askAloud() }; await send(s, spoken: true); asker.cancel(); if !talking { break }; talkState = "Speaking"; while voice.speaking, talking { try await Task.sleep(for: .milliseconds(120)) }
      } catch is CancellationError { break } catch { note = error.localizedDescription; break } }
    talking = false; pair = nil; voice.calling = false; voice.stop(); listenForName() } }
  /// One turn of the translator: listen in both languages, translate, speak the other one. False ends the conversation.
  private func interpret(_ p: (String, String), _ quiet: inout Int) async -> Bool {
    let mine = [store.settings.language, store.settings.also ?? ""]
    do {
      let s = try await voice.listen(Tongue.code(p.0, mine), also: Tongue.code(p.1, mine), patience: 12, fair: true); if !talking { return false }; if s.isEmpty { quiet += 1; return quiet < 8 }; quiet = 0
      if s.lowercased().range(of: #"^(?:ok(?:ay)?[, ]+)?(?:good ?)?bye(?:[ -]?bye)?[, ]*(?:s[ao]\w{0,3}g\w{0,3})?[.! ]*$"#, options: .regularExpression) != nil { talkState = "Goodbye"; await speak("Bye. Talk to you soon."); return false }
      if Local.shared.stops(s) { pair = nil; await speak("Okay. I stopped translating."); return true }
      let from = side(s, p, voice.inLanguage), to = from == p.0 ? p.1 : p.0; talkState = Tongue.name(from) + " to " + Tongue.name(to); if chat.title.isEmpty { chat.title = "Translator" }; chat.m.append(Message(r: "user", c: s)); busy = true; defer { busy = false }
      var out = ""; if let a = try? await link.ask(["text": "Translate this from " + Tongue.name(from) + " to " + Tongue.name(to) + ". Write only the translation, nothing else: " + s, "chat": "translator" + chat.id, "make": true, "title": "Translator"], first: 60) { out = Agent.bare(a.text) }
      if !talking { return false }; if out.isEmpty || out.hasPrefix("Sagi lost its connection") || out.hasPrefix("Something went wrong") { chat.m.removeLast(); link.online = false; await speak(Self.needsPc); return false }
      chat.m.append(Message(r: "assistant", c: out)); chat.t = Date().timeIntervalSince1970 * 1000; store.put(chat); talkState = "Speaking"; voice.pace = store.settings.pace ?? 1; voice.say(out, to == "en" ? store.settings.voice : "", to: to); while voice.speaking, talking { try? await Task.sleep(for: .milliseconds(120)) }; return talking
    } catch is CancellationError { return false } catch { note = error.localizedDescription; return false }
  }
  /// The small AI in the phone gets too many words wrong, and a wrong word can hurt when two people rely on it.
  private func reach() async -> Bool { guard link.paired else { return false }; await link.sync(); return link.online }
  static let needsPc = "The translator needs Sagi on your computer. The small AI in the phone makes too many mistakes for this. Turn the computer on, connect it in the settings, and try again."
  /// Which of the two was it? The letters say it, or the surer ear.
  func side(_ s: String, _ p: (String, String), _ ear: String) -> String { if let l = Tongue.of(s) { if l == p.0 { return p.0 }; if l == p.1 { return p.1 } }; return ear == p.1 ? p.1 : p.0 }
  /// The owner tapped the message of the morning call: weather, reminders and bills, spoken. No AI writes it.
  func morning() { if talking || busy { return }; fresh(); Task { let w = store.settings.town.isEmpty ? "" : (try? await Web.weather(store.settings.town)) ?? "", t = Local.shared.day(store, w); chat.title = "Morning call"; chat.m = [Message(r: "user", c: "Good morning Sagi"), Message(r: "assistant", c: t)]; chat.t = Date().timeIntervalSince1970 * 1000; store.put(chat); talk(tell: t) } }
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
