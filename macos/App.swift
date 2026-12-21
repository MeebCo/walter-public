import AppKit
import Foundation
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
  private var window: NSWindow!
  private var webView: WKWebView!
  private var statusItem: NSStatusItem!
  private var floatMenuItem: NSMenuItem!
  private var serverProcess: Process?
  private var ownsServer = false
  private var lastBootId: String?
  private let port = ProcessInfo.processInfo.environment["MEEBIT_PORT"] ?? "8799"
  private lazy var stageURL = URL(string: "http://127.0.0.1:\(port)/")!

  private lazy var projectDir: String = {
    if let env = ProcessInfo.processInfo.environment["MEEBIT_APP_DIR"], !env.isEmpty {
      return env
    }
    // When running from <repo>/work/Meebits.app, step up two levels to <repo>
    let bundleDir = Bundle.main.bundleURL.deletingLastPathComponent()
    let candidate = bundleDir.deletingLastPathComponent().path
    if FileManager.default.fileExists(atPath: candidate + "/server.mjs") {
      return candidate
    }
    return FileManager.default.currentDirectoryPath
  }()

  func applicationDidFinishLaunching(_ notification: Notification) {
    setupMenus()
    setupStatusBar()
    setupWindow()
    ensureServerAndLoad()
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
    false
  }

  func applicationDidBecomeActive(_ notification: Notification) {
    checkBootIdAndReloadIfStale()
  }

  private func checkBootIdAndReloadIfStale() {
    var req = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/bootstrap")!)
    req.timeoutInterval = 1.2
    URLSession.shared.dataTask(with: req) { [weak self] data, resp, _ in
      guard let self, (resp as? HTTPURLResponse)?.statusCode == 200, let data,
            let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let bootId = obj["bootId"] as? String else { return }
      DispatchQueue.main.async {
        if let prev = self.lastBootId, prev != bootId {
          self.lastBootId = bootId
          self.reloadStage()
        } else if self.lastBootId == nil {
          self.lastBootId = bootId
        }
      }
    }.resume()
  }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    showWindow()
    return true
  }

  func applicationWillTerminate(_ notification: Notification) {
    if ownsServer, let proc = serverProcess, proc.isRunning {
      proc.terminate()
    }
  }

  private func setupMenus() {
    let mainMenu = NSMenu()
    let appMenuItem = NSMenuItem()
    mainMenu.addItem(appMenuItem)
    let appMenu = NSMenu()
    appMenu.addItem(withTitle: "Show Meebit", action: #selector(showWindow), keyEquivalent: "w")
    appMenu.addItem(withTitle: "Reload Stage", action: #selector(reloadStage), keyEquivalent: "r")
    appMenu.addItem(.separator())
    appMenu.addItem(withTitle: "Quit Meebit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appMenuItem.submenu = appMenu
    NSApp.mainMenu = mainMenu
  }

  private func setupStatusBar() {
    statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    if let btn = statusItem.button {
      btn.image = NSImage(systemSymbolName: "face.smiling", accessibilityDescription: "Meebit")
      btn.action = #selector(toggleWindow)
      btn.target = self
    }
    let menu = NSMenu()
    menu.addItem(withTitle: "Show / Hide Meebit", action: #selector(toggleWindow), keyEquivalent: "")
    floatMenuItem = NSMenuItem(title: "Keep Window on Top", action: #selector(toggleFloating), keyEquivalent: "")
    menu.addItem(floatMenuItem)
    menu.addItem(withTitle: "Reload Stage", action: #selector(reloadStage), keyEquivalent: "")
    menu.addItem(.separator())
    menu.addItem(withTitle: "Quit Meebit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
    statusItem.menu = menu
  }

  private func setupWindow() {
    let rect = NSRect(x: 0, y: 0, width: 1120, height: 780)
    window = NSWindow(
      contentRect: rect,
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered,
      defer: false
    )
    window.title = "Meebit"
    window.minSize = NSSize(width: 520, height: 560)
    window.center()
    window.isReleasedWhenClosed = false

    let config = WKWebViewConfiguration()
    config.mediaTypesRequiringUserActionForPlayback = []
    webView = WKWebView(frame: rect, configuration: config)
    webView.uiDelegate = self
    webView.navigationDelegate = self
    window.contentView = webView
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  @objc private func showWindow() {
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  @objc private func toggleWindow() {
    if window.isVisible && NSApp.isActive {
      window.orderOut(nil)
    } else {
      showWindow()
    }
  }

  @objc private func toggleFloating() {
    let floating = window.level != .floating
    window.level = floating ? .floating : .normal
    floatMenuItem.state = floating ? .on : .off
  }

  @objc private func reloadStage() {
    webView.load(URLRequest(url: stageURL, cachePolicy: .reloadIgnoringLocalCacheData))
  }

  private func ensureServerAndLoad() {
    checkServerReady { [weak self] alive in
      guard let self else { return }
      if alive {
        DispatchQueue.main.async { self.webView.load(URLRequest(url: self.stageURL)) }
        return
      }
      self.startServer()
      self.waitForServer(attempts: 30)
    }
  }

  private func findNode() -> String {
    if let pathEnv = ProcessInfo.processInfo.environment["PATH"] {
      for dir in pathEnv.split(separator: ":") {
        let candidate = "\(dir)/node"
        if FileManager.default.isExecutableFile(atPath: candidate) { return candidate }
      }
    }
    for path in ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"] {
      if FileManager.default.isExecutableFile(atPath: path) { return path }
    }
    return "/opt/homebrew/bin/node"
  }

  private func startServer() {
    let proc = Process()
    proc.executableURL = URL(fileURLWithPath: findNode())
    proc.arguments = [projectDir + "/server.mjs"]
    proc.currentDirectoryURL = URL(fileURLWithPath: projectDir)
    var env = ProcessInfo.processInfo.environment
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    env["PATH"] = "\(home)/.local/bin:/opt/homebrew/bin:/usr/local/bin:" + (env["PATH"] ?? "/usr/bin:/bin")
    env["MEEBIT_PORT"] = port
    proc.environment = env
    proc.standardOutput = FileHandle.nullDevice
    proc.standardError = FileHandle.nullDevice
    do {
      try proc.run()
      serverProcess = proc
      ownsServer = true
    } catch {
      DispatchQueue.main.async {
        self.webView.loadHTMLString("<h2>Could not start local Meebit server</h2><p>\(error.localizedDescription)</p>", baseURL: nil)
      }
    }
  }

  private func checkServerReady(_ done: @escaping (Bool) -> Void) {
    var req = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/bootstrap")!)
    req.timeoutInterval = 0.8
    URLSession.shared.dataTask(with: req) { _, resp, _ in
      let ok = (resp as? HTTPURLResponse)?.statusCode == 200
      done(ok)
    }.resume()
  }

  private func waitForServer(attempts: Int) {
    if attempts <= 0 {
      DispatchQueue.main.async {
        self.webView.loadHTMLString("<h2>Meebit server did not respond on port \(self.port).</h2>", baseURL: nil)
      }
      return
    }
    checkServerReady { [weak self] alive in
      guard let self else { return }
      if alive {
        DispatchQueue.main.async { self.webView.load(URLRequest(url: self.stageURL)) }
      } else {
        DispatchQueue.global().asyncAfter(deadline: .now() + 0.25) {
          self.waitForServer(attempts: attempts - 1)
        }
      }
    }
  }

  // Grant microphone access inside the native app window
  func webView(
    _ webView: WKWebView,
    requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo,
    type: WKMediaCaptureType,
    decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) {
    if origin.host == "127.0.0.1" || origin.host == "localhost" {
      decisionHandler(.grant)
    } else {
      decisionHandler(.deny)
    }
  }

  // Auto-recover if WebKit's content process ever terminates
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    reloadStage()
  }

  // Open external HTTPS links (e.g. cited web sources) in the user's default browser
  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = navigationAction.request.url, url.scheme == "https" {
      NSWorkspace.shared.open(url)
    }
    return nil
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
