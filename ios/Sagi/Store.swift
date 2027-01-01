import Foundation
import Security
import UserNotifications

struct Message: Codable, Identifiable, Equatable { var id = UUID(); var r: String; var c: String; var did: String = ""
  enum CodingKeys: String, CodingKey { case r, c, did }
  init(r: String, c: String, did: String = "") { self.r = r; self.c = c; self.did = did }
  init(from d: Decoder) throws { let k = try d.container(keyedBy: CodingKeys.self); r = try k.decode(String.self, forKey: .r); c = try k.decodeIfPresent(String.self, forKey: .c) ?? ""; did = try k.decodeIfPresent(String.self, forKey: .did) ?? "" } }
struct Chat: Codable, Identifiable, Equatable { var id: String; var title: String; var t: Double; var m: [Message] }
struct Todo: Codable, Identifiable, Equatable { var id: String; var text: String; var due: Double = 0; var done = false; var date: Date? { due > 0 ? Date(timeIntervalSince1970: due / 1000) : nil } }
struct Settings: Codable {
  var name = "", town = "", notes: [String] = [], speak = false, language = "en-IN", voice = "", pcAddress = "", pcKey = "", usePc = false, synced: [String] = [], lastSync = 0.0, dropped: [String: Double]? = nil, hey: Bool? = nil, look: String? = nil, also: String? = nil
  init() {}
  enum CodingKeys: String, CodingKey { case name, town, notes, speak, language, voice, pcAddress, usePc, synced, lastSync, dropped, hey, look, also, pcKey }
  init(from d: Decoder) throws {
    let k = try d.container(keyedBy: CodingKeys.self)
    name = try k.decodeIfPresent(String.self, forKey: .name) ?? ""
    town = try k.decodeIfPresent(String.self, forKey: .town) ?? ""
    notes = try k.decodeIfPresent([String].self, forKey: .notes) ?? []
    speak = try k.decodeIfPresent(Bool.self, forKey: .speak) ?? false
    language = try k.decodeIfPresent(String.self, forKey: .language) ?? "en-IN"
    voice = try k.decodeIfPresent(String.self, forKey: .voice) ?? ""
    pcAddress = try k.decodeIfPresent(String.self, forKey: .pcAddress) ?? ""
    pcKey = try k.decodeIfPresent(String.self, forKey: .pcKey) ?? ""
    usePc = try k.decodeIfPresent(Bool.self, forKey: .usePc) ?? false
    synced = try k.decodeIfPresent([String].self, forKey: .synced) ?? []
    lastSync = try k.decodeIfPresent(Double.self, forKey: .lastSync) ?? 0
    dropped = try k.decodeIfPresent([String: Double].self, forKey: .dropped)
    hey = try k.decodeIfPresent(Bool.self, forKey: .hey)
    look = try k.decodeIfPresent(String.self, forKey: .look)
    also = try k.decodeIfPresent(String.self, forKey: .also)
  }
  /// The computer pairing key is never written into settings.json. It is kept in the iOS Keychain.
  func encode(to e: Encoder) throws {
    var k = e.container(keyedBy: CodingKeys.self)
    try k.encode(name, forKey: .name)
    try k.encode(town, forKey: .town)
    try k.encode(notes, forKey: .notes)
    try k.encode(speak, forKey: .speak)
    try k.encode(language, forKey: .language)
    try k.encode(voice, forKey: .voice)
    try k.encode(pcAddress, forKey: .pcAddress)
    try k.encode(usePc, forKey: .usePc)
    try k.encode(synced, forKey: .synced)
    try k.encode(lastSync, forKey: .lastSync)
    try k.encodeIfPresent(dropped, forKey: .dropped)
    try k.encodeIfPresent(hey, forKey: .hey)
    try k.encodeIfPresent(look, forKey: .look)
    try k.encodeIfPresent(also, forKey: .also)
  }
}

/// The computer pairing key lives in the iOS Keychain, never in the plain settings file.
enum PCKeychain {
  private static let service = "com.bhanuvejendla.sagi.pcKey", account = "pcKey"
  private static var base: [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account] }
  static func read() -> String {
    var q = base; q[kSecReturnData as String] = true; q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data, let s = String(data: d, encoding: .utf8) else { return "" }
    return s
  }
  @discardableResult static func write(_ value: String) -> Bool {
    if value.isEmpty { let s = SecItemDelete(base as CFDictionary); return s == errSecSuccess || s == errSecItemNotFound }
    let data = Data(value.utf8)
    // Update in place first, so a failed save keeps the old key. Add only when there is no item yet.
    let status = SecItemUpdate(base as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if status == errSecItemNotFound {
      var add = base; add[kSecValueData as String] = data; add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
      return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
    }
    return status == errSecSuccess
  }
}

func newId() -> String { String(Int(Date().timeIntervalSince1970 * 1000), radix: 36) + String(Int.random(in: 1000...45000), radix: 36) }
func nice(_ d: Date) -> String { let c = Calendar.current, t = d.formatted(date: .omitted, time: .shortened); if c.isDateInToday(d) { return "today at " + t }; if c.isDateInTomorrow(d) { return "tomorrow at " + t }; return d.formatted(.dateTime.weekday(.wide).month().day()) + " at " + t }

/// Everything the owner has on this phone: chats, to-do list, notes and settings. Kept in one folder, only on the phone.
@MainActor final class Store: ObservableObject {
  @Published var chats: [Chat] = []; @Published var todos: [Todo] = []; @Published var settings = Settings(); @Published var lastError = ""
  nonisolated static let folder: URL = { let f = URL.applicationSupportDirectory.appending(path: "Sagi"); try? FileManager.default.createDirectory(at: f, withIntermediateDirectories: true); return f }()
  init() {
    chats = load("chats") ?? []; todos = load("todos") ?? []
    var loaded = load("settings") ?? Settings()
    if loaded.also == nil { loaded.also = "te-IN"; if loaded.language == "en-US" || loaded.language == "te-IN" { loaded.language = "en-IN" } }
    // Move the old plain-text pairing key into the Keychain and remove it from settings.json.
    let oldKey = loaded.pcKey, kept = PCKeychain.read()
    var keySaved = true
    if !kept.isEmpty { loaded.pcKey = kept }
    else if !oldKey.isEmpty { keySaved = PCKeychain.write(oldKey); if !keySaved { lastError = "Sagi could not save the computer key in the iPhone Keychain." } }
    settings = loaded
    if keySaved, let d = try? JSONEncoder().encode(settings) { try? d.write(to: Self.folder.appending(path: "settings.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
  }
  private func load<T: Decodable>(_ n: String) -> T? { guard let d = try? Data(contentsOf: Self.folder.appending(path: n + ".json")) else { return nil }; return try? JSONDecoder().decode(T.self, from: d) }
  @discardableResult private func write<T: Encodable>(_ v: T, _ n: String) -> Bool {
    do { let d = try JSONEncoder().encode(v); try d.write(to: Self.folder.appending(path: n + ".json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]); return true }
    catch { lastError = "Sagi could not save your data. Check free space and try again."; return false }
  }
  @discardableResult func save() -> Bool {
    let a = write(chats, "chats"), b = write(todos, "todos")
    let k = PCKeychain.read() == settings.pcKey ? true : PCKeychain.write(settings.pcKey)
    // If the key could not be kept, do not save settings without it: the old file stays and the error is shown.
    let c = k ? write(settings, "settings") : false
    if !k { lastError = "Sagi could not save the computer key in the iPhone Keychain." }
    if a && b && k && c { lastError = ""; return true }
    return false
  }
  func put(_ c: Chat) { if let d = settings.dropped?[c.id] { if c.t <= d { return }; settings.dropped?[c.id] = nil }; if let i = chats.firstIndex(where: { $0.id == c.id }) { chats[i] = c } else { chats.append(c) }; chats.sort { $0.t > $1.t }; write(chats, "chats") }
  /// A deleted chat is remembered by its number, so that the computer deletes it too and does not send it back.
  func remove(_ id: String) { chats.removeAll { $0.id == id }; var d = settings.dropped ?? [:]; d[id] = Date().timeIntervalSince1970 * 1000; if d.count > 300, let o = d.min(by: { $0.value < $1.value }) { d[o.key] = nil }; settings.dropped = d; save() }

  // ---- to-do list and reminders. iOS shows the reminder, also when Sagi is closed.
  @discardableResult func add(_ text: String, _ date: Date?) -> Todo { let t = Todo(id: "f" + newId(), text: String(text.prefix(200)), due: date.map { $0.timeIntervalSince1970 * 1000 } ?? 0); todos.append(t); save(); ring(); return t }
  func toggle(_ t: Todo) { if let i = todos.firstIndex(where: { $0.id == t.id }) { todos[i].done.toggle(); save(); ring() } }
  func delete(_ t: Todo) { todos.removeAll { $0.id == t.id }; save(); ring() }
  var open: [Todo] { todos.filter { !$0.done }.sorted { ($0.due > 0 ? $0.due : 9e15) < ($1.due > 0 ? $1.due : 9e15) } }
  func ring() {
    let l = open.filter { ($0.date ?? .distantPast) > Date() }.prefix(60), n = UNUserNotificationCenter.current(); n.removeAllPendingNotificationRequests(); if l.isEmpty || ProcessInfo.processInfo.environment["SAGI_QUIET"] != nil { return }
    n.requestAuthorization(options: [.alert, .sound]) { ok, _ in guard ok else { return }
      for t in l { let c = UNMutableNotificationContent(); c.title = "Reminder from Sagi"; c.body = t.text; c.sound = .default; let p = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: t.date!); n.add(UNNotificationRequest(identifier: t.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: p, repeats: false))) } }
  }
  var listText: String { let l = open; return l.isEmpty ? "Your list is empty." : l.map { "- " + $0.text + ($0.date.map { ", " + nice($0) } ?? "") }.joined(separator: "\n") }
}

/// Finds a day and time in words like "tomorrow at 5 pm" or "in 20 minutes".
enum When {
  static let numbers = ["a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "forty-five": 45]
  static func find(_ text: String, now: Date = Date()) -> (date: Date, rest: String)? {
    if let m = text.range(of: #"\b(?:in|after) half an hour\b"#, options: [.regularExpression, .caseInsensitive]) { return (now + 1800, text.replacingCharacters(in: m, with: " ")) }
    let rx = try! NSRegularExpression(pattern: #"\b(?:in|after|within) (?:about )?(\d+|[a-z-]+) ?(minute|min|hour|hr|day|week)s?\b(?: from now)?"#, options: .caseInsensitive), ns = text as NSString
    if let m = rx.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)) { let w = ns.substring(with: m.range(at: 1)).lowercased(), u = ns.substring(with: m.range(at: 2)).lowercased().first!
      if let n = Int(w) ?? numbers[w] { return (now + Double(n) * (u == "m" ? 60 : u == "h" ? 3600 : u == "d" ? 86400 : 604800), ns.replacingCharacters(in: m.range, with: " ")) } }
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
