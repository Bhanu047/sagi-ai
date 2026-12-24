// Sagi's own window for Mac. The page fills the whole window. Built on a Mac for each release.
import AppKit
import AVFoundation
import Carbon.HIToolbox
import WebKit

let home = URL(string: "http://localhost:8765/")!
let folder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Sagi")
func mine(_ u: URL?) -> Bool { u?.scheme == "http" && u?.host == "localhost" && u?.port == 8765 }

final class Sagi: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
  var window: NSWindow!, web: WKWebView!, note = NSTextField(labelWithString: ""), icon: NSStatusItem?
  var stay = false, hiddenStart = CommandLine.arguments.contains("-tray"), saved: [ObjectIdentifier: URL] = [:]

  func applicationDidFinishLaunching(_ n: Notification) {
    let c = WKWebViewConfiguration()
    c.mediaTypesRequiringUserActionForPlayback = []
    // The page talks to its window the same way on Windows and Mac.
    c.userContentController.addUserScript(WKUserScript(source: "window.chrome={webview:{postMessage:m=>webkit.messageHandlers.sagi.postMessage(String(m))}};document.documentElement.classList.add('macwin')", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    c.userContentController.add(self, name: "sagi")
    web = WKWebView(frame: .zero, configuration: c)
    web.uiDelegate = self; web.navigationDelegate = self; web.isHidden = true
    let area = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1200, height: 800)
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1200, area.width - 40), height: min(840, area.height - 40)), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.title = "Sagi AI"; window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
    window.minSize = NSSize(width: 420, height: 520); window.isReleasedWhenClosed = false; window.delegate = self; window.backgroundColor = look(UserDefaults.standard.string(forKey: "look") ?? "#f6f5ee")
    // The welcome while Sagi starts: a night sky, the logo and a greeting with the owner's name.
    let v = NSView(); window.contentView = v; v.wantsLayer = true; let sky = CAGradientLayer(); sky.type = .radial; sky.colors = [look("#474ea8").cgColor, look("#262b63").cgColor, look("#12153a").cgColor]; sky.locations = [0, 0.5, 1]; sky.startPoint = CGPoint(x: 0.5, y: 0.56); sky.endPoint = CGPoint(x: 1.1, y: 1.3); sky.frame = v.bounds; sky.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]; v.layer = CALayer(); v.layer?.addSublayer(sky)
    let hour = Calendar.current.component(.hour, from: Date()), name = UserDefaults.standard.string(forKey: "ownerName") ?? ""; note.stringValue = name.isEmpty ? "Welcome" : (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening") + ", " + name; let logo = NSImageView(image: NSImage(contentsOf: folder.appendingPathComponent("www/icon.png")) ?? NSApp.applicationIconImage)
    note.textColor = look("#f5f3ea"); note.font = NSFont(name: "Georgia", size: 32) ?? .systemFont(ofSize: 30); note.alignment = .center; note.maximumNumberOfLines = 4
    for x in [logo, note, web!] as [NSView] { x.translatesAutoresizingMaskIntoConstraints = false; v.addSubview(x) }
    NSLayoutConstraint.activate([logo.centerXAnchor.constraint(equalTo: v.centerXAnchor), logo.centerYAnchor.constraint(equalTo: v.centerYAnchor, constant: -40), logo.widthAnchor.constraint(equalToConstant: 150), logo.heightAnchor.constraint(equalToConstant: 150), note.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 24), note.centerXAnchor.constraint(equalTo: v.centerXAnchor), note.widthAnchor.constraint(lessThanOrEqualToConstant: 620), web.topAnchor.constraint(equalTo: v.topAnchor), web.bottomAnchor.constraint(equalTo: v.bottomAnchor), web.leadingAnchor.constraint(equalTo: v.leadingAnchor), web.trailingAnchor.constraint(equalTo: v.trailingAnchor)])
    window.setFrameAutosaveName("Sagi"); if UserDefaults.standard.string(forKey: "NSWindow Frame Sagi") == nil { window.center() }
    menus(); if !hiddenStart { front() }
    wake(tries: 0)
  }
  func look(_ s: String) -> NSColor { let n = Int(s.dropFirst(), radix: 16) ?? 0xf6f5ee; return NSColor(srgbRed: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1) }

  // Start the helper if it is not running, then open the page.
  func wake(tries: Int) {
    var q = URLRequest(url: home.appendingPathComponent("ping")); q.timeoutInterval = 2
    URLSession.shared.dataTask(with: q) { d, _, _ in DispatchQueue.main.async {
      if d == Data("sagi-ok".utf8) { self.web.load(URLRequest(url: home)); return }
      if tries == 0 { let p = Process(); p.executableURL = folder.appendingPathComponent("sagi-helper"); p.arguments = ["-app"]; try? p.run() }
      if tries > 150 { self.note.stringValue = "Sagi could not start. Please run the setup again."; return }
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.wake(tries: tries + 1) }
    } }.resume()
  }
  @objc func front() { hiddenStart = false; NSApp.setActivationPolicy(.regular); if window.isMiniaturized { window.deminiaturize(nil) }; window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows f: Bool) -> Bool { front(); return true }
  func windowShouldClose(_ w: NSWindow) -> Bool { if stay { w.orderOut(nil); NSApp.setActivationPolicy(.accessory); return false }; NSApp.terminate(nil); return true }

  // The quick key: Control + Option + S in any app opens Sagi with the selected text. Copying it needs a permission that
  // macOS asks for once (Accessibility). Without it, copy the text yourself first and then press the key.
  var key: EventHotKeyRef?, listening = false, from: NSRunningApplication?, lastCopy = NSPasteboard.general.changeCount
  func quickKey(_ on: Bool) {
    if !on { if let k = key { UnregisterEventHotKey(k); key = nil }; return }
    if key != nil { return }
    if !listening {
      listening = true; var t = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
      InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in DispatchQueue.main.async { sagi.pressed() }; return noErr }, 1, &t, nil, nil)
    }
    if RegisterEventHotKey(UInt32(kVK_ANSI_S), UInt32(controlKey | optionKey), EventHotKeyID(signature: 0x53414749, id: 1), GetApplicationEventTarget(), 0, &key) != noErr { key = nil; web.evaluateJavaScript("Quick.taken()") }
  }
  func combo(_ code: Int) { for down in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(code), keyDown: down); e?.flags = .maskCommand; e?.post(tap: .cghidEventTap) } }
  func pressed() {
    let a = NSWorkspace.shared.frontmostApplication, p = NSPasteboard.general
    if a == NSRunningApplication.current { return quick("", false) }
    if !AXIsProcessTrusted() {
      let text = p.changeCount != lastCopy ? p.string(forType: .string) ?? "" : ""; lastCopy = p.changeCount
      if !UserDefaults.standard.bool(forKey: "askedKey") { UserDefaults.standard.set(true, forKey: "askedKey"); _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary) }
      return quick(text, false)
    }
    let before = p.string(forType: .string), n = p.changeCount
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
      self.combo(kVK_ANSI_C)
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
        var text = ""; if p.changeCount != n { text = p.string(forType: .string) ?? ""; if let b = before { p.clearContents(); p.setString(b, forType: .string) } }
        self.lastCopy = p.changeCount; self.from = text.isEmpty ? nil : a; self.quick(text, !text.isEmpty)
      }
    }
  }
  func quick(_ text: String, _ can: Bool) {
    front(); guard let d = try? JSONSerialization.data(withJSONObject: [String(text.prefix(60000))]), let j = String(data: d, encoding: .utf8) else { return }
    web.evaluateJavaScript("Quick.show(\(j)[0],\(can))")
  }
  func putBack(_ s: String) {
    NSPasteboard.general.clearContents(); NSPasteboard.general.setString(s, forType: .string); lastCopy = NSPasteboard.general.changeCount
    guard let a = from else { return }; from = nil; a.activate(options: [.activateIgnoringOtherApps])
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { if NSWorkspace.shared.frontmostApplication == a { self.combo(kVK_ANSI_V) } }
  }

  // What the page asks its window to do.
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.frameInfo.isMainFrame, mine(m.frameInfo.request.url), let s = m.body as? String else { return }
    if s == "ready" { web.isHidden = false; window.makeFirstResponder(web) }
    else if s == "front" { front() } else if s == "away" { window.orderOut(nil) }
    else if s == "print" { let o = web.printOperation(with: .shared); o.view?.frame = web.bounds; o.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil) }
    else if s.hasPrefix("name:") { UserDefaults.standard.set(String(s.dropFirst(5)), forKey: "ownerName") }
    else if s == "key:1" || s == "key:0" { quickKey(s == "key:1") } else if s.hasPrefix("paste:") { putBack(String(s.dropFirst(6))) }
    else if s.hasPrefix("stay:") {
      stay = s == "stay:1"
      if stay, icon == nil { icon = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength); let i = NSImage(contentsOf: folder.appendingPathComponent("www/icon.png")); i?.size = NSSize(width: 18, height: 18); icon?.button?.image = i; let n = NSMenu(); n.addItem(withTitle: "Open Sagi", action: #selector(front), keyEquivalent: "").target = self; n.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: ""); icon?.menu = n }
      if !stay, let i = icon { NSStatusBar.system.removeStatusItem(i); icon = nil }
      if hiddenStart { if stay { NSApp.setActivationPolicy(.accessory) } else { front() } }
    } else if s.hasPrefix("bar:") {
      let p = s.dropFirst(4).split(separator: ",").map(String.init); guard p.count > 1, p[0].count == 7 else { return }
      window.backgroundColor = look(p[0]); let b = look(p[0]).brightnessComponent; window.appearance = NSAppearance(named: b < 0.5 ? .darkAqua : .aqua); if p.count > 2 { UserDefaults.standard.set(p[0], forKey: "look") }
    }
  }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { w.isHidden = false } }

  // Only Sagi's own page gets the microphone. Other pages open in the normal browser.
  func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler d: @escaping (WKPermissionDecision) -> Void) { d(o.host == "localhost" && o.port == 8765 && type == .microphone ? .grant : .deny) }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { outside(a.request.url); return nil }
  func outside(_ u: URL?) { if let u, u.scheme == "https" || u.scheme == "http" { NSWorkspace.shared.open(u) } }
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
    if a.shouldPerformDownload { return d(.download) }
    let u = a.request.url; if mine(u) || a.targetFrame?.isMainFrame == false || u?.scheme == "about" || u?.scheme == "blob" { return d(.allow) }
    if a.navigationType == .linkActivated { outside(u) }; d(.cancel)
  }
  func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome x: WKDownload) { x.delegate = self }
  func download(_ x: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename n: String, completionHandler d: @escaping (URL?) -> Void) {
    let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]; var u = dir.appendingPathComponent(n), k = 2
    while FileManager.default.fileExists(atPath: u.path) { u = dir.appendingPathComponent((n as NSString).deletingPathExtension + " \(k)." + (n as NSString).pathExtension); k += 1 }; d(u)
  }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler d: @escaping ([URL]?) -> Void) { let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.beginSheetModal(for: window) { d($0 == .OK ? o.urls : nil) } }

  // Without these menus, copy, paste and quit would not work from the keyboard.
  func menus() {
    let bar = NSMenu(), app = NSMenu(), edit = NSMenu(title: "Edit"), win = NSMenu(title: "Window")
    app.addItem(withTitle: "Hide Sagi", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"); app.addItem(withTitle: "Quit Sagi", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    for (t, a, k) in [("Undo", "undo:", "z"), ("Redo", "redo:", "Z"), ("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] { edit.addItem(withTitle: t, action: Selector((a)), keyEquivalent: k) }
    win.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"); win.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    for m in [app, edit, win] { let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }; NSApp.mainMenu = bar
  }
}
let app = NSApplication.shared, sagi = Sagi()
app.delegate = sagi
app.setActivationPolicy(sagi.hiddenStart ? .accessory : .regular)
app.run()
