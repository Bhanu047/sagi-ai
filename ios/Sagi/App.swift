import AppIntents
import SwiftUI

@main struct SagiApp: App {
  @StateObject private var me = Me()
  @Environment(\.scenePhase) private var phase
  var body: some Scene { WindowGroup { Root().environmentObject(me).environmentObject(me.store).environmentObject(me.voice).environmentObject(me.download).environmentObject(me.link).preferredColorScheme(.dark).tint(.gold)
    .onChange(of: phase) { _, p in if p == .active { me.wake() } else if p == .background { me.rest() } } } }
}
struct TalkToSagi: AppIntent { static var title: LocalizedStringResource = "Talk to Sagi"; static var openAppWhenRun = true; @MainActor func perform() async throws -> some IntentResult { Me.talkSoon = true; NotificationCenter.default.post(name: .talk, object: nil); return .result() } }
struct Shortcuts: AppShortcutsProvider { static var appShortcuts: [AppShortcut] { AppShortcut(intent: TalkToSagi(), phrases: ["Talk to \(.applicationName)", "Hey \(.applicationName)", "Open \(.applicationName)"], shortTitle: "Talk to Sagi", systemImageName: "waveform") } }
extension Notification.Name { static let talk = Notification.Name("talk") }
extension Color { static let gold = Color(red: 0.86, green: 0.70, blue: 0.33), night = Color(red: 0.078, green: 0.09, blue: 0.227), ink = Color(red: 0.11, green: 0.122, blue: 0.267), card = Color.white.opacity(0.09), soft = Color(red: 0.76, green: 0.78, blue: 0.90) }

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
  func wake() { agent.brain.paused = false; listenForName(); if download.ready { _ = load() }; store.ring(); Task { await link.sync(); if let c = store.chats.first(where: { $0.id == chat.id }), !busy { chat = c } }; if Me.talkSoon { Me.talkSoon = false; talk() } }
  /// Sagi keeps its AI ready while the phone has room for it, so coming back is quick. The memory warning above frees it.
  func rest() { deaf(); endTalk(); agent.brain.paused = true }
  @discardableResult func load() -> Task<Void, Error> { if let l = loading { return l }; let b = agent.brain; let s = agent.system(); let t = Task { try await b.load(Download.file.path); await b.warm(s) }; loading = t; return t }
  func fresh() { stop(); chat = Chat(id: newId(), title: "", t: 0, m: []) }
  func open(_ c: Chat) { stop(); chat = c }
  func delete(_ id: String) { if chat.id == id { fresh() }; store.remove(id); if link.paired { Task { await link.sync() } } }
  func stop() { agent.brain.stop(); work?.cancel(); voice.hush() }

  func send(_ said: String, spoken: Bool = false) async {
    let t = said.trimmingCharacters(in: .whitespacesAndNewlines); if t.isEmpty || busy { return }; deaf(); defer { if !talking { listenForName() } }; busy = true; voice.hush(); if chat.title.isEmpty { chat.title = String(t.replacingOccurrences(of: "\n", with: " ").prefix(60)) }
    chat.m.append(Message(r: "user", c: t)); chat.t = Date().timeIntervalSince1970 * 1000; store.put(chat); let mine = chat.id; var out = ("", "")
    chat.m.append(Message(r: "assistant", c: "")); let show: (String, String) -> Void = { c, d in if self.chat.id == mine, self.busy, !self.chat.m.isEmpty { self.chat.m[self.chat.m.count - 1].c = c; self.chat.m[self.chat.m.count - 1].did = d } }
    var whole = chat; whole.m.removeLast()
    do {
      if let l = agent.local(t) { out = l }
      else if store.settings.usePc, link.paired { do { out = try await onPc(t, show) } catch Link.Trouble.away where download.ready { note = "Your computer is not reachable, so your phone answers."; out = try await onPhone(whole, spoken, show) } }
      else if download.ready { out = try await onPhone(whole, spoken, show) } else { out = ("Please download the AI first, in the settings.", "") }
    } catch is CancellationError { out = (chat.id == mine ? chat.m.last?.c ?? "" : "", "Stopped") } catch { out = (error.localizedDescription, "") }
    whole.m.append(Message(r: "assistant", c: out.0, did: out.1)); if store.settings.dropped?[mine] != nil { busy = false; return }; whole.t = Date().timeIntervalSince1970 * 1000; store.put(whole); if chat.id == mine { chat = whole }; busy = false
    if spoken || store.settings.speak, out.1 != "Stopped" { if spoken { voice.say(out.0, store.settings.voice) } else { sayIt(out.0) } }; if link.paired { Task { await link.sync() } }
  }
  private func onPhone(_ c: Chat, _ spoken: Bool, _ show: @escaping (String, String) -> Void) async throws -> (String, String) { if !agent.brain.ready { show("", "Waking up...") }; do { try await load().value } catch { loading = nil; throw error }; try Task.checkCancellation(); 
    do { return try await agent.answer(c, spoken: spoken, show: show) } catch Brain.Trouble.engine { agent.brain.unload(); loading = nil; show("", "One moment..."); try await load().value; return try await agent.answer(c, spoken: spoken, show: show) } }
  private func onPc(_ t: String, _ show: @escaping (String, String) -> Void) async throws -> (String, String) { await link.sync(); let a = try await link.ask(["text": String(t.prefix(8000)), "chat": chat.id, "make": true, "title": chat.title], first: 90) { show($0.text, $0.did) }; return (a.text, a.did) }
  func start(_ t: String) { work = Task { await send(t) } }

  // ---- hands-free: listen, answer, listen again
  func talk(first said: String = "") { if talking { return }; deaf(); stop(); talking = true; work = Task { var quiet = 0, first = said
    while talking, !Task.isCancelled { talkState = "Listening"
      do { let s = first.count > 3 ? first : try await voice.listen(store.settings.language); first = ""; if !talking { break }; if s.isEmpty { quiet += 1; if quiet > 1 { break }; continue }; quiet = 0
        if s.lowercased().range(of: #"^(ok(ay)?[, ]+|thank(s| you)[, ]+)*(good ?)?(bye|by|buy|stop|goodbye)( bye)?[, ]*(s[ao]\w{0,3}g\w{0,3})?[.! ]*$"#, options: .regularExpression) != nil { talkState = "Goodbye"; await speak("Bye" + (store.settings.name.isEmpty ? "" : " " + store.settings.name) + ". Talk to you soon."); break }
        talkState = "Thinking"; await send(s, spoken: true); if !talking { break }; talkState = "Speaking"; while voice.speaking, talking { try await Task.sleep(for: .milliseconds(120)) }
      } catch is CancellationError { break } catch { note = error.localizedDescription; break } }
    talking = false; voice.stop(); listenForName() } }
  private func speak(_ s: String) async { voice.say(s, store.settings.voice); while voice.speaking, talking { try? await Task.sleep(for: .milliseconds(120)) } }
  /// Speaks an answer. Sagi must not hear itself, so it waits for its name again only afterwards.
  func sayIt(_ s: String) { deaf(); voice.say(s, store.settings.voice) { Task { @MainActor in self.listenForName() } } }
  func endTalk() { if talking { talking = false; voice.stop(); stop() } }
  func dictate() { if voice.listening, !voice.waiting { voice.stop(); return }; deaf(); work = Task { defer { listenForName() }; do { let s = try await voice.listen(store.settings.language, quiet: 2); if !s.isEmpty { text = (text.isEmpty ? "" : text + " ") + s } } catch is CancellationError {} catch { note = error.localizedDescription } } }
}
