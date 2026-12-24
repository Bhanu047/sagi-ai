import Foundation
import JavaScriptCore

/// A reminder that comes again, written the same way as on the computer.
struct Rep: Codable, Equatable { var every: Int?, from: Double?, h: Int?, mi: Int?, day: Int?, d: [Int]? }
struct Bill: Decodable, Identifiable { var id: String, name: String, bill: Bool, line: String }

/// The instant answers of Sagi on the computer: the same code (local.js), so both understand the same words. No AI and no internet.
@MainActor final class Local {
  static let shared = Local(); private let js: JSContext?; private(set) var trouble = ""
  private init() {
    let c = JSContext(); var bad = ""; c?.exceptionHandler = { _, e in bad = e?.toString() ?? "?" }
    if let u = Bundle.main.resourceURL?.appending(path: "speak/local.js"), let s = try? String(contentsOf: u, encoding: .utf8) { c?.evaluateScript(s) } else { bad = "local.js is missing" }
    trouble = bad; js = bad.isEmpty ? c : nil; c?.exceptionHandler = { _, e in print("local.js: " + (e?.toString() ?? "?")) }
  }
  private func call(_ f: String, _ a: [Any]) -> String { let v = js?.objectForKeyedSubscript(f)?.call(withArguments: a); return v?.isString == true ? v!.toString() : "" }
  private struct In: Encodable { var tasks: [Todo], notes: [String], name: String, town: String }
  private struct Out: Decodable { struct S: Decodable { var tasks: [Todo]?, notes: [String]?, theme: String? }; var r: String; var set: S }
  /// Everything the code needs to know, as JSON. Bills, spending and the morning call stay in one piece, because only that code reads them.
  private func state(_ s: Store) -> String {
    var o: [String: Any] = [:]; if let d = s.extra.data(using: .utf8), let e = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { o = e }
    if let d = try? JSONEncoder().encode(In(tasks: s.todos, notes: s.settings.notes, name: s.settings.name, town: s.settings.town)), let e = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { o.merge(e) { $1 } }
    return (try? JSONSerialization.data(withJSONObject: o)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
  }
  private func take(_ t: String, _ s: Store) -> String {
    guard let d = t.data(using: .utf8), let o = try? JSONDecoder().decode(Out.self, from: d) else { return "" }
    if let l = o.set.tasks { s.todos = l }; if let n = o.set.notes { s.settings.notes = n }; if let h = o.set.theme, !h.isEmpty { s.settings.look = h }
    if let a = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let k = a["set"] as? [String: Any], let e = try? JSONSerialization.data(withJSONObject: k.filter { ["bills", "spent", "call"].contains($0.key) && !($0.value is NSNull) }) { s.extra = String(data: e, encoding: .utf8) ?? s.extra }
    return o.r
  }
  /// The answer, or nil when this is something for the AI.
  func answer(_ text: String, _ s: Store) -> String? { if text.count > 300 { return nil }; let before = s.todos, r = take(call("sagiLocal", [text, state(s)]), s); if r.isEmpty { s.todos = before; return nil }; s.save(); s.ring(); return r }
  func wake(_ s: Store) { _ = take(call("sagiWake", [state(s)]), s); s.save() }
  struct Ring: Decodable { var id: String, text: String, due: Double }
  func rings(_ s: Store) -> [Ring] { (try? JSONDecoder().decode([Ring].self, from: Data(call("sagiRings", [state(s)]).utf8))) ?? [] }
  func bills(_ s: Store) -> [Bill] { (try? JSONDecoder().decode([Bill].self, from: Data(call("sagiBills", [state(s)]).utf8))) ?? [] }
  func day(_ s: Store, _ weather: String) -> String { call("sagiDay", [state(s), weather]) }
  func often(_ r: Rep) -> String { (try? JSONEncoder().encode(r)).flatMap { String(data: $0, encoding: .utf8) }.map { call("sagiOften", [$0]) } ?? "" }
  /// "Translate between English and Spanish": ("en", "es"). ("ask", "") when the languages are missing.
  func pair(_ t: String, _ own: String) -> (String, String)? { let p = call("sagiPair", [t, own]).split(separator: ",").map(String.init); return p.count == 2 ? (p[0], p[1]) : p.count == 1 ? ("ask", "") : nil }
  func asksPc(_ t: String) -> Bool { js?.objectForKeyedSubscript("sagiAsksPc")?.call(withArguments: [t])?.toBool() ?? false }
  func stops(_ t: String) -> Bool { js?.objectForKeyedSubscript("sagiStop")?.call(withArguments: [t])?.toBool() ?? false }
}
