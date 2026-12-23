import AVFoundation
import SwiftUI

struct Root: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @EnvironmentObject var download: Download; @EnvironmentObject var voice: Voice; @EnvironmentObject var link: Link
  @State private var sheet: Page?; @FocusState private var typing: Bool
  enum Page: String, Identifiable { case chats, list, settings; var id: String { rawValue } }
  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 6) {
        Image("Lotus").resizable().frame(width: 38, height: 38).clipShape(RoundedRectangle(cornerRadius: 10)).accessibilityHidden(true)
        Text("Sagi").font(.system(size: 26, design: .serif)).padding(.leading, 4); Spacer()
        icon("square.and.pencil", "New chat") { me.fresh() }; icon("clock.arrow.circlepath", "Chats") { sheet = .chats }; icon("checklist", "To-do list") { sheet = .list }; icon("gearshape", "Settings") { sheet = .settings }
      }.padding(.horizontal, 14).padding(.vertical, 6)
      Divider().overlay(Color.white.opacity(0.12))
      ScrollViewReader { p in ScrollView { LazyVStack(alignment: .leading, spacing: 14) { if me.chat.m.isEmpty { welcome }; ForEach(me.chat.m) { Bubble(m: $0, live: me.busy && $0.id == me.chat.m.last?.id) }; Color.clear.frame(height: 1).id("end") }.padding(16) }.scrollDismissesKeyboard(.interactively).onChange(of: me.chat.m) { p.scrollTo("end", anchor: .bottom) } }
      if !me.note.isEmpty { Button { me.note = "" } label: { Text(me.note).font(.subheadline).foregroundStyle(Color.soft).padding(.horizontal, 16).padding(.vertical, 8).frame(maxWidth: .infinity) } }
      bar
    }.background(Color.night.ignoresSafeArea()).foregroundStyle(Color(white: 0.95))
    .sheet(item: $sheet) { s in Group { switch s { case .chats: Chats(); case .list: Todos(); case .settings: Prefs() } }.environmentObject(me).environmentObject(store).environmentObject(download).environmentObject(link).environmentObject(voice).preferredColorScheme(.dark).tint(.gold) }
    .fullScreenCover(isPresented: Binding(get: { me.talking }, set: { if !$0 { me.endTalk() } })) { Talk().environmentObject(me).environmentObject(voice) }
    .alert(link.question?.q ?? "", isPresented: Binding(get: { link.question != nil }, set: { _ in })) { Button(link.question?.yes ?? "Yes") { link.reply(true) }; Button("No", role: .cancel) { link.reply(false) } } message: { Text((link.question?.rows ?? []).map { $0.joined(separator: ": ") }.joined(separator: "\n")) }
    .onReceive(NotificationCenter.default.publisher(for: .talk)) { _ in if Me.talkSoon { Me.talkSoon = false; me.talk() } }
    .task { let e = ProcessInfo.processInfo.environment; if let s = e["SAGI_SHEET"] { sheet = Page(rawValue: s) }; await Check.run(me) }
  }
  func icon(_ n: String, _ l: String, _ f: @escaping () -> Void) -> some View { Button(action: f) { Image(systemName: n).font(.system(size: 19)).frame(width: 42, height: 44) }.accessibilityLabel(l).foregroundStyle(Color(white: 0.92)) }
  var welcome: some View {
    VStack(spacing: 14) {
      Image("Lotus").resizable().frame(width: 128, height: 128).clipShape(RoundedRectangle(cornerRadius: 30)).padding(.top, 26).accessibilityHidden(true)
      Text(hello).font(.system(size: 30, design: .serif)).multilineTextAlignment(.center)
      if download.ready { ForEach(["Good morning Sagi", "Remind me at 5 to call Mom", "What is the news today?", "Help me write a message"], id: \.self) { t in Button { t.hasSuffix("message") ? (me.text = "Help me write a message to ") : me.start(t); if t.hasSuffix("message") { typing = true } } label: { Text(t).frame(maxWidth: .infinity).padding(14).overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.22))) } } }
      else { GetAI() }
    }.frame(maxWidth: .infinity)
  }
  var hello: String { let h = Calendar.current.component(.hour, from: Date()), n = store.settings.name; return (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening") + (n.isEmpty ? "" : ", " + n) }
  var bar: some View {
    VStack(spacing: 8) {
      TextField("Message Sagi", text: $me.text, axis: .vertical).lineLimit(1...5).focused($typing).padding(.horizontal, 6).padding(.top, 4)
      HStack(spacing: 8) {
        if link.paired { Button { store.settings.usePc.toggle(); store.save(); me.note = store.settings.usePc ? "Your computer answers now, with its bigger AI." : "Your phone answers now. It works without internet." } label: { Label("PC", systemImage: "desktopcomputer").font(.subheadline.weight(.semibold)).padding(.horizontal, 12).frame(height: 40).background(store.settings.usePc ? Color.gold.opacity(0.25) : .clear, in: Capsule()).overlay(Capsule().stroke(store.settings.usePc ? Color.gold : Color.white.opacity(0.2))) }.accessibilityValue(store.settings.usePc ? "On" : "Off") }
        Spacer()
        Button { me.dictate() } label: { Image(systemName: (voice.listening && !voice.waiting) ? "stop.fill" : "mic").font(.system(size: 19)).frame(width: 44, height: 44).background((voice.listening && !voice.waiting) ? Color.gold : .clear, in: Circle()).foregroundStyle((voice.listening && !voice.waiting) ? Color.ink : Color(white: 0.92)) }.accessibilityLabel((voice.listening && !voice.waiting) ? "Stop listening" : "Speak a message")
        Button { typing = false; me.talk() } label: { Label("Talk", systemImage: "waveform").fontWeight(.semibold).padding(.horizontal, 15).frame(height: 44).overlay(Capsule().stroke(Color.white.opacity(0.25))) }
        Button { if me.busy { me.stop() } else { let t = me.text; me.text = ""; typing = false; me.start(t) } } label: { Image(systemName: me.busy ? "stop.fill" : "arrow.up").font(.system(size: 19, weight: .bold)).frame(width: 44, height: 44).background(Color.gold, in: Circle()).foregroundStyle(Color.ink) }.accessibilityLabel(me.busy ? "Stop" : "Send").disabled(!me.busy && me.text.trimmingCharacters(in: .whitespaces).isEmpty).opacity(!me.busy && me.text.isEmpty ? 0.5 : 1)
      }
      if voice.listening, !voice.waiting, !me.talking { Text(voice.words.isEmpty ? "Listening..." : voice.words).font(.subheadline).foregroundStyle(Color.gold).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading) }
    }.padding(12).background(Color.card, in: RoundedRectangle(cornerRadius: 24)).overlay(RoundedRectangle(cornerRadius: 24).stroke(typing ? Color.gold : Color.white.opacity(0.14))).padding(.horizontal, 10).padding(.bottom, 8)
  }
}

struct Bubble: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; let m: Message, live: Bool
  static func rich(_ s: String) -> AttributedString { let t = s.replacingOccurrences(of: #"(?m)^\s{0,3}#{1,6}\s+(.+)$"#, with: "**$1**", options: .regularExpression).replacingOccurrences(of: #"(?m)^(\s*)[-*]\s+"#, with: "$1\u{2022} ", options: .regularExpression); return (try? AttributedString(markdown: t, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(t) }
  var body: some View {
    if m.r == "user" { HStack { Spacer(minLength: 46); Text(m.c).padding(.horizontal, 16).padding(.vertical, 10).background(Color.gold, in: RoundedRectangle(cornerRadius: 20)).foregroundStyle(Color.ink).textSelection(.enabled) } }
    else { VStack(alignment: .leading, spacing: 7) {
      if !m.did.isEmpty { Text(m.did).font(.subheadline).foregroundStyle(Color.gold) }
      if m.c.isEmpty, live { HStack(spacing: 10) { ProgressView(); Text("Thinking...").foregroundStyle(Color.soft) } } else { Text(Self.rich(m.c)).textSelection(.enabled).tint(.gold) }
      if !live, !m.c.isEmpty { HStack(spacing: 22) { Button { UIPasteboard.general.string = m.c } label: { Label("Copy", systemImage: "doc.on.doc") }; Button { me.voice.speaking ? me.voice.hush() : me.sayIt(m.c) } label: { Label("Listen", systemImage: "speaker.wave.2") }; ShareLink(item: m.c) { Label("Share", systemImage: "square.and.arrow.up") } }.font(.subheadline).foregroundStyle(Color.soft).frame(minHeight: 34) }
    }.frame(maxWidth: .infinity, alignment: .leading) }
  }
}

struct GetAI: View {
  @EnvironmentObject var download: Download
  var body: some View { VStack(spacing: 14) {
    Text("Sagi's AI (Qwen) lives inside your phone. Download it once, on Wi-Fi: 1.3 GB. After that Sagi works without internet, and your chats stay here.").multilineTextAlignment(.center).foregroundStyle(Color.soft)
    if download.busy { ProgressView(value: min(1, download.part)).tint(.gold); Text(download.state + " \(Int(download.part * 100))%. Keep Sagi open.").font(.subheadline).foregroundStyle(Color.soft).monospacedDigit(); Button("Pause") { download.pause() }.frame(minHeight: 44) }
    else { if !download.state.isEmpty { Text(download.state).font(.subheadline).foregroundStyle(Color.gold).multilineTextAlignment(.center) }; Button { UIApplication.shared.isIdleTimerDisabled = true; download.start() } label: { Text(download.part > 0 ? "Go on" : "Download Sagi's AI").fontWeight(.semibold).frame(maxWidth: .infinity).padding(15).background(Color.gold, in: RoundedRectangle(cornerRadius: 16)).foregroundStyle(Color.ink) } }
  }.padding(.top, 6).onChange(of: download.ready) { _, r in if r { UIApplication.shared.isIdleTimerDisabled = false } } }
}

struct Talk: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var voice: Voice
  func ring(_ i: Int) -> some View {
    let n = CGFloat(i), size: CGFloat = 1.08 + n * 0.07, grow: CGFloat = 0.15 + n * 0.16, seen: Double = 0.35 - Double(i) * 0.1
    return Circle().stroke(Color.gold.opacity(seen), lineWidth: 2).frame(width: 210, height: 210).scaleEffect(size + CGFloat(voice.level) * grow)
  }
  var last: String { me.chat.m.last?.r == "assistant" ? me.chat.m.last!.c : "" }
  var body: some View { VStack(spacing: 18) { Spacer()
    ZStack { ForEach(0..<3, id: \.self) { i in ring(i) }; Image("Lotus").resizable().frame(width: 210, height: 210).frame(width: 200, height: 200).clipShape(Circle()) }.animation(.easeOut(duration: 0.15), value: voice.level).accessibilityHidden(true)
    Text(me.talkState).foregroundStyle(Color.gold).padding(.top, 26); Text(voice.listening ? voice.words : me.chat.m.last(where: { $0.r == "user" })?.c ?? "").foregroundStyle(Color.soft).multilineTextAlignment(.center).lineLimit(3)
    ScrollView { Text(Bubble.rich(voice.listening ? "" : last)).font(.system(size: 24, design: .serif)).multilineTextAlignment(.center).frame(maxWidth: .infinity) }.frame(maxHeight: 210); Spacer()
    HStack(spacing: 12) { Button { voice.listening ? voice.stop() : voice.hush() } label: { Text(voice.listening ? "Done talking" : "Interrupt").fontWeight(.semibold).frame(maxWidth: .infinity).padding(15).background(Color.gold, in: Capsule()).foregroundStyle(Color.ink) }; Button { me.endTalk() } label: { Text("End").fontWeight(.semibold).frame(maxWidth: .infinity).padding(15).overlay(Capsule().stroke(Color.white.opacity(0.4))) } }
    Text("Say \"Bye Sagi\" to finish").font(.subheadline).foregroundStyle(Color.soft)
  }.padding(22).background(RadialGradient(colors: [Color(red: 0.28, green: 0.31, blue: 0.66), .night], center: UnitPoint(x: 0.5, y: 0.34), startRadius: 10, endRadius: 430).ignoresSafeArea()).foregroundStyle(Color(white: 0.95)).preferredColorScheme(.dark) }
}

struct Chats: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @Environment(\.dismiss) var close; @State private var find = ""
  var list: [Chat] { find.isEmpty ? store.chats : store.chats.filter { c in c.title.localizedCaseInsensitiveContains(find) || c.m.contains { $0.c.localizedCaseInsensitiveContains(find) } } }
  var body: some View { NavigationStack { List { ForEach(list) { c in Button { me.open(c); close() } label: { VStack(alignment: .leading, spacing: 3) { Text(c.title).lineLimit(2); Text(Date(timeIntervalSince1970: c.t / 1000).formatted(date: .abbreviated, time: .shortened)).font(.subheadline).foregroundStyle(.secondary) } }.foregroundStyle(.primary) }.onDelete { i in i.map { list[$0].id }.forEach { me.delete($0) } } }.overlay { if store.chats.isEmpty { ContentUnavailableView("No chats yet", systemImage: "bubble.left") } }.searchable(text: $find, prompt: "Search chats").navigationTitle("Chats").toolbar { Button("Done") { close() } } } }
}

struct Todos: View {
  @EnvironmentObject var store: Store; @Environment(\.dismiss) var close; @State private var text = ""; @State private var timed = false; @State private var date = Date().addingTimeInterval(3600)
  func row(_ t: Todo) -> some View { HStack(alignment: .top, spacing: 12) { Image(systemName: t.done ? "checkmark.circle.fill" : "circle").foregroundStyle(Color.gold).font(.title3); VStack(alignment: .leading) { Text(t.text).strikethrough(t.done).foregroundStyle(t.done ? .secondary : .primary); if let d = t.date { Text(nice(d)).font(.subheadline).foregroundStyle(!t.done && d < Date() ? Color.red : .secondary) } } } }
  func add() { let t = text.trimmingCharacters(in: .whitespaces); if t.isEmpty { return }; store.add(t, timed ? date : nil); text = ""; timed = false }
  var body: some View { NavigationStack { List {
    Section { TextField("What do you need to do?", text: $text).onSubmit(add); Toggle("Remind me", isOn: $timed); if timed { DatePicker("When", selection: $date, in: Date()...) }; Button("Add", action: add).disabled(text.trimmingCharacters(in: .whitespaces).isEmpty) }
    Section { ForEach(store.open + store.todos.filter(\.done).suffix(10).reversed()) { t in Button { store.toggle(t) } label: { row(t) }.accessibilityLabel((t.done ? "Done: " : "Not done: ") + t.text).swipeActions { Button("Delete", role: .destructive) { store.delete(t) } } } } footer: { Text("You can also say \"Remind me at 5 to call Mom\".") }
  }.navigationTitle("To-do and reminders").toolbar { Button("Done") { close() } } } }
}

struct Prefs: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @EnvironmentObject var download: Download; @EnvironmentObject var link: Link; @Environment(\.dismiss) var close; @State private var scan = false; @State private var note = ""; @State private var typed = ""
  var body: some View { NavigationStack { Form { you; notes; speech; computer; ai
  }.navigationTitle("Settings").toolbar { Button("Done") { store.save(); close() } }.sheet(isPresented: $scan) { Scanner { s in scan = false; got(s) }.ignoresSafeArea() } }.onDisappear { store.save() } }
  var you: some View {
    Section { TextField("What should Sagi call you?", text: $store.settings.name); TextField("Your town, for the weather", text: $store.settings.town) } header: { Text("You") }
  }
  var notes: some View {
    Section { ForEach(store.settings.notes, id: \.self) { Text($0) }.onDelete { store.settings.notes.remove(atOffsets: $0) }; HStack { TextField("Example: I like short answers", text: $note); Button("Add") { let n = note.trimmingCharacters(in: .whitespaces); if !n.isEmpty, !store.settings.notes.contains(n) { store.settings.notes.append(n) }; note = "" }.disabled(note.isEmpty) } } header: { Text("What Sagi remembers") } footer: { Text("Swipe to delete. Do not save passwords here.") }
  }
  var speech: some View {
    Section { Picker("Language you speak", selection: $store.settings.language) { Text("English (US)").tag("en-US"); Text("English (India)").tag("en-IN"); Text("Telugu").tag("te-IN"); Text("Hindi").tag("hi-IN"); Text("Tamil").tag("ta-IN"); Text("Spanish").tag("es-US") }
      Picker("Voice", selection: $store.settings.voice) { Text("Best on this phone").tag(""); ForEach(AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("en") && !$0.voiceTraits.contains(.isNoveltyVoice) }.sorted { $0.quality.rawValue > $1.quality.rawValue }, id: \.identifier) { Text($0.name + ($0.quality == .default ? "" : " (better)")).tag($0.identifier) } }
      Toggle("Read every answer aloud", isOn: $store.settings.speak)
      Toggle("Listen for \"Hey Sagi\" while Sagi is open", isOn: Binding(get: { store.settings.hey == true }, set: { store.settings.hey = $0; $0 ? me.listenForName() : me.deaf() })) } header: { Text("Voice") } footer: { Text("For a natural voice, download a Premium voice: iPhone Settings, Accessibility, Read & Speak, Voices, English. To say \"Hey Sagi\" when Sagi is closed: iPhone Settings, Accessibility, Vocal Shortcuts, choose Talk to Sagi. You can also say \"Hey Siri, talk to Sagi\".") }
  }
  var computer: some View {
    Section { if link.paired { LabeledContent("Computer", value: link.online ? "Connected" : "Not reachable now"); if !link.state.isEmpty { Text(link.state).font(.subheadline).foregroundStyle(.secondary) }; Button("Sync now") { Task { await link.sync() } }; Button("Disconnect", role: .destructive) { link.forget() } }
      else { Button { scan = true } label: { Label("Scan the code on my computer", systemImage: "qrcode.viewfinder") }; TextField("Or paste the address here", text: $typed).textInputAutocapitalization(.never).autocorrectionDisabled().onSubmit { got(typed) } } } header: { Text("Sagi on my computer") } footer: { Text(link.paired ? "Chats, to-do list and reminders are the same on both. They sync when both are on." : "On your computer, open Sagi, then \"Sagi on my phone\", and press Turn on.") }
  }
  var ai: some View {
    Section { if download.ready { LabeledContent("AI on this phone", value: "Qwen 3.5, ready"); if me.agent.brain.speed > 0 { LabeledContent("Last answer", value: String(format: "started in %.1f s, %.0f words a second", me.agent.brain.first, me.agent.brain.speed)) }; LabeledContent("Sagi", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") } else { GetAI() } } header: { Text("AI") } footer: { Text("Sagi AI was created by Bhanu Vejendla. Free and open source.") }
  }
  func got(_ s: String) { if link.pair(s) { typed = ""; link.state = "Connecting..."; Task { await link.sync() } } else { me.note = "That is not a code from Sagi."; link.state = "" } }
}

struct Scanner: UIViewControllerRepresentable {
  let found: (String) -> Void
  func makeUIViewController(context: Context) -> Eye { let e = Eye(); e.found = found; return e }
  func updateUIViewController(_ v: Eye, context: Context) {}
  final class Eye: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var found: ((String) -> Void)?; let s = AVCaptureSession(); var done = false
    override func viewDidLoad() { super.viewDidLoad(); view.backgroundColor = .black; guard let c = AVCaptureDevice.default(for: .video), let i = try? AVCaptureDeviceInput(device: c), s.canAddInput(i) else { return }; s.addInput(i); let o = AVCaptureMetadataOutput(); s.addOutput(o); o.setMetadataObjectsDelegate(self, queue: .main); o.metadataObjectTypes = [.qr]; let l = AVCaptureVideoPreviewLayer(session: s); l.videoGravity = .resizeAspectFill; l.frame = view.bounds; view.layer.addSublayer(l); let s = self.s; DispatchQueue.global().async { s.startRunning() } }
    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); view.layer.sublayers?.forEach { $0.frame = view.bounds } }
    override func viewWillDisappear(_ a: Bool) { super.viewWillDisappear(a); s.stopRunning() }
    func metadataOutput(_ o: AVCaptureMetadataOutput, didOutput m: [AVMetadataObject], from c: AVCaptureConnection) { guard !done, let t = (m.first as? AVMetadataMachineReadableCodeObject)?.stringValue else { return }; done = true; found?(t) }
  }
}

/// Used only by the automatic tests on GitHub: asks the questions given and prints the answers.
@MainActor enum Check {
  static func run(_ me: Me) async {
    let e = ProcessInfo.processInfo.environment; guard let q = e["SAGI_TEST"] else { return }; func out(_ s: String) { print(s); fflush(stdout) }
    me.store.settings.name = "Bhanu"; me.store.settings.town = "Dallas, Texas"; if let p = e["SAGI_PAIR"] { out("TEST pair \(me.link.pair(p))"); await me.link.sync(); out("TEST sync: \(me.link.state) chats \(me.store.chats.map(\.title)) tasks \(me.store.todos.map { $0.text + ($0.done ? " done" : "") })") }
    for (t, want) in [("in 20 minutes to check the oven", "Check the oven"), ("at 5 to call Mom", "Call Mom"), ("tomorrow at 7 am to go for a walk", "Go for a walk"), ("to pay rent on friday", "Pay rent"), ("at 7:30 tomorrow to run", "Run"), ("to eat at 8 tonight", "Eat")] { let w = When.find(t); out("TEST when \"\(t)\" -> \(w.map { nice($0.date) } ?? "none") | \(When.tidy(w?.rest ?? t)) \(When.tidy(w?.rest ?? t) == want ? "ok" : "MISS")") }
    for t in q.components(separatedBy: "|") where !t.isEmpty { if t == "NEW" { me.fresh(); continue }; if t == "PC" { me.store.settings.usePc.toggle(); continue }; let a = Date(); await me.send(t); let m = me.chat.m.last!; out("TEST > \(t)\n     [\(m.did.replacingOccurrences(of: "\n", with: "; "))] \(m.c.replacingOccurrences(of: "\n", with: " ").prefix(420)) (\(String(format: "%.1f", Date().timeIntervalSince(a))) s, first word \(String(format: "%.1f", me.agent.brain.first)), \(String(format: "%.1f", me.agent.brain.speed)) words/s)") }
    out("TEST list: " + me.store.listText.replacingOccurrences(of: "\n", with: " / ")); if e["SAGI_PAIR"] != nil { await me.link.sync(); out("TEST last sync: \(me.link.state)") }; out("TEST over")
  }
}
