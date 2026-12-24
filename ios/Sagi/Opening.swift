import SwiftUI

/// The welcome when Sagi opens: a lotus of light opens, and the logo is its heart. The same as on the computer.
struct Opening: View {
  let hello: String, done: () -> Void
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var clock = Clock(); @State private var night = 0.0; @State private var over = false
  /// Never more than a small step, so that a slow moment does not jump over a part.
  final class Clock { var t = 0.0, last: Date?; func tick(_ d: Date) -> Double { if let l = last { t += min(0.1, max(0, d.timeIntervalSince(l))) }; last = d; return t } }
  /// Only for the automatic test: the picture at one moment.
  static let frozen = ProcessInfo.processInfo.environment["SAGI_FREEZE"].flatMap(Double.init)
  static let end = 3.9, mark = UIImage(named: "mark.png")
  static let dark = Color(red: 0.035, green: 0.043, blue: 0.149), ink = Color(red: 0.961, green: 0.953, blue: 0.918)
  static let blue = Color(red: 0.557, green: 0.627, blue: 1), violet = Color(red: 0.769, green: 0.69, blue: 1), gold = Color(red: 0.925, green: 0.788, blue: 0.416)
  static let stars: [(Double, Double, Double, Double)] = { var s = 7; func r() -> Double { s = s * 16807 % 2147483647; return Double(s) / 2147483647 }; return (0..<120).map { _ in (r(), r(), 0.4 + r() * 1.3, r() * 6.283) } }()
  var body: some View {
    TimelineView(.animation) { line in Canvas { g, size in let t = Self.frozen ?? clock.tick(line.date); Self.draw(&g, size, still ? Self.end : t, hello); if still, t < 0.7 { g.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Self.dark.opacity(1 - t / 0.7))) } } }
      .background(Self.dark).overlay(Self.dark.opacity(night)).ignoresSafeArea().contentShape(Rectangle()).onTapGesture { finish() }.accessibilityHidden(true)
      .task { let begin = Date(); while clock.t < (still ? 3 : Self.end), Date().timeIntervalSince(begin) < 9, !over { try? await Task.sleep(for: .milliseconds(50)) }; finish() }
  }
  /// First the flower goes into the night, then the night lifts.
  private func finish() { if over || Self.frozen != nil { return }; over = true; withAnimation(.easeIn(duration: 0.35)) { night = 1 }; Task { try? await Task.sleep(for: .milliseconds(380)); done() } }

  static func part(_ t: Double, _ a: Double, _ b: Double) -> Double { min(1, max(0, (t - a) / (b - a))) }
  static func out(_ x: Double) -> Double { 1 - pow(1 - x, 3) }
  static func back(_ x: Double) -> Double { 1 + 2.4 * pow(x - 1, 3) + 1.4 * pow(x - 1, 2) }
  static func glow(_ g: GraphicsContext, _ p: CGPoint, _ r: Double, _ c: Color, _ a: Double) { if r <= 0 || a <= 0 { return }; let s = Gradient(stops: [.init(color: c.opacity(min(1, a)), location: 0), .init(color: c.opacity(min(1, a) * 0.32), location: 0.45), .init(color: c.opacity(0), location: 1)]); g.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)), with: .radialGradient(s, center: p, startRadius: 0, endRadius: r)) }
  static func draw(_ g: inout GraphicsContext, _ size: CGSize, _ t: Double, _ hello: String) {
    let w = Double(size.width), h = Double(size.height), k = min(w / 640, h / 820), m = CGPoint(x: w / 2, y: h * 0.43), all = Path(CGRect(origin: .zero, size: size))
    g.fill(all, with: .linearGradient(Gradient(colors: [dark, Color(red: 0.09, green: 0.102, blue: 0.282), Color(red: 0.169, green: 0.137, blue: 0.322)]), startPoint: .zero, endPoint: CGPoint(x: 0, y: h)))
    for (x, y, s, f) in stars { let r = s * 0.9; g.fill(Path(ellipseIn: CGRect(x: x * w - r, y: y * h - r, width: r * 2, height: r * 2)), with: .color(ink.opacity(max(0, 0.5 * (0.35 + 0.4 * sin(t * 1.7 + f)))))) }
    glow(g, m, 470 * k * out(part(t, 0.2, 2)), gold, 0.4 * part(t, 0.2, 1.6))
    let rows: [(Double, Double, Color, Double, Double)] = [(292, 60, blue, 0.1, 15), (240, 52, violet, 0.35, 0), (186, 42, gold, 0.6, 15)]
    for (n, (long, wide, c, at, turn)) in rows.enumerated() { for i in 0..<12 {
      let p = part(t, at + Double(i) * 0.025, at + 1.35 + Double(i) * 0.025); if p <= 0 { continue }; let l = long * k * back(p), b = wide * k * out(p); if l <= 0 { continue }
      var q = g; q.translateBy(x: m.x, y: m.y); q.rotate(by: .radians(Double(i) * .pi / 6 + turn * .pi / 180 + (1 - out(p)) * 0.9 + sin(t * 0.6 + Double(n)) * 0.02))
      var f = Path(); f.move(to: .zero); f.addCurve(to: CGPoint(x: 0, y: -l), control1: CGPoint(x: -b * 1.35, y: -l * 0.38), control2: CGPoint(x: -b, y: -l * 0.78)); f.addCurve(to: .zero, control1: CGPoint(x: b, y: -l * 0.78), control2: CGPoint(x: b * 1.35, y: -l * 0.38))
      let shade = GraphicsContext.Shading.linearGradient(Gradient(stops: [.init(color: c.opacity(0), location: 0.3), .init(color: c.opacity(0.3), location: 1)]), startPoint: .zero, endPoint: CGPoint(x: 0, y: -l)); q.fill(f, with: shade); q.stroke(f, with: shade, lineWidth: 5 * k); q.stroke(f, with: .color(c.opacity(0.7 * out(p))), lineWidth: max(1, 1.8 * k)) } }
    let d = part(t, 0.9, 1.5); for _ in 0..<3 { glow(g, m, 260 * k, Color(red: 0.051, green: 0.059, blue: 0.188), 0.95 * d) }; glow(g, m, 260 * k, Color(red: 1, green: 0.925, blue: 0.745), 0.8 * sin(part(t, 0.8, 2) * .pi))
    let p = part(t, 1, 1.9), grow = out(p), s = 330 * k * (0.7 + 0.3 * grow), box = CGRect(x: m.x - s / 2, y: m.y - s / 2, width: s, height: s)
    if p > 0, let mark { var q = g; q.opacity = p; if p < 1 { let r = s * 0.65 * grow + 1; q.clipToLayer { l in l.fill(Path(ellipseIn: CGRect(x: m.x - r, y: m.y - r, width: r * 2, height: r * 2)), with: .radialGradient(Gradient(stops: [.init(color: .white, location: 0), .init(color: .white, location: 0.66), .init(color: .white.opacity(0), location: 1)]), center: m, startRadius: 0, endRadius: r)) } }; q.draw(Image(uiImage: mark), in: box) }
    // The greeting comes out of the light, from the middle.
    let e = out(part(t, 1.7, 2.6)); if e <= 0 { return }; let room = CGSize(width: 4000, height: 200)
    func text(_ z: Double) -> GraphicsContext.ResolvedText { g.resolve(Text(hello).font(.custom("Marcellus-Regular", fixedSize: z)).foregroundColor(ink)) }
    let big = 54 * k, first = text(big), wide = Double(first.measure(in: room).width), z = min(big, big * w * 0.88 / max(1, wide)), line = z < big ? text(z) : first, at = CGPoint(x: m.x, y: m.y + 370 * k); var q = g
    if e < 1 { let r = (w * 0.5 + 60) * e; q.clipToLayer { l in l.fill(all, with: .linearGradient(Gradient(stops: [.init(color: .white.opacity(0), location: 0), .init(color: .white, location: 0.25), .init(color: .white, location: 0.75), .init(color: .white.opacity(0), location: 1)]), startPoint: CGPoint(x: m.x - r, y: 0), endPoint: CGPoint(x: m.x + r, y: 0))) } }
    q.draw(line, at: at, anchor: .center)
  }
}
