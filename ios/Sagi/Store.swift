import Foundation
import UserNotifications

struct Message: Codable, Identifiable, Equatable { var id = UUID(); var r: String; var c: String; var did: String = ""
  enum CodingKeys: String, CodingKey { case r, c, did }
  init(r: String, c: String, did: String = "") { self.r = r; self.c = c; self.did = did }
  init(from d: Decoder) throws { let k = try d.container(keyedBy: CodingKeys.self); r = try k.decode(String.self, forKey: .r); c = try k.decodeIfPresent(String.self, forKey: .c) ?? ""; did = try k.decodeIfPresent(String.self, forKey: .did) ?? "" } }
struct Chat: Codable, Identifiable, Equatable { var id: String; var title: String; var t: Double; var m: [Message] }
struct Todo: Codable, Identifiable, Equatable { var id: String; var text: String; var due: Double = 0; var done = false; var rep: Rep? = nil; var bill: String? = nil; var fired: Bool? = nil; var date: Date? { due > 0 ? Date(timeIntervalSince1970: due / 1000) : nil } }
struct Settings: Codable { var name = "", town = "", notes: [String] = [], speak = false, language = "en-IN", voice = "", pcAddress = "", pcKey = "", usePc = false, synced: [String] = [], lastSync = 0.0, dropped: [String: Double]? = nil, hey: Bool? = nil, look: String? = nil, also: String? = nil, pace: Double? = nil }

func newId() -> String { String(Int(Date().timeIntervalSince1970 * 1000), radix: 36) + String(Int.random(in: 1000...45000), radix: 36) }
func nice(_ d: Date) -> String { let c = Calendar.current, t = d.formatted(date: .omitted, time: .shortened); if c.isDateInToday(d) { return "today at " + t }; if c.isDateInTomorrow(d) { return "tomorrow at " + t }; return d.formatted(.dateTime.weekday(.wide).month().day()) + " at " + t }

/// Everything the owner has on this phone: chats, to-do list, notes and settings. Kept in one folder, only on the phone.
@MainActor final class Store: ObservableObject {
  @Published var chats: [Chat] = []; @Published var todos: [Todo] = []; @Published var settings = Settings(); @Published var extra = "{}"
  nonisolated static let folder: URL = { let f = URL.applicationSupportDirectory.appending(path: "Sagi"); try? FileManager.default.createDirectory(at: f, withIntermediateDirectories: true); return f }()
  init() { chats = load("chats") ?? []; if let e: [String] = load("extra") { extra = e.first ?? "{}" }; todos = load("todos") ?? []; if let s: Settings = load("settings") { settings = s } else { let m = Tongue.mine(); settings.language = m.0; settings.also = m.1 }; settings.speak = false; if settings.also == nil { settings.also = "te-IN"; if settings.language == "en-US" || settings.language == "te-IN" { settings.language = "en-IN" } } }
  private func load<T: Decodable>(_ n: String) -> T? { guard let d = try? Data(contentsOf: Self.folder.appending(path: n + ".json")) else { return nil }; return try? JSONDecoder().decode(T.self, from: d) }
  private func write<T: Encodable>(_ v: T, _ n: String) { if let d = try? JSONEncoder().encode(v) { try? d.write(to: Self.folder.appending(path: n + ".json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) } }
  func save() { write(chats, "chats"); write(todos, "todos"); write(settings, "settings"); write([extra], "extra") }
  func put(_ c: Chat) { if let d = settings.dropped?[c.id] { if c.t <= d { return }; settings.dropped?[c.id] = nil }; if let i = chats.firstIndex(where: { $0.id == c.id }) { chats[i] = c } else { chats.append(c) }; chats.sort { $0.t > $1.t }; write(chats, "chats") }
  /// A deleted chat is remembered by its number, so that the computer deletes it too and does not send it back.
  func remove(_ id: String) { chats.removeAll { $0.id == id }; var d = settings.dropped ?? [:]; d[id] = Date().timeIntervalSince1970 * 1000; if d.count > 300, let o = d.min(by: { $0.value < $1.value }) { d[o.key] = nil }; settings.dropped = d; save() }

  // ---- to-do list and reminders. iOS shows the reminder, also when Sagi is closed.
  @discardableResult func add(_ text: String, _ date: Date?) -> Todo { let t = Todo(id: "f" + newId(), text: String(text.prefix(200)), due: date.map { $0.timeIntervalSince1970 * 1000 } ?? 0); todos.append(t); save(); ring(); return t }
  func toggle(_ t: Todo) { if let i = todos.firstIndex(where: { $0.id == t.id }) { todos[i].done.toggle(); save(); ring() } }
  func delete(_ t: Todo) { todos.removeAll { $0.id == t.id }; save(); ring() }
  var open: [Todo] { todos.filter { !$0.done && $0.bill == nil }.sorted { ($0.due > 0 ? $0.due : 9e15) < ($1.due > 0 ? $1.due : 9e15) } }
  func ring() {
    let l = Local.shared.rings(self), n = UNUserNotificationCenter.current(); n.removeAllPendingNotificationRequests(); if l.isEmpty || ProcessInfo.processInfo.environment["SAGI_QUIET"] != nil { return }
    n.requestAuthorization(options: [.alert, .sound]) { ok, _ in guard ok else { return }
      for t in l { let c = UNMutableNotificationContent(); c.title = t.id.hasPrefix("morning") ? "Your morning call" : "Reminder from Sagi"; c.body = t.text; c.sound = .default; let p = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: Date(timeIntervalSince1970: t.due / 1000)); n.add(UNNotificationRequest(identifier: t.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: p, repeats: false))) } }
  }
  func time(_ t: Todo) -> String { t.rep.map { Local.shared.often($0) } ?? t.date.map(nice) ?? "" }
  var listText: String { let l = open; return l.isEmpty ? "Your list is empty." : l.map { "- " + $0.text + ($0.date == nil ? "" : ", " + time($0)) }.joined(separator: "\n") }
}

/// Finds a day and time in words like "tomorrow at 5 pm" or "in 20 minutes".
enum When {
  static let numbers = ["a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "forty-five": 45]
  // People say one time in many ways. These become "in 90 minutes", "at 5:15" or "at 5:30 pm" first.
  static func plain(_ s: String) -> String {
    func each(_ t: String, _ p: String, _ f: ([String]) -> String?) -> String {
      let rx = try! NSRegularExpression(pattern: p, options: .caseInsensitive); var out = t
      for m in rx.matches(in: t, range: NSRange(location: 0, length: (t as NSString).length)).reversed() {
        let g = (0..<m.numberOfRanges).map { i -> String in m.range(at: i).location == NSNotFound ? "" : (t as NSString).substring(with: m.range(at: i)) }
        if let r = f(g) { out = (out as NSString).replacingCharacters(in: m.range, with: r) }
      }
      return out
    }
    func num(_ w: String) -> Int? { Int(w) ?? numbers[w.lowercased()] ?? ["eleven": 11, "twelve": 12][w.lowercased()] }
    var t = each(s, #"\b(in|after|within|for) (?:about )?(\d+|[a-z]+) ?(?:hours?|hrs?)(?: and)? (?:(\d+|[a-z]+) ?(?:minutes?|mins?)|a half|half an hour)\b"#) { g in guard let h = num(g[2]) else { return nil }; let m = g[3].isEmpty ? 30 : num(g[3]); return m.map { "in \(h * 60 + $0) minutes" } }
    t = each(t, #"\b(?:at |by |around )?(?:a )?(quarter|half) (past|after|to|till|before) (\d{1,2}|[a-z]+)\b"#) { g in
      guard let h = num(g[3]), h >= 1, h <= 12 else { return nil }; let q = g[1].lowercased() == "quarter", back = ["to", "till", "before"].contains(g[2].lowercased()); if back, !q { return nil }
      return back ? "at \(h == 1 ? 12 : h - 1):45" : "at \(h):\(q ? "15" : "30")" }
    t = each(t, #"\b(\d{1,2}) ([0-5]\d)(?= ?[ap]\.?m\b)"#) { "\($0[1]):\($0[2])" }
    t = each(t, #"\b(1[0-2]|[1-9])([0-5]\d)(?= ?[ap]\.?m\b)"#) { "\($0[1]):\($0[2])" }
    return each(t, #"\b(at|by) (\d{1,2}) ([0-5]\d)(?=\s*(?:$|to\b|in the\b|tomorrow|today|tonight))"#) { "\($0[1]) \($0[2]):\($0[3])" }
  }
  static func find(_ said: String, now: Date = Date()) -> (date: Date, rest: String)? {
    let text = plain(said)
    if let m = text.range(of: #"\b(?:in|after) half an hour\b"#, options: [.regularExpression, .caseInsensitive]) { return (now + 1800, text.replacingCharacters(in: m, with: " ")) }
    let rx = try! NSRegularExpression(pattern: #"\b(?:in|after|within) (?:about )?(\d+|[a-z-]+) ?(minute|min|hour|hr|day|week)s?\b(?: from now)?"#, options: .caseInsensitive), ns = text as NSString
    if let m = rx.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)) { let w = ns.substring(with: m.range(at: 1)).lowercased(), u = ns.substring(with: m.range(at: 2)).lowercased().first!
      if let n = Int(w) ?? numbers[w] { let rest = ns.replacingCharacters(in: m.range, with: " ")
        if u == "m" || u == "h" { return (now + Double(n) * (u == "m" ? 60 : 3600), rest) }
        // "in 3 days" is that day at 9, or at the time that was said
        let cal = Calendar.current, day = cal.date(byAdding: .day, value: n * (u == "d" ? 1 : 7), to: cal.startOfDay(for: now))!
        if let k = find(rest, now: now) { let c = cal.dateComponents([.hour, .minute], from: k.date); return (cal.date(bySettingHour: c.hour ?? 9, minute: c.minute ?? 0, second: 0, of: day) ?? day, k.rest) }
        return (cal.date(bySettingHour: 9, minute: 0, second: 0, of: day) ?? day, rest) } }
    // "at 5", "at 7:30 tomorrow": the next time that hour comes, in the daytime
    let at = try! NSRegularExpression(pattern: #"\b(?:at|by) (\d{1,2})(?::(\d\d))?(?! ?(?:am|pm|a\.m|p\.m)|[\d:/])\b(?: (today|tomorrow|tonight))?"#, options: .caseInsensitive)
    if let m = at.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)), let h = Int(ns.substring(with: m.range(at: 1))), h < 24 {
      let low = text.lowercased(), other = low.range(of: #"monday|tuesday|wednesday|thursday|friday|saturday|sunday|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\d/\d|next|morning|evening|night\b"#, options: .regularExpression) != nil && !low.contains("tonight")
      if !other { let cal = Calendar.current, min = m.range(at: 2).location == NSNotFound ? 0 : Int(ns.substring(with: m.range(at: 2))) ?? 0, late = low.contains("tomorrow"), hour = h > 0 && h < 7 || low.contains("tonight") && h < 12 ? h + 12 : h
        let day = late ? cal.date(byAdding: .day, value: 1, to: now)! : now
        if min < 60, var d = cal.date(bySettingHour: hour, minute: min, second: 0, of: day) {
          if d <= now, !late, hour < 12, let e = cal.date(byAdding: .hour, value: 12, to: d), e > now { d = e }
          if d <= now, !late { d = cal.date(byAdding: .day, value: 1, to: d)! }
          return (d, ns.replacingCharacters(in: m.range, with: " ").replacingOccurrences(of: #"\b(today|tomorrow|tonight)\b"#, with: " ", options: [.regularExpression, .caseInsensitive])) } } }
    guard let d = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.date.rawValue) else { return nil }
    let hits = d.matches(in: text, range: NSRange(location: 0, length: ns.length)); guard let h = hits.first, var date = h.date else { return nil }
    let said = ns.substring(with: h.range).lowercased(), clock = said.range(of: #"\d\s*(am|pm|a\.m|p\.m)|\d:\d\d|noon|midnight|\bat \d"#, options: .regularExpression) != nil, cal = Calendar.current
    if !clock { let p = said.contains("evening") ? 18 : said.contains("night") ? 20 : said.contains("afternoon") ? 14 : 9; date = cal.date(bySettingHour: p, minute: 0, second: 0, of: date) ?? date }
    else if said.range(of: #"am|pm|a\.m|p\.m|noon|midnight|morning|evening|night"#, options: .regularExpression) == nil, cal.component(.hour, from: date) < 7 { date += 43200 } // "at 5" means the afternoon
    let day = said.range(of: #"today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d/\d|next"#, options: .regularExpression) != nil
    if date <= now, !day { date += 86400 }
    var r = h.range; let before = ns.substring(to: r.location); if let a = before.range(of: #"\b(at|on|by)\s*$"#, options: [.regularExpression, .caseInsensitive]) { let k = (before[a] as Substring).utf16.count; r = NSRange(location: r.location - k, length: r.length + k) }
    return (date, ns.replacingCharacters(in: r, with: " "))
  }
  static func tidy(_ s: String) -> String { var t = s.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression); t = t.replacingOccurrences(of: #"^[\s,.]*(?:(?:to|that|about|for|of)\s+)?"#, with: "", options: [.regularExpression, .caseInsensitive]).replacingOccurrences(of: #"[\s,.!?]+$"#, with: "", options: .regularExpression); return t.prefix(1).uppercased() + t.dropFirst() }
}
