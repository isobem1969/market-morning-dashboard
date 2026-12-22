// 株式指標（Mac）: the published Market Morning page in its own native window.
// Build on a Mac with mac/build-mac-app.sh (needs the Xcode command line tools).
import Cocoa
import WebKit

let startURL = URL(string: "https://isobem1969.github.io/market-morning-dashboard/")!
let siteHost = "isobem1969.github.io"
let appName = "株式指標（Mac）"

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var webView: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()   // keeps the page's saved data between launches
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = appName
        window.minSize = NSSize(width: 360, height: 480)
        window.contentView = webView
        window.setFrameAutosaveName("MarketMorningMainWindow")   // remembers size and position
        if !window.setFrameUsingName("MarketMorningMainWindow") { window.center() }
        window.makeKeyAndOrderFront(nil)

        buildMenu()
        webView.load(URLRequest(url: startURL))
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // Links to other sites (Yahoo!, SBI, etc.) open in the default browser.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, action.navigationType == .linkActivated,
           let scheme = url.scheme, scheme.hasPrefix("http"), url.host != siteHost {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // target="_blank" links.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if url.host == siteHost { webView.load(URLRequest(url: url)) } else { NSWorkspace.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "キャンセル")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    // File choosers in the page (for example a CSV import).
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }

    // Show a plain message instead of a blank window when the page cannot load.
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let html = "<html><body style='font:16px -apple-system;padding:40px;color:#19313f'><h2>ページを開けませんでした</h2><p>インターネットの接続を確かめてから、メニューの「表示」→「再読み込み」（⌘R）を選んでください。</p><p style='color:#667'>" + error.localizedDescription + "</p></body></html>"
        webView.loadHTMLString(html, baseURL: nil)
    }

    @objc func reloadPage(_ sender: Any?) {
        if webView.url == nil || webView.url?.host != siteHost { webView.load(URLRequest(url: startURL)) } else { webView.reload() }
    }
    @objc func goHome(_ sender: Any?) { webView.load(URLRequest(url: startURL)) }
    @objc func goBack(_ sender: Any?) { webView.goBack() }
    @objc func goForward(_ sender: Any?) { webView.goForward() }
    @objc func zoomIn(_ sender: Any?) { webView.pageZoom = min(webView.pageZoom + 0.1, 3.0) }
    @objc func zoomOut(_ sender: Any?) { webView.pageZoom = max(webView.pageZoom - 0.1, 0.5) }
    @objc func zoomReset(_ sender: Any?) { webView.pageZoom = 1.0 }
    @objc func openInBrowser(_ sender: Any?) { NSWorkspace.shared.open(webView.url ?? startURL) }

    private func item(_ title: String, _ action: Selector?, _ key: String, _ mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
        let it = NSMenuItem(title: title, action: action, keyEquivalent: key)
        it.keyEquivalentModifierMask = mods
        return it
    }

    func buildMenu() {
        let main = NSMenu()

        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "\(appName)について", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(item("\(appName)を隠す", #selector(NSApplication.hide(_:)), "h"))
        appMenu.addItem(item("ほかを隠す", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]))
        appMenu.addItem(.separator())
        appMenu.addItem(item("\(appName)を終了", #selector(NSApplication.terminate(_:)), "q"))
        let appItem = NSMenuItem(); appItem.submenu = appMenu; main.addItem(appItem)

        let edit = NSMenu(title: "編集")
        edit.addItem(item("取り消す", Selector(("undo:")), "z"))
        edit.addItem(item("やり直す", Selector(("redo:")), "z", [.command, .shift]))
        edit.addItem(.separator())
        edit.addItem(item("カット", #selector(NSText.cut(_:)), "x"))
        edit.addItem(item("コピー", #selector(NSText.copy(_:)), "c"))
        edit.addItem(item("ペースト", #selector(NSText.paste(_:)), "v"))
        edit.addItem(item("すべてを選択", #selector(NSText.selectAll(_:)), "a"))
        let editItem = NSMenuItem(); editItem.submenu = edit; main.addItem(editItem)

        let view = NSMenu(title: "表示")
        view.addItem(item("再読み込み", #selector(reloadPage(_:)), "r"))
        view.addItem(item("最初のページ（株式指標）", #selector(goHome(_:)), "h", [.command, .shift]))
        view.addItem(.separator())
        view.addItem(item("拡大", #selector(zoomIn(_:)), "+"))
        view.addItem(item("縮小", #selector(zoomOut(_:)), "-"))
        view.addItem(item("実際のサイズ", #selector(zoomReset(_:)), "0"))
        view.addItem(.separator())
        view.addItem(item("ブラウザで開く", #selector(openInBrowser(_:)), "o", [.command, .shift]))
        let viewItem = NSMenuItem(); viewItem.submenu = view; main.addItem(viewItem)

        let go = NSMenu(title: "移動")
        go.addItem(item("戻る", #selector(goBack(_:)), "["))
        go.addItem(item("進む", #selector(goForward(_:)), "]"))
        let goItem = NSMenuItem(); goItem.submenu = go; main.addItem(goItem)

        let win = NSMenu(title: "ウインドウ")
        win.addItem(item("しまう", #selector(NSWindow.performMiniaturize(_:)), "m"))
        win.addItem(item("閉じる", #selector(NSWindow.performClose(_:)), "w"))
        let winItem = NSMenuItem(); winItem.submenu = win; main.addItem(winItem)
        NSApp.windowsMenu = win

        NSApp.mainMenu = main
    }
}

@main
struct MarketMorningMacApp {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }
}
