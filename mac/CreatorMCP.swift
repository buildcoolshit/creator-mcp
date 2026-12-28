// Creator MCP for macOS: a native window around the Creator MCP app.
//
// On launch it starts the bundled Node.js with the bundled server (Contents/Resources/server),
// on 127.0.0.1 and a free port, waits until it answers, then shows it in a WebKit window.
// Settings live in ~/Library/Application Support/Creator MCP/.env (created on first launch).
// Quitting the app stops the server.

import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var server: Process?
    var port: UInt16 = 0
    let supportDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("Creator MCP", isDirectory: true)

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        buildWindow()
        prepareSupportDir()
        startServer()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        server?.terminationHandler = nil
        server?.terminate()
    }

    // MARK: Window

    func buildWindow() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1180, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered, defer: false)
        window.title = "Creator MCP"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.backgroundColor = NSColor(name: nil) { appearance in
            appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
                ? NSColor(red: 0.078, green: 0.078, blue: 0.078, alpha: 1)
                : NSColor(red: 0.925, green: 0.925, blue: 0.925, alpha: 1)
        }
        window.minSize = NSSize(width: 820, height: 560)
        window.contentView = webView
        window.setFrameAutosaveName("CreatorMCPMain")
        if !window.setFrameUsingName("CreatorMCPMain") { window.center() }
        window.makeKeyAndOrderFront(nil)
        showMessage("Starting Creator MCP…")
    }

    func showMessage(_ text: String, detail: String = "") {
        let esc = { (s: String) in
            s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
        }
        let html = """
            <html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
            font:15px -apple-system;color:#a3a3a3;background:transparent;text-align:center">
            <div><div style="font-size:17px;color:#ededed;margin-bottom:8px">\(esc(text))</div>
            <div style="max-width:480px;line-height:1.5">\(esc(detail))</div></div></body></html>
            """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: Server

    func prepareSupportDir() {
        let fm = FileManager.default
        try? fm.createDirectory(at: supportDir, withIntermediateDirectories: true)
        let env = supportDir.appendingPathComponent(".env")
        if !fm.fileExists(atPath: env.path),
            let example = Bundle.main.resourceURL?.appendingPathComponent("server/.env.example")
        {
            try? fm.copyItem(at: example, to: env)
            try? fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: env.path)
        }
    }

    func freePort() -> UInt16 {
        let fd = socket(AF_INET, SOCK_STREAM, 0)
        defer { close(fd) }
        var addr = sockaddr_in()
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_addr.s_addr = inet_addr("127.0.0.1")
        addr.sin_port = 0
        var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        _ = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.bind(fd, $0, len) }
        }
        _ = withUnsafeMutablePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { getsockname(fd, $0, &len) }
        }
        return UInt16(bigEndian: addr.sin_port)
    }

    func startServer() {
        guard let res = Bundle.main.resourceURL else { return }
        let node = res.appendingPathComponent("bin/node")
        let main = res.appendingPathComponent("server/dist/src/app/main.js")
        guard FileManager.default.isExecutableFile(atPath: node.path) else {
            showMessage("Creator MCP is incomplete", detail: "The bundled Node.js is missing. Rebuild the app with mac/build.sh.")
            return
        }
        port = freePort()
        let p = Process()
        p.executableURL = node
        p.arguments = [main.path, "--no-open"]
        p.currentDirectoryURL = supportDir  // .env is read from here
        var env = ProcessInfo.processInfo.environment
        env["CREATOR_MCP_APP_PORT"] = String(port)
        env["CREATOR_MCP_ENV_FILE"] = supportDir.appendingPathComponent(".env").path
        env["CREATOR_MCP_EXIT_WITH_PARENT"] = "1"
        p.environment = env
        p.standardInput = Pipe()  // closes when this app exits, so the server never outlives it
        let log = supportDir.appendingPathComponent("server.log")
        FileManager.default.createFile(atPath: log.path, contents: nil)
        if let h = try? FileHandle(forWritingTo: log) {
            p.standardOutput = h
            p.standardError = h
        }
        p.terminationHandler = { [weak self] proc in
            DispatchQueue.main.async {
                guard let self, self.server === proc else { return }
                self.showMessage(
                    "Creator MCP stopped",
                    detail: "Its server exited (code \(proc.terminationStatus)). See \(log.path), then reopen the app.")
            }
        }
        do {
            try p.run()
            server = p
            waitUntilReady(attempt: 0)
        } catch {
            showMessage("Couldn't start Creator MCP", detail: error.localizedDescription)
        }
    }

    func waitUntilReady(attempt: Int) {
        let url = URL(string: "http://127.0.0.1:\(port)/api/status")!
        URLSession.shared.dataTask(with: url) { [weak self] _, response, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                if (response as? HTTPURLResponse)?.statusCode == 200 {
                    self.webView.load(URLRequest(url: URL(string: "http://127.0.0.1:\(self.port)/?mac=1#/home")!))
                } else if attempt < 100, self.server?.isRunning == true {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.waitUntilReady(attempt: attempt + 1) }
                } else if self.server?.isRunning == true {
                    self.showMessage("Creator MCP is taking too long to start", detail: "Quit and reopen the app.")
                }
            }
        }.resume()
    }

    // MARK: Links: our own pages stay inside, everything else opens in the browser

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        let isOwnPage = url.host == "127.0.0.1" && url.port == Int(port)
        if isOwnPage || url.scheme == "about" {
            decisionHandler(.allow)
        } else {
            if url.scheme == "https" || url.scheme == "http" { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        }
    }

    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" || url.scheme == "http" {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    // MARK: Menu

    @objc func openSettingsFolder() {
        NSWorkspace.shared.activateFileViewerSelecting([supportDir.appendingPathComponent(".env")])
    }

    @objc func openEnvFile() {
        let env = supportDir.appendingPathComponent(".env")
        NSWorkspace.shared.open(
            [env], withApplicationAt: URL(fileURLWithPath: "/System/Applications/TextEdit.app"),
            configuration: NSWorkspace.OpenConfiguration())
    }

    @objc func reloadApp() {
        if server?.isRunning == true {
            webView.reload()
        } else {
            startServer()
        }
    }

    @objc func restartServer() {
        server?.terminationHandler = nil
        server?.terminate()
        server = nil
        showMessage("Restarting Creator MCP…")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.startServer() }
    }

    func buildMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Creator MCP", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Edit Settings (.env)…", action: #selector(openEnvFile), keyEquivalent: ",")
        appMenu.addItem(withTitle: "Show Settings Folder", action: #selector(openSettingsFolder), keyEquivalent: "")
        appMenu.addItem(withTitle: "Restart Server (apply settings)", action: #selector(restartServer), keyEquivalent: "R")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Creator MCP", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit Creator MCP", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        main.addItem(appItem)

        let editItem = NSMenuItem()
        let edit = NSMenu(title: "Edit")
        edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit
        main.addItem(editItem)

        let viewItem = NSMenuItem()
        let view = NSMenu(title: "View")
        view.addItem(withTitle: "Reload", action: #selector(reloadApp), keyEquivalent: "r")
        viewItem.submenu = view
        main.addItem(viewItem)

        let winItem = NSMenuItem()
        let win = NSMenu(title: "Window")
        win.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = win
        main.addItem(winItem)
        NSApp.windowsMenu = win
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.activate(ignoringOtherApps: true)
app.run()
