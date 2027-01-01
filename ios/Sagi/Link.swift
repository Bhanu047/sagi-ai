import Foundation

/// The connection to Sagi on the computer. It uses the same code as the phone page: an address and a secret key.
@MainActor final class Link: ObservableObject {
  @Published var state = ""; @Published var online = false; let store: Store; private var busy = false; init(_ s: Store) { store = s }
  var paired: Bool { !store.settings.pcKey.isEmpty }
  struct Question: Decodable, Equatable { var q: String; var rows: [[String]]; var yes: String }
  struct Answer: Decodable { var n: Int; var text: String; var did: String; var done: Bool; var chat: String?; var ask: Question? }
  @Published var question: Question?; private var asked = ""
  /// The computer asks before it does something. Yes or No goes back to it.
  func reply(_ yes: Bool) { question = nil; let id = asked; Task { _ = try? await ask(["kind": yes ? "yes" : "no", "chat": id]) } }
  enum Trouble: LocalizedError { case away, code; var errorDescription: String? { self == .away ? "I cannot reach your computer. Is it on, with Sagi open, and on the same Wi-Fi?" : "This code does not work any more. Scan the new one in Sagi on your computer." } }

  /// Only a full private IPv4 address: no look-alike host such as 192.168.1.5.attacker.com.
  static func validHost(_ h: String) -> Bool {
    let p = h.split(separator: ".", omittingEmptySubsequences: false)
    guard p.count == 4, p.allSatisfy({ part in !part.isEmpty && part.count <= 3 && part.allSatisfy { ch in ch.isASCII && ch.isWholeNumber } }) else { return false }
    let n = p.compactMap { Int($0) }
    guard n.count == 4, n.allSatisfy({ $0 >= 0 && $0 <= 255 }) else { return false }
    return n[0] == 10 || n[0] == 127 || (n[0] == 192 && n[1] == 168) || (n[0] == 172 && n[1] >= 16 && n[1] <= 31) || (n[0] == 100 && n[1] >= 64 && n[1] <= 127)
  }
  /// The key is 22 base64url letters from www/phone.js; allow 20 to 40 safe letters only.
  static func validKey(_ k: String) -> Bool { k.range(of: #"^[A-Za-z0-9_-]{20,40}$"#, options: .regularExpression) != nil }
  /// http://192.168.1.5:8766/#k=...
  func pair(_ s: String) -> Bool {
    guard let u = URLComponents(string: s.trimmingCharacters(in: .whitespacesAndNewlines)), u.scheme == "http", let h = u.host, u.user == nil, u.password == nil, let f = u.fragment, f.hasPrefix("k="), Link.validHost(h) else { return false }
    let port = u.port ?? 8766; guard port > 0, port < 65536 else { return false }
    let k = String(f.dropFirst(2)); guard Link.validKey(k) else { return false }
    store.settings.pcAddress = "http://\(h):\(port)"; store.settings.pcKey = k; store.settings.synced = []; store.settings.lastSync = 0; store.save(); return true
  }
  func forget() { store.settings.pcKey = ""; store.settings.pcAddress = ""; store.settings.usePc = false; store.save(); online = false; state = "" }

  private func post(_ p: String, _ b: [String: Any], wait: Double = 30) async throws -> Data {
    let a = store.settings.pcAddress; guard let u = URL(string: a + p) else { throw Trouble.away }; var r = URLRequest(url: u); r.httpMethod = "POST"; r.timeoutInterval = wait; r.setValue(a, forHTTPHeaderField: "Origin"); r.setValue(store.settings.pcKey, forHTTPHeaderField: "X-Sagi-Key"); r.httpBody = try JSONSerialization.data(withJSONObject: b)
    do { let (d, h) = try await URLSession.shared.data(for: r), c = (h as? HTTPURLResponse)?.statusCode ?? 0; if c == 403 { throw Trouble.code }; if c != 200 { throw Trouble.away }; return d } catch let e as Trouble { throw e } catch is CancellationError { throw CancellationError() } catch { throw Trouble.away }
  }
  func ask(_ b: [String: Any], first: Double = 30, show: ((Answer) -> Void)? = nil) async throws -> Answer {
    var b = b; let id = newId() + "0"; b["id"] = id; if b["text"] == nil { b["text"] = "" }; _ = try await post("/p/send", b, wait: 6); var n = 0; let t0 = Date()
    while true { let a = try JSONDecoder().decode(Answer.self, from: try await post("/p/read", ["id": id, "n": n], wait: 32)); if a.n > n { n = a.n; show?(a); if show != nil { asked = id; question = a.done ? nil : a.ask } }; if a.done { return a }; if n == 0, Date().timeIntervalSince(t0) > first { throw Trouble.away }; try Task.checkCancellation() }
  }

  /// Both sides send what changed since the last time. The newer copy of a chat wins; a task that one side deleted is deleted on the other.
  func sync() async {
    guard paired, !busy else { return }; busy = true; defer { busy = false }; let s = store.settings, start = Date().timeIntervalSince1970 * 1000
    let chats = store.chats.filter { $0.t > s.lastSync - 60000 }.prefix(60).map { c in ["id": c.id, "title": c.title, "t": c.t, "m": c.m.suffix(60).map { ["r": $0.r, "c": $0.c, "did": $0.did] }] as [String: Any] }
    let here = Set(store.todos.map(\.id)), body: [String: Any] = ["since": s.lastSync, "dropped": Array((s.dropped ?? [:]).keys), "chats": Array(chats), "tasks": store.todos.map { ["id": $0.id, "text": $0.text, "due": $0.due, "done": $0.done] as [String: Any] }, "gone": s.synced.filter { !here.contains($0) }]
    do {
      guard let t = String(data: try JSONSerialization.data(withJSONObject: body), encoding: .utf8) else { return }; let a = try await ask(["kind": "sync", "text": t], first: 25)
      struct Back: Decodable { var now: Double; var chats: [Chat]; var tasks: [Todo]; var dropped: [String]? }; let b = try JSONDecoder().decode(Back.self, from: Data(a.text.utf8))
      for c in b.chats where (store.chats.first { $0.id == c.id }?.t ?? 0) < c.t { store.put(c) }
      if let d = b.dropped { let g = Set(d); if store.chats.contains(where: { g.contains($0.id) }) { store.chats.removeAll { g.contains($0.id) } } }
      let added = store.todos.filter { !here.contains($0.id) }; store.todos = b.tasks + added; store.settings.synced = b.tasks.map(\.id); store.settings.lastSync = min(start, b.now); store.save(); store.ring(); online = true; state = "Synced " + Date().formatted(date: .omitted, time: .shortened)
    } catch { online = false; state = error.localizedDescription }
  }
}
