import Cocoa

// Workbench menu bar app.
//
// On launch: finds Node, starts `node server.js` in the folder this app
// lives in, and shows a status-bar icon you can use to stop/restart it or
// open the site. Quitting the app also stops the server.

class AppDelegate: NSObject, NSApplicationDelegate {
    var statusItem: NSStatusItem!
    var startItem: NSMenuItem!
    var stopItem: NSMenuItem!
    var serverProcess: Process?
    var nodePath: String?
    var workDir: URL!
    var logHandle: FileHandle?
    var lastStartTime: Date?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory) // no Dock icon, no Cmd-Tab entry — menu bar only
        workDir = Bundle.main.bundleURL.deletingLastPathComponent()
        nodePath = resolveNodePath()
        buildMenu()
        startServer()
    }

    func applicationWillTerminate(_ notification: Notification) {
        stopServer()
    }

    // MARK: - Finding Node

    // Apps launched from Finder get a minimal PATH, so `node` from Homebrew
    // or nvm often isn't visible unless we go through the user's actual
    // login+interactive shell to resolve it the same way Terminal would.
    func resolveNodePath() -> String? {
        for shell in ["/bin/zsh", "/bin/bash"] {
            guard FileManager.default.fileExists(atPath: shell) else { continue }
            let proc = Process()
            proc.executableURL = URL(fileURLWithPath: shell)
            proc.arguments = ["-lic", "which node"]
            let pipe = Pipe()
            proc.standardOutput = pipe
            proc.standardError = Pipe()
            do { try proc.run() } catch { continue }
            proc.waitUntilExit()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            if let path = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines),
               !path.isEmpty, FileManager.default.fileExists(atPath: path) {
                return path
            }
        }
        for candidate in ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"] {
            if FileManager.default.fileExists(atPath: candidate) { return candidate }
        }
        return nil
    }

    // MARK: - Menu bar UI

    func buildMenu() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        setIcon(running: false)

        let menu = NSMenu()

        let openItem = NSMenuItem(title: "Open Workbench", action: #selector(openBrowser), keyEquivalent: "o")
        openItem.target = self
        menu.addItem(openItem)

        menu.addItem(NSMenuItem.separator())

        startItem = NSMenuItem(title: "Start Server", action: #selector(startServerAction), keyEquivalent: "")
        startItem.target = self
        menu.addItem(startItem)

        stopItem = NSMenuItem(title: "Stop Server", action: #selector(stopServerAction), keyEquivalent: "")
        stopItem.target = self
        menu.addItem(stopItem)

        menu.addItem(NSMenuItem.separator())

        let logItem = NSMenuItem(title: "Show Log", action: #selector(showLog), keyEquivalent: "")
        logItem.target = self
        menu.addItem(logItem)

        menu.addItem(NSMenuItem.separator())

        let quitItem = NSMenuItem(title: "Quit", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    func setIcon(running: Bool) {
        statusItem.button?.title = running ? "\u{25CF} Workbench" : "\u{25CB} Workbench"
        startItem?.isEnabled = !running
        stopItem?.isEnabled = running
    }

    // MARK: - Menu actions

    @objc func openBrowser() {
        if let url = URL(string: "http://localhost:3000") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc func startServerAction() { startServer() }
    @objc func stopServerAction() { stopServer() }

    @objc func showLog() {
        NSWorkspace.shared.open(workDir.appendingPathComponent("workbench.log"))
    }

    @objc func quitApp() {
        stopServer()
        NSApp.terminate(nil)
    }

    // MARK: - Server lifecycle

    func startServer() {
        guard serverProcess == nil else { return }

        guard let nodePath = nodePath else {
            showAlert(title: "Node.js not found",
                      message: "Couldn't find node on this Mac (checked your shell's PATH and the usual Homebrew locations). Install Node.js, then choose Start Server again.")
            return
        }

        let serverScript = workDir.appendingPathComponent("server.js")
        guard FileManager.default.fileExists(atPath: serverScript.path) else {
            showAlert(title: "server.js not found",
                      message: "Expected to find server.js right next to this app, in:\n\(workDir.path)\n\nKeep this app inside the workbench folder.")
            return
        }

        let logPath = workDir.appendingPathComponent("workbench.log")
        FileManager.default.createFile(atPath: logPath.path, contents: nil)
        let handle = FileHandle(forWritingAtPath: logPath.path)
        logHandle = handle

        let process = Process()
        process.executableURL = URL(fileURLWithPath: nodePath)
        process.arguments = ["server.js"]
        process.currentDirectoryURL = workDir
        process.standardOutput = handle
        process.standardError = handle

        process.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                let startedRecently = self.lastStartTime.map { Date().timeIntervalSince($0) < 2.0 } ?? false
                self.serverProcess = nil
                self.setIcon(running: false)
                if startedRecently {
                    self.showAlert(title: "Workbench stopped right after starting",
                                    message: "This usually means port 3000 is already in use — maybe it's still running from a Terminal window. Check Show Log for the exact error.")
                }
            }
        }

        do {
            try process.run()
            serverProcess = process
            lastStartTime = Date()
            setIcon(running: true)
        } catch {
            showAlert(title: "Couldn't start Workbench", message: error.localizedDescription)
        }
    }

    func stopServer() {
        guard let process = serverProcess else { return }
        process.terminationHandler = nil
        process.terminate()
        process.waitUntilExit()
        serverProcess = nil
        setIcon(running: false)
        try? logHandle?.close()
        logHandle = nil
    }

    func showAlert(title: String, message: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        alert.alertStyle = .warning
        alert.runModal()
    }
}

let delegate = AppDelegate()
let app = NSApplication.shared
app.delegate = delegate
app.run()
