import AVFoundation
import SwiftUI
import WebKit

// ---- the look: the same colors, fonts and logo as Sagi on the computer, light and dark
extension Color {
  private static func two(_ l: UInt32, _ d: UInt32) -> Color { func u(_ h: UInt32) -> UIColor { UIColor(red: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1) }; return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? u(d) : u(l) }) }
  static let gold = two(0xcda53a, 0xcda53a), goldLight = two(0xecc96a, 0xecc96a), navy = two(0x1c1f44, 0x1c1f44), ivory = two(0xf6f5ee, 0xf6f5ee)
  static let paper = two(0xf6f5ee, 0x15182f), glow = two(0xefe5c8, 0x262b58), text = two(0x1c1f44, 0xefedf2), mute = two(0x5f6380, 0xb0b3cd), line = two(0xe4e1d4, 0x30355a)
  static let card = two(0xfffefa, 0x1e2240), tile = two(0xf4ecd2, 0x2c3159), bubble = two(0x1c1f44, 0x343a78), icon = two(0xb38a1f, 0xecc96a), link = two(0x8a6a12, 0xecc96a), bad = two(0x94301f, 0xff9c86)
}
extension Font {
  static func title(_ n: CGFloat) -> Font { .custom("Marcellus-Regular", size: n, relativeTo: .title2) }
  static func body(_ n: CGFloat = 17.5) -> Font { .custom("Mukta-Regular", size: n, relativeTo: .body) }
  static func strong(_ n: CGFloat = 17.5) -> Font { .custom("Mukta-SemiBold", size: n, relativeTo: .body) }
}
struct Paper: View { var body: some View { ZStack { Color.paper; RadialGradient(colors: [.glow, .glow.opacity(0)], center: .top, startRadius: 0, endRadius: 430) }.ignoresSafeArea() } }
struct GoldFill: View { var body: some View { LinearGradient(colors: [.goldLight, .gold], startPoint: .top, endPoint: .bottom) } }
struct Boxed: ViewModifier { var round: CGFloat = 20; func body(content: Content) -> some View { content.background(Color.card, in: RoundedRectangle(cornerRadius: round)).overlay(RoundedRectangle(cornerRadius: round).stroke(Color.line)).shadow(color: Color.black.opacity(0.07), radius: 12, y: 7) } }
struct GoldButton: ButtonStyle { func makeBody(configuration c: Configuration) -> some View { c.label.font(.strong(18)).foregroundStyle(Color.navy).frame(maxWidth: .infinity, minHeight: 52).background(GoldFill()).clipShape(RoundedRectangle(cornerRadius: 16)).opacity(c.isPressed ? 0.7 : 1) } }
/// Sagi's moving lotus, straight from the original drawing.
struct Logo: UIViewRepresentable {
  func makeUIView(context: Context) -> WKWebView { let w = WKWebView(); w.isOpaque = false; w.backgroundColor = .clear; w.scrollView.isScrollEnabled = false; w.isUserInteractionEnabled = false
    if let u = Bundle.main.url(forResource: "sagi-logo", withExtension: "svg") { w.loadHTMLString("<meta name=viewport content='width=device-width'><style>*{margin:0}img{width:100vw;height:100vh;display:block}</style><img src='sagi-logo.svg'>", baseURL: u.deletingLastPathComponent()) }; return w }
  func updateUIView(_ w: WKWebView, context: Context) {}
}

struct Root: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @EnvironmentObject var download: Download; @EnvironmentObject var voice: Voice; @EnvironmentObject var link: Link; @EnvironmentObject var mouth: MouthFiles
  @Environment(\.colorScheme) private var scheme
  @State private var opening = !Me.talkSoon && ProcessInfo.processInfo.environment["SAGI_SHEET"] == nil; @State private var sheet: Page?; @FocusState private var typing: Bool
  enum Page: String, Identifiable { case chats, list, settings; var id: String { rawValue } }
  var look: ColorScheme? { store.settings.look == "dark" ? .dark : store.settings.look == "light" ? .light : nil }
  var body: some View {
    VStack(spacing: 0) { header; talkArea; if !me.note.isEmpty { Button { me.note = "" } label: { Text(me.note).font(.body(15.5)).foregroundStyle(Color.mute).padding(.horizontal, 20).padding(.vertical, 6).frame(maxWidth: .infinity) } }; bar }
    .background(Paper()).foregroundStyle(Color.text).font(.body()).preferredColorScheme(look)
    .sheet(item: $sheet) { page($0) }
    .fullScreenCover(isPresented: Binding(get: { me.talking }, set: { if !$0 { me.endTalk() } })) { Talk().environmentObject(me).environmentObject(voice).environmentObject(link) }
    .alert(link.question?.q ?? "", isPresented: Binding(get: { link.question != nil && !me.talking }, set: { _ in })) { Button(link.question?.yes ?? "Yes") { link.reply(true) }; Button("No", role: .cancel) { link.reply(false) } } message: { Text((link.question?.rows ?? []).map { $0.joined(separator: ": ") }.joined(separator: "\n")) }
    .overlay { if opening { Opening(hello: Tongue.hello(store.settings.name, Locale.preferredLanguages.first ?? "en")) { withAnimation(.easeOut(duration: 0.4)) { opening = false } }.transition(.opacity) } }
    .onReceive(NotificationCenter.default.publisher(for: .talk)) { _ in opening = false; if Me.talkSoon { Me.talkSoon = false; me.talk() } }
    .task { let e = ProcessInfo.processInfo.environment; if let s = e["SAGI_SHEET"] { sheet = Page(rawValue: s) }; await Check.run(me) }
  }
  func page(_ s: Page) -> some View { Group { switch s { case .chats: Chats(); case .list: Todos(); case .settings: Prefs() } }.environmentObject(me).environmentObject(store).environmentObject(download).environmentObject(link).environmentObject(voice).environmentObject(mouth).preferredColorScheme(look) }
  var header: some View {
    HStack(spacing: 2) { Text("Sagi").font(.title(32)).accessibilityAddTraits(.isHeader); Spacer()
      top("square.and.pencil", "New chat") { me.fresh() }; top("clock.arrow.circlepath", "Chats") { sheet = .chats }; top("checklist", "To-do list") { sheet = .list }; top("slider.horizontal.3", "Settings") { sheet = .settings }
    }.padding(.leading, 20).padding(.trailing, 10).padding(.top, 4)
  }
  func top(_ n: String, _ l: String, _ f: @escaping () -> Void) -> some View { Button(action: f) { Image(systemName: n).font(.system(size: 19)).frame(width: 44, height: 44) }.accessibilityLabel(l) }
  var talkArea: some View {
    ScrollViewReader { p in ScrollView {
      if me.chat.m.isEmpty { welcome } else { LazyVStack(alignment: .leading, spacing: 22) { ForEach(me.chat.m) { Bubble(m: $0, live: me.busy && $0.id == me.chat.m.last?.id) }; Color.clear.frame(height: 1).id("end") }.padding(18) }
    }.scrollDismissesKeyboard(.interactively).onChange(of: me.chat.m) { p.scrollTo("end", anchor: .bottom) } }
  }
  var welcome: some View {
    VStack(spacing: 0) {
      Logo().frame(width: 178, height: 178).background { if scheme == .dark { Circle().fill(Color.ivory).padding(-5).shadow(color: .goldLight.opacity(0.3), radius: 22) } }.clipShape(Circle().inset(by: -30)).accessibilityHidden(true).padding(.top, 14)
      Text(hello).font(.title(32)).multilineTextAlignment(.center).padding(.top, 20).padding(.bottom, 16)
      if !store.open.isEmpty { next }
      if download.ready || store.settings.usePc { cards; if !mouth.ready { GetVoice().padding(.top, 14) } } else { GetAI() }
    }.frame(maxWidth: 520).frame(maxWidth: .infinity).padding(.horizontal, 18).padding(.bottom, 14)
  }
  var next: some View {
    let l = store.open, n = l.first { ($0.date ?? .distantPast) > Date() }, t = n.map { $0.text + ", " + nice($0.date!) } ?? "\(l.count) \(l.count > 1 ? "things" : "thing") on your list"
    return Button { sheet = .list } label: { HStack(spacing: 9) { Image(systemName: "bell").foregroundStyle(Color.icon); Text(t).font(.body(16.5)).multilineTextAlignment(.leading) }.padding(.horizontal, 17).padding(.vertical, 9).background(Color.tile, in: RoundedRectangle(cornerRadius: 22)) }.padding(.bottom, 16)
  }
  var cards: some View {
    VStack(spacing: 12) {
      HStack(spacing: 12) { card("waveform", "Talk with Sagi", "Just speak, like a call") { typing = false; me.talk() }; card("bell", "Remind me", "At 5 to call Mom") { put("Remind me ") } }
      HStack(spacing: 12) { card("newspaper", "News today", "The latest headlines") { me.start("What is the news today?") }; card("pencil.line", "Fix my message", "Clear, friendly English") { put("Fix the English in this message and keep it friendly: ") } }
      HStack(spacing: 12) { card("character.bubble", "Translator", "Two people, two languages") { put("Translate between English and ") }; card("calendar.badge.clock", "Bills and dates", "I warn you in time") { put("My rent is 1,000 dollars on the 1st") } }
    }.fixedSize(horizontal: false, vertical: true)
  }
  func card(_ i: String, _ t: String, _ s: String, _ f: @escaping () -> Void) -> some View {
    Button(action: f) { VStack(alignment: .leading, spacing: 1) { Image(systemName: i).font(.system(size: 21)).foregroundStyle(Color.icon).frame(height: 27).padding(.bottom, 7); Text(t).font(.strong()); Text(s).font(.body(15.5)).foregroundStyle(Color.mute).multilineTextAlignment(.leading); Spacer(minLength: 0) }.padding(15).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).modifier(Boxed()) }
  }
  func put(_ t: String) { me.text = t; typing = true }
  var hello: String { Tongue.hello(store.settings.name) }
  var hearing: Bool { voice.listening && !voice.waiting && !me.talking }
  var empty: Bool { me.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  var bar: some View {
    VStack(spacing: 9) {
      TextField("", text: $me.text, prompt: Text("Message Sagi").foregroundColor(.mute), axis: .vertical).lineLimit(1...5).focused($typing).padding(.horizontal, 8).padding(.top, 3)
      HStack(spacing: 8) { if link.paired { pcButton }; Spacer(); micButton; talkButton; sendButton }
      if hearing { Text(voice.words.isEmpty ? "Listening..." : voice.words).font(.body(16)).foregroundStyle(Color.link).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 8) }
    }.padding(12).modifier(Boxed(round: 28)).overlay(RoundedRectangle(cornerRadius: 28).stroke(typing ? Color.gold : .clear)).padding(.horizontal, 12).padding(.bottom, 8)
  }
  var pcButton: some View { let on = store.settings.usePc; return Button { store.settings.usePc.toggle(); store.save(); me.note = store.settings.usePc ? "Your computer answers now, with its bigger AI." : "Your phone answers now. It works without internet." } label: { Label("PC", systemImage: "desktopcomputer").font(.strong(16.5)).padding(.horizontal, 14).frame(height: 44).background(on ? Color.tile : .clear, in: Capsule()).overlay(Capsule().stroke(on ? Color.gold : Color.line)) }.accessibilityValue(on ? "On" : "Off") }
  var micButton: some View { Button { me.dictate() } label: { Image(systemName: hearing ? "stop.fill" : "mic").font(.system(size: 19)).foregroundStyle(hearing ? Color.icon : Color.text).frame(width: 44, height: 44).background(hearing ? Color.tile : .clear, in: Circle()) }.accessibilityLabel(hearing ? "Stop listening" : "Speak a message") }
  var talkButton: some View { Button { typing = false; me.talk() } label: { HStack(spacing: 8) { Image(systemName: "waveform").foregroundStyle(Color.icon); Text("Talk").font(.strong()) }.padding(.horizontal, 16).frame(height: 44).overlay(Capsule().stroke(Color.line)) } }
  var sendButton: some View { let dark = scheme == .dark; return Button { if me.busy { me.stop() } else { let t = me.text; me.text = ""; typing = false; me.start(t) } } label: { Image(systemName: me.busy ? "stop.fill" : "arrow.up").font(.system(size: 18, weight: .semibold)).foregroundStyle(dark ? Color.navy : Color.ivory).frame(width: 44, height: 44).background(dark ? Color.gold : Color.navy, in: Circle()) }.accessibilityLabel(me.busy ? "Stop" : "Send").disabled(!me.busy && empty).opacity(!me.busy && empty ? 0.35 : 1) }
}

struct Bubble: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var voice: Voice; let m: Message, live: Bool
  static func rich(_ s: String) -> AttributedString { let t = s.replacingOccurrences(of: #"(?m)^\s{0,3}#{1,6}\s+(.+)$"#, with: "**$1**", options: .regularExpression).replacingOccurrences(of: #"(?m)^(\s*)[-*]\s+"#, with: "$1\u{2022} ", options: .regularExpression)
    var a = (try? AttributedString(markdown: t, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(t); for r in a.runs where r.inlinePresentationIntent?.contains(.stronglyEmphasized) == true { a[r.range].font = .strong() }; return a }
  var body: some View { if m.r == "user" { mine } else { hers } }
  var mine: some View { HStack { Spacer(minLength: 54); Text(m.c).foregroundStyle(Color.white).padding(.horizontal, 17).padding(.vertical, 10).background(Color.bubble, in: UnevenRoundedRectangle(topLeadingRadius: 22, bottomLeadingRadius: 22, bottomTrailingRadius: 6, topTrailingRadius: 22)).textSelection(.enabled) } }
  var hers: some View {
    VStack(alignment: .leading, spacing: 9) {
      if !m.did.isEmpty { Text(m.did).font(.body(15.5)).padding(.horizontal, 13).padding(.vertical, 5).background(Color.tile, in: RoundedRectangle(cornerRadius: 12)) }
      if m.c.isEmpty, live { HStack(spacing: 10) { ProgressView().tint(.gold); Text("Thinking...").foregroundStyle(Color.mute) } } else { Text(Self.rich(m.c)).lineSpacing(3).textSelection(.enabled).tint(.link) }
      if !live, !m.c.isEmpty { HStack(spacing: 22) { Button { UIPasteboard.general.string = m.c; me.note = "Copied" } label: { small("doc.on.doc", "Copy") }; Button { voice.speaking ? voice.hush() : me.sayIt(m.c) } label: { small(voice.speaking ? "stop.circle" : "speaker.wave.2", voice.speaking ? "Stop" : "Listen") }; ShareLink(item: m.c) { small("square.and.arrow.up", "Share") } }.foregroundStyle(Color.mute) }
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
  func small(_ i: String, _ t: String) -> some View { HStack(spacing: 6) { Image(systemName: i).font(.system(size: 14)); Text(t).font(.body(15.5)) }.frame(minHeight: 40) }
}

struct GetAI: View {
  @EnvironmentObject var download: Download
  var body: some View { VStack(spacing: 14) {
    Text("Sagi's AI (Qwen) lives inside your phone. Download it once, on Wi-Fi: 1.3 GB. After that Sagi works without internet, and your chats stay here.").multilineTextAlignment(.center).foregroundStyle(Color.mute)
    if download.busy { ProgressView(value: min(1, download.part)).tint(.gold); Text(download.state + " \(Int(download.part * 100))%. Keep Sagi open.").font(.body(16)).foregroundStyle(Color.mute).monospacedDigit(); Button("Pause") { download.pause() }.font(.strong()).foregroundStyle(Color.link).frame(minHeight: 44) }
    else { if !download.state.isEmpty { Text(download.state).font(.body(16)).foregroundStyle(Color.link).multilineTextAlignment(.center) }; Button(download.part > 0 ? "Go on" : "Download Sagi's AI") { UIApplication.shared.isIdleTimerDisabled = true; download.start() }.buttonStyle(GoldButton()) }
  }.padding(18).modifier(Boxed()).onChange(of: download.ready) { _, r in if r { UIApplication.shared.isIdleTimerDisabled = false } } }
}
/// Sagi's own voice, the same as on the computer.
struct GetVoice: View {
  @EnvironmentObject var mouth: MouthFiles
  var body: some View { VStack(alignment: .leading, spacing: 12) {
    HStack(spacing: 13) { Mark("speaker.wave.2"); VStack(alignment: .leading, spacing: 1) { Text("Sagi's own voice").font(.strong()); Text(mouth.busy ? "Downloading \(Int(mouth.part * 100))%. Keep Sagi open." : mouth.state.isEmpty ? "The natural voice from your computer. 142 MB, once" : mouth.state).font(.body(15.5)).foregroundStyle(Color.mute).monospacedDigit() }; Spacer(minLength: 0) }
    if mouth.busy { ProgressView(value: min(1, mouth.part)).tint(.gold) } else { Button("Download the voice") { mouth.start() }.buttonStyle(GoldButton()) }
  }.padding(15).modifier(Boxed()) }
}
struct Mark: View { let n: String; init(_ n: String) { self.n = n }; var body: some View { Image(systemName: n).font(.system(size: 16)).foregroundStyle(Color.icon).frame(width: 36, height: 36).background(Color.tile, in: RoundedRectangle(cornerRadius: 11)).accessibilityHidden(true) } }

struct Talk: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var voice: Voice; @EnvironmentObject var link: Link
  func ring(_ i: Int) -> some View {
    let n = CGFloat(i), size: CGFloat = 1.1 + n * 0.07, grow: CGFloat = 0.11 + n * 0.1, seen: Double = 0.3 - Double(i) * 0.09 + Double(voice.level) * 0.4
    return Circle().stroke(Color.goldLight.opacity(seen), lineWidth: 2).frame(width: 216, height: 216).scaleEffect(size + CGFloat(voice.level) * grow)
  }
  var last: String { if let q = link.question { return q.q + "\n" + q.rows.map { $0.joined(separator: ": ") }.joined(separator: "\n") }; return me.chat.m.last?.r == "assistant" ? me.chat.m.last!.c : "" }
  var heard: String { voice.listening ? voice.words : me.chat.m.last(where: { $0.r == "user" })?.c ?? "" }
  var moon: some View { ZStack { Circle().fill(RadialGradient(colors: [.goldLight.opacity(0.42), .goldLight.opacity(0)], center: .center, startRadius: 100, endRadius: 205)).frame(width: 410, height: 410); ForEach(0..<3, id: \.self) { i in ring(i) }; Circle().fill(Color.ivory).frame(width: 226, height: 226); Logo().frame(width: 212, height: 212).clipShape(Circle()) }.frame(height: 330).animation(.easeOut(duration: 0.15), value: voice.level).accessibilityHidden(true) }
  var sky: some View { ZStack { LinearGradient(colors: [Color(red: 0.05, green: 0.063, blue: 0.19), Color(red: 0.078, green: 0.09, blue: 0.227), Color(red: 0.165, green: 0.13, blue: 0.28)], startPoint: .top, endPoint: .bottom); RadialGradient(colors: [Color(red: 0.278, green: 0.306, blue: 0.66), Color(red: 0.149, green: 0.169, blue: 0.388).opacity(0.7), .clear], center: UnitPoint(x: 0.5, y: 0.3), startRadius: 0, endRadius: 420) }.ignoresSafeArea() }
  var buttons: some View { HStack(spacing: 12) { Button { voice.listening ? voice.stop() : voice.speaking ? voice.hush() : me.stopThinking() } label: { Text(voice.listening ? "Done talking" : "Interrupt").font(.strong(18)).foregroundStyle(Color.navy).frame(maxWidth: .infinity, minHeight: 54).background(GoldFill()).clipShape(Capsule()) }; Button { me.endTalk() } label: { Text("End").font(.strong(18)).frame(maxWidth: .infinity, minHeight: 54).overlay(Capsule().stroke(Color(red: 0.55, green: 0.57, blue: 0.81))) } } }
  func yesNo(_ q: Link.Question) -> some View { HStack(spacing: 12) { Button { voice.stop(); link.reply(false) } label: { Text("No").font(.strong(18)).frame(maxWidth: .infinity, minHeight: 54).overlay(Capsule().stroke(Color(red: 0.55, green: 0.57, blue: 0.81))) }; Button { voice.stop(); link.reply(true) } label: { Text(q.yes).font(.strong(18)).foregroundStyle(Color.navy).frame(maxWidth: .infinity, minHeight: 54).background(GoldFill()).clipShape(Capsule()) } } }
  var body: some View {
    VStack(spacing: 12) {
      moon.padding(.top, 20); Text(me.talkState).font(.body(19)).foregroundStyle(Color.goldLight); Text(heard).foregroundStyle(Color(red: 0.77, green: 0.78, blue: 0.9)).multilineTextAlignment(.center).lineLimit(3)
      ScrollView { Text(voice.listening && link.question == nil ? "" : last.replacingOccurrences(of: "**", with: "")).font(.title(25)).lineSpacing(4).multilineTextAlignment(.center).frame(maxWidth: .infinity) }
      if let q = link.question { yesNo(q) } else { buttons }; Text("Say \"Bye Sagi\" to finish").font(.body(15.5)).foregroundStyle(Color(red: 0.7, green: 0.71, blue: 0.85))
    }.padding(22).foregroundStyle(Color.ivory).font(.body()).background(sky).preferredColorScheme(.dark)
  }
}

// ---- chats, to-do list, settings
struct Sheet<C: View>: View {
  let title: String; @ViewBuilder let content: C; @Environment(\.dismiss) private var close
  var body: some View {
    VStack(spacing: 0) { HStack { Text(title).font(.title(31)).accessibilityAddTraits(.isHeader); Spacer(); Button("Done") { close() }.font(.strong()).foregroundStyle(Color.link).frame(minHeight: 44) }.padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 4)
      ScrollView { VStack(alignment: .leading, spacing: 0) { content }.padding(.horizontal, 18).padding(.top, 8).padding(.bottom, 40) }.scrollDismissesKeyboard(.interactively)
    }.background(Paper()).foregroundStyle(Color.text).font(.body()).tint(.gold)
  }
}
struct Row<C: View>: View { let icon: String; @ViewBuilder let content: C; var body: some View { HStack(spacing: 13) { Mark(icon); content.frame(maxWidth: .infinity, alignment: .leading) }.frame(minHeight: 56) } }
struct Cut: View { var body: some View { Rectangle().fill(Color.line).frame(height: 1) } }
struct Bin: View { let of: String, act: () -> Void; var body: some View { Button(action: act) { Image(systemName: "trash").font(.system(size: 16)).foregroundStyle(Color.mute).frame(width: 42, height: 44) }.accessibilityLabel("Delete " + of) } }
struct Nothing: View { let icon: String, title: String, text: String; var body: some View { VStack(spacing: 6) { Image(systemName: icon).font(.system(size: 40, weight: .thin)).foregroundStyle(Color.icon).padding(.bottom, 8); Text(title).font(.title(25)); Text(text).foregroundStyle(Color.mute).multilineTextAlignment(.center) }.frame(maxWidth: .infinity).padding(.top, 90) } }
func field(_ p: String, _ t: Binding<String>) -> some View { TextField("", text: t, prompt: Text(p).foregroundColor(.mute)).accessibilityLabel(p).frame(minHeight: 52) }

struct Chats: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @Environment(\.dismiss) private var close; @State private var find = ""
  var list: [Chat] { find.isEmpty ? store.chats : store.chats.filter { c in c.title.localizedCaseInsensitiveContains(find) || c.m.contains { $0.c.localizedCaseInsensitiveContains(find) } } }
  func row(_ c: Chat) -> some View { HStack(spacing: 4) { Button { me.open(c); close() } label: { VStack(alignment: .leading, spacing: 1) { Text(c.title).lineLimit(2).multilineTextAlignment(.leading); Text(Date(timeIntervalSince1970: c.t / 1000).formatted(date: .abbreviated, time: .shortened)).font(.body(15.5)).foregroundStyle(Color.mute) }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle()) }; Bin(of: c.title) { me.delete(c.id) } }.padding(.vertical, 9) }
  var body: some View {
    Sheet(title: "Chats") {
      Row(icon: "magnifyingglass") { field("Search chats", $find) }.padding(.horizontal, 14).modifier(Boxed()).padding(.bottom, 16)
      if list.isEmpty { Nothing(icon: "bubble.left", title: find.isEmpty ? "No chats yet" : "No chats found", text: find.isEmpty ? "What you ask Sagi is kept here, on your phone" : "Try another word") }
      else { LazyVStack(spacing: 0) { ForEach(list) { c in if c.id != list.first?.id { Cut() }; row(c) } }.padding(.leading, 16).padding(.trailing, 8).modifier(Boxed()) }
    }
  }
}

struct Todos: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @EnvironmentObject var link: Link; @State private var text = ""; @State private var timed = false; @State private var date = Date().addingTimeInterval(3600)
  var all: [Todo] { store.open + store.todos.filter(\.done).suffix(10).reversed() }
  var bills: [Bill] { Local.shared.bills(store) }
  func share() { if link.paired { Task { await link.sync() } } }
  func add() { let t = text.trimmingCharacters(in: .whitespaces); if t.isEmpty { return }; store.add(t, timed ? date : nil); text = ""; timed = false; share() }
  func row(_ t: Todo) -> some View {
    let late = !t.done && (t.date ?? .distantFuture) < Date()
    return HStack(spacing: 12) { Button { store.toggle(t); share() } label: { HStack(spacing: 13) { Image(systemName: t.done ? "checkmark.circle.fill" : "circle").font(.system(size: 24, weight: .light)).foregroundStyle(Color.gold); VStack(alignment: .leading, spacing: 1) { Text(t.text).strikethrough(t.done).foregroundStyle(t.done ? Color.mute : Color.text).multilineTextAlignment(.leading); if t.date != nil { Text(store.time(t)).font(.body(15.5)).foregroundStyle(late ? Color.bad : Color.mute) } }; Spacer(minLength: 0) }.contentShape(Rectangle()) }.accessibilityLabel((t.done ? "Done: " : "Not done: ") + t.text); Bin(of: t.text) { store.delete(t); share() } }.padding(.vertical, 9)
  }
  var body: some View {
    Sheet(title: "To-do and reminders") {
      VStack(spacing: 0) { Row(icon: "plus") { field("What do you need to do?", $text).onSubmit(add) }; Cut(); Row(icon: "clock") { Toggle("Remind me", isOn: $timed) }; if timed { Cut(); DatePicker("When", selection: $date, in: Date()...).frame(minHeight: 56) } }.padding(.horizontal, 14).modifier(Boxed())
      Button("Add", action: add).buttonStyle(GoldButton()).disabled(text.trimmingCharacters(in: .whitespaces).isEmpty).opacity(text.isEmpty ? 0.5 : 1).padding(.vertical, 14)
      if all.isEmpty { Nothing(icon: "bell", title: "Nothing to do", text: "Say \"Remind me at 5 to call Mom\"") }
      else { VStack(spacing: 0) { ForEach(all) { t in if t.id != all.first?.id { Cut() }; row(t) } }.padding(.leading, 14).padding(.trailing, 8).modifier(Boxed()) }
      Text("Bills and important dates").font(.strong(16.5)).padding(.leading, 4).padding(.top, 24).padding(.bottom, 8).accessibilityAddTraits(.isHeader)
      if !bills.isEmpty { VStack(spacing: 0) { ForEach(bills) { b in if b.id != bills.first?.id { Cut() }; HStack { Text(b.line).padding(.vertical, 12); Spacer(); if b.bill, !b.line.hasSuffix("is paid") { Button("Paid") { me.note = Local.shared.answer("I paid the " + b.name, store) ?? "" }.font(.strong()).foregroundStyle(Color.link).frame(minHeight: 44) }; Bin(of: b.name) { _ = Local.shared.answer("delete the " + b.name + (b.bill ? " bill" : " date"), store) } } } }.padding(.leading, 14).padding(.trailing, 8).modifier(Boxed()) }
      Text("Say or type: \"My rent is 1,450 dollars on the 1st\", \"My passport ends in March 2027\" or \"I spent 40 dollars on food\". Sagi never pays anything.").font(.body(15.5)).foregroundStyle(Color.mute).padding(.horizontal, 6).padding(.top, 9)
    }
  }
}

struct Prefs: View {
  @EnvironmentObject var me: Me; @EnvironmentObject var store: Store; @EnvironmentObject var download: Download; @EnvironmentObject var link: Link; @EnvironmentObject var mouth: MouthFiles; @EnvironmentObject var voice: Voice
  @State private var scan = false; @State private var note = ""; @State private var typed = ""
  func head(_ t: String) -> some View { Text(t).font(.strong(16.5)).padding(.leading, 4).padding(.top, 24).padding(.bottom, 8).accessibilityAddTraits(.isHeader) }
  func foot(_ t: String) -> some View { Text(t).font(.body(15.5)).foregroundStyle(Color.mute).padding(.horizontal, 6).padding(.top, 9) }
  func box<C: View>(@ViewBuilder _ c: () -> C) -> some View { VStack(spacing: 0) { c() }.padding(.horizontal, 14).modifier(Boxed()) }
  var body: some View {
    Sheet(title: "Settings") { you; notes; speech; look; computer; ai }.sheet(isPresented: $scan) { Scanner { s in scan = false; got(s) }.ignoresSafeArea() }.onDisappear { store.save() }
  }
  @ViewBuilder var you: some View { head("You").padding(.top, -20); box { Row(icon: "person") { field("What should Sagi call you?", $store.settings.name) }; Cut(); Row(icon: "mappin.and.ellipse") { field("Your town, for the weather", $store.settings.town) } } }
  func keep() { let n = note.trimmingCharacters(in: .whitespaces); if !n.isEmpty, !store.settings.notes.contains(n) { store.settings.notes.append(n) }; note = ""; store.save() }
  @ViewBuilder var notes: some View { head("What Sagi remembers"); box { ForEach(store.settings.notes, id: \.self) { n in HStack { Text(n).padding(.vertical, 12); Spacer(); Bin(of: n) { store.settings.notes.removeAll { $0 == n }; store.save() } }; Cut() }; Row(icon: "bookmark") { HStack { field("Example: I like short answers", $note).onSubmit(keep); if !note.isEmpty { Button("Add", action: keep).font(.strong()).foregroundStyle(Color.link) } } } }; foot("Do not save passwords here.") }
  func pick(_ t: String, _ v: Binding<String>, _ l: [(String, String)]) -> some View { HStack { Text(t); Spacer(); Menu { Picker(t, selection: v) { ForEach(l, id: \.0) { Text($0.1).tag($0.0) } } } label: { HStack(spacing: 6) { Text(l.first { $0.0 == v.wrappedValue }?.1 ?? l[0].1).font(.strong()).lineLimit(1); Image(systemName: "chevron.up.chevron.down").font(.system(size: 12)) }.foregroundStyle(Color.link).frame(minHeight: 44) } } }
  static let languages = Tongue.all
  var voices: [(String, String)] { let l = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("en") && !$0.voiceTraits.contains(.isNoveltyVoice) }.sorted { $0.quality.rawValue > $1.quality.rawValue }.map { ($0.identifier, $0.name + ($0.quality == .default ? "" : " (better)")) }; return [("", mouth.ready ? "Sagi" : "Best on this phone")] + l }
  var hey: Binding<Bool> { Binding(get: { store.settings.hey == true }, set: { store.settings.hey = $0; store.save(); $0 ? me.listenForName() : me.deaf() }) }
  @ViewBuilder var speech: some View {
    head("Voice"); if !mouth.ready { GetVoice().padding(.bottom, 12) }
    box { Row(icon: "mic") { pick("You speak", $store.settings.language, Self.languages) }; Cut(); Row(icon: "globe") { pick("And also", Binding(get: { store.settings.also ?? "" }, set: { store.settings.also = $0 }), [("", "Nothing else")] + Self.languages) }; Cut(); Row(icon: "speaker.wave.2") { pick("Voice", $store.settings.voice, voices) }; Cut(); Row(icon: "ear") { Toggle("\"Hey Sagi\" while Sagi is open", isOn: hey) } }
    foot("For \"Hey Sagi\" when Sagi is closed: iPhone Settings, Accessibility, Vocal Shortcuts, and choose Talk to Sagi.")
  }
  @ViewBuilder var look: some View { head("Look"); box { Row(icon: "circle.lefthalf.filled") { pick("Colors", Binding(get: { store.settings.look ?? "" }, set: { store.settings.look = $0; store.save() }), [("", "Same as phone"), ("light", "Light"), ("dark", "Dark")]) } } }
  func act(_ t: String, _ c: Color = .link, _ f: @escaping () -> Void) -> some View { Button(action: f) { Text(t).font(.strong()).foregroundStyle(c).frame(maxWidth: .infinity, minHeight: 52, alignment: .leading).contentShape(Rectangle()) } }
  @ViewBuilder var computer: some View {
    head("Sagi on my computer")
    if link.paired { box { Row(icon: "desktopcomputer") { VStack(alignment: .leading, spacing: 1) { Text(link.online ? "Connected" : "Not reachable now"); if !link.state.isEmpty { Text(link.state).font(.body(15.5)).foregroundStyle(Color.mute) } }.padding(.vertical, 8) }; Cut(); act("Sync now") { Task { await link.sync() } }; Cut(); act("Disconnect", .bad) { link.forget() } }; foot("Chats, to-do list and reminders are the same on both. They sync when both are on.") }
    else { box { Row(icon: "qrcode.viewfinder") { act("Scan the code on my computer") { scan = true } }; Cut(); Row(icon: "link") { field("Or paste the address here", $typed).textInputAutocapitalization(.never).autocorrectionDisabled().onSubmit { got(typed) } } }; foot("On your computer, open Sagi, then \"Sagi on my phone\", and press Turn on.") }
  }
  var pace: String { let b = me.agent.brain; return b.speed > 0 ? String(format: "Last answer: started in %.1f s, %.0f words a second", b.first, b.speed) : "Works without internet" }
  @ViewBuilder var ai: some View { head("AI"); if download.ready { box { Row(icon: "cpu") { VStack(alignment: .leading, spacing: 1) { Text("Qwen 3.5, ready"); Text(pace).font(.body(15.5)).foregroundStyle(Color.mute) }.padding(.vertical, 8) } } } else { GetAI() }; foot("Sagi AI " + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") + " was created by Bhanu Vejendla. Free and open source.") }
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
    for (t, want) in [("in 20 minutes to check the oven", "Check the oven"), ("at 5 to call Mom", "Call Mom"), ("tomorrow at 7 am to go for a walk", "Go for a walk"), ("to pay rent on friday", "Pay rent"), ("at 7:30 tomorrow to run", "Run"), ("to eat at 8 tonight", "Eat"), ("in 1 hour 30 minutes to leave", "Leave"), ("in one hour and a half to go", "Go"), ("at quarter past 5 to walk", "Walk"), ("at half past 6 to walk", "Walk"), ("at quarter to 7 to walk", "Walk"), ("at 5 30 pm to walk", "Walk"), ("at 530 pm to walk", "Walk"), ("in 3 days to call", "Call"), ("in 3 days at 5 pm to call", "Call")] { let w = When.find(t); out("TEST when \"\(t)\" -> \(w.map { nice($0.date) } ?? "none") | \(When.tidy(w?.rest ?? t)) \(When.tidy(w?.rest ?? t) == want ? "ok" : "MISS")") }
    for (t, want) in [("Will it rain tomorrow?", "Dallas, Texas"), ("what is the weather in New York today", "New York"), ("weather in Hyderabad, India", "Hyderabad, India"), ("What is the news today?", "top news"), ("latest news about India", "India news"), ("is my brain ok", "none"), ("who won in the rain in 1999", "none")] { let c = me.agent.sure(t), g = c?.args["place"] ?? c?.args["words"] ?? "none"; out("TEST sure \"\(t)\" -> \(g) \(g == want ? "ok" : "MISS")") }
    for (t, want) in [("నాకు ఒక పాట పెట్టు", "te"), ("कल मौसम कैसा रहेगा", "hi"), ("Wie wird das Wetter morgen in Berlin?", "de"), ("What is the weather today?", "en"), ("Ja", "none"), ("کل موسم کیسا رہے گا", "ur"), ("Яка завтра погода?", "uk"), ("明日の天気はどうですか", "ja"), ("¿Qué tiempo hace hoy en Madrid?", "es")] { let g = Tongue.of(t) ?? "none"; out("TEST tongue \(t) -> \(g) \(g == want ? "ok" : "MISS")") }
    func asks(_ t: String, _ want: String) { let g = me.agent.local(t)?.0 ?? "none"; out("TEST order \(t) -> \(g.replacingOccurrences(of: "\n", with: " / ")) \(g.contains(want) ? "ok" : "MISS, not " + want)") }
    asks("what time is it", "It is "); asks("wake me up at 6 tomorrow", "tomorrow at 6"); asks("set an alarm for 5 30 am tomorrow", "tomorrow at 5:30"); asks("remind me tomorrow at 10 to call the dentist", "Call the dentist"); asks("cancel the dentist reminder", "I cancelled \"Call the dentist\""); asks("cancel all alarms", "I cancelled all 2"); asks("cancel the zebra reminder", "nothing like that"); out("TEST text local.js \(Local.shared.trouble) \(Local.shared.trouble.isEmpty ? "ok" : "MISS")")
    asks("remind me every day at 8 to take my vitamins", "every day at 8"); asks("what is 15% of 80", "12."); asks("what time is it in India", "In India it is"); asks("my rent is 1450 dollars on the 1st", "Saved: rent, $1,450"); asks("My passport ends in March 2027", "March 31, 2027"); asks("what bills are due", "Every month that is $1,450"); asks("I paid the rent", "Rent is paid"); asks("I spent 40 dollars on food", "This month you spent $1,490"); asks("call me every morning at 7", "every day at 7 AM"); asks("what version are you", "1.07"); asks("start meeting notes", "none"); asks("నిన్ను చేసింది ఎవరు?", "భాను"); asks("what is 8 am EST in IST", "6:30 PM"); asks("5 miles in km", "8.047"); asks("my mom's birthday is on march 5", "every year"); asks("what is on my list", "Take my vitamins, every day at 8")
    out("TEST text rings \(Local.shared.rings(me.store).count) bills \(Local.shared.bills(me.store).map(\.line)) \(Local.shared.rings(me.store).count > 10 && Local.shared.bills(me.store).count == 3 ? "ok" : "MISS")"); out("TEST day " + Local.shared.day(me.store, (try? await Web.weather("Dallas, Texas")) ?? "")); asks("cancel the vitamins reminder", "I cancelled")
    out("TEST text asks the computer \(Local.shared.asksPc("when is my interview") && !Local.shared.asksPc("tell me a joke") ? "ok" : "MISS")")
    for (t, want) in [("translate between English and Spanish", "en es"), ("be my translator for Telugu", "en te"), ("start translator", "ask "), ("translate this to Spanish", "none")] { let g = Local.shared.pair(t, "en").map { $0.0 + " " + $0.1 } ?? "none"; out("TEST pair \(t) -> \(g) \(g == want ? "ok" : "MISS")") }; asks("delete my last email", "none"); asks("what is an alarm", "none"); asks("turn off the lights", "none")
    func same(_ got: String, _ want: String) { out("TEST text \(got) \(got == want ? "ok" : "MISS, not " + want)") }
    same(Tongue.neat("సరే, చెప్పండి.\n\n(followed by a line in round brackets)", "te"), "సరే, చెప్పండి.")
    same(Tongue.neat("సరే. (Okay, I will speak in Telugu now.)", "te"), "సరే.")
    same(Tongue.neat("అదే కదా सही పేరు", "te"), "అదే కదా సహీ పేరు")
    same(Tongue.neat("నన్ను Bhanu Vejendla గారు చేశారు", "te"), "నన్ను భాను వేజండ్ల గారు చేశారు")
    same(Tongue.neat("Use f( ) here (it is short)", "en"), "Use f( ) here (it is short)")
    same(Tongue.heard("Can you speak in Telegram?"), "Can you speak in Telugu?")
    same(Tongue.heard("tell Ravi in Telegram that I am late"), "tell Ravi in Telegram that I am late")
    same(me.agent.sure("search it", "Manu Charitra")?.args["words"] ?? "none", "Manu Charitra")
    same(me.agent.sure("అది వెతుకు", "మను చరిత్ర")?.args["words"] ?? "none", "మను చరిత్ర")
    same(me.agent.sure("search for the best pizza", "")?.args["words"] ?? "none", "the best pizza")
    same(me.agent.sure("I like research", "x")?.args["words"] ?? "none", "none")
    same(Tongue.again("ఆ పద్యం చదువు") ? "yes" : "no", "yes")
    same(Tongue.stuck("I am a tool for you. I will not be there. I will not be there. I will not be there. I will") ?? "none", "I am a tool for you. I will not be there.")
    same(Tongue.stuck("Tokyo is the capital of Japan. It is a big city.") ?? "none", "none")
    same(Tongue.cannot("te")?.contains("For Telugu") == true && Tongue.cannot("kn")?.contains("Kannada") == true && Tongue.cannot("hi") == nil && Tongue.cannot("en") == nil && Tongue.cannot(nil) == nil ? "yes" : "no", "yes")
    asks("what do i need to buy", "Task from the PC"); asks("Check my email every weekday at 6 pm", "none")
    same(Tongue.neat("Sleep at the same time. Follow this, but never write it down.", "en"), "Sleep at the same time.")
    same(Tongue.neat("Follow the river. Write it down.", "en"), "Follow the river. Write it down.")
    same(Tongue.again("say hello") ? "yes" : "no", "no")
    same(Tongue.asked("I am asking you to speak in Kannada.") ?? "none", "kn")
    same(Tongue.asked("అబౌట్ తమిళనాడు ఇన్ తమిల్") ?? "none", "ta")
    same(Tongue.asked("ఇంగ్లీష్ లో చెప్పు") ?? "none", "en")
    same(Tongue.asked("హిందీలో కాదు తెలుగులో మాట్లాడు") ?? "none", "te")
    same(Tongue.asked("How do you say thank you in Kannada?") ?? "none", "none")
    same("\(Tongue.pace("speak slower")) \(Tongue.pace("too fast")) \(Tongue.pace("my internet is slow"))", "-1 -1 0")
    same(Tongue.ending("మీ మీటింగ్ ఐదింటికి ఉంది అండి. మీకు ఏం కావాలి?"), "మీ మీటింగ్ ఐదింటికి ఉంది అండి.")
    same(Tongue.heard("please speak in Canada"), "please speak in Kannada")
    out("TEST languages: \(Tongue.all.count), first time \(Tongue.mine())"); try? await Task.sleep(for: .seconds(1))
    for t in q.components(separatedBy: "|") where !t.isEmpty { if t == "NEW" { me.fresh(); continue }; if t == "PC" { me.store.settings.usePc.toggle(); continue }; let a = Date(); await me.send(t); let m = me.chat.m.last!; out("TEST > \(t)\n     [\(m.did.replacingOccurrences(of: "\n", with: "; "))] \(m.c.replacingOccurrences(of: "\n", with: " ").prefix(420)) (\(String(format: "%.1f", Date().timeIntervalSince(a))) s, first word \(String(format: "%.1f", me.agent.brain.first)), \(String(format: "%.1f", me.agent.brain.speed)) words/s)") }
    if e["SAGI_VOICE"] != nil { me.voice.mouth.start(); while me.voice.mouth.busy { try? await Task.sleep(for: .seconds(1)) }; let a = Date(), o = me.voice.own, r = await Task.detached { o.make("Hello Bhanu, I am Sagi. How can I help you today?") }.value; out("TEST voice \(me.voice.mouth.ready) \(me.voice.mouth.state) \(r.map { "\(Double($0.samples.count) / $0.rate) s of sound, loudest \($0.samples.map { abs($0) }.max() ?? 0)" } ?? "NO SOUND"), made in \(Date().timeIntervalSince(a)) s") }
    out("TEST list: " + me.store.listText.replacingOccurrences(of: "\n", with: " / ")); if e["SAGI_PAIR"] != nil { await me.link.sync(); out("TEST last sync: \(me.link.state)") }; out("TEST over")
  }
}
