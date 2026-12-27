// 以系統內建的 WebKit（與 Safari 相同的引擎）開啟網頁的最小工具：從標準輸入逐行讀取 JSON 指令，逐行回覆結果；由 tests/webkit.mjs 操作。

import AppKit
import WebKit

/// 接收頁面載入完成的通知，並執行指令。
@MainActor
final class Driver: NSObject, WKNavigationDelegate {
  let view: WKWebView
  let window: NSWindow
  var loaded: CheckedContinuation<Void, Error>?

  /// 建立不留資料的網頁畫面。
  override init() {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    view = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: config)
    window = NSWindow(contentRect: view.frame, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    window.contentView = view
    view.navigationDelegate = self
  }

  /// 頁面載入完成。
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    loaded?.resume()
    loaded = nil
  }

  /// 頁面連線失敗。
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    loaded?.resume(throwing: error)
    loaded = nil
  }

  /// 執行一個指令並傳回結果；evaluate 的結果是 JSON 字串。
  func run(_ command: [String: Any]) async throws -> Any {
    switch command["cmd"] as? String {
    case "open":
      guard let url = URL(string: command["url"] as? String ?? "") else { throw URLError(.badURL) }
      try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
        loaded = done
        view.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
      }
    case "view":
      let size = NSSize(width: command["width"] as? Double ?? 393, height: command["height"] as? Double ?? 852)
      window.setContentSize(size)
      view.frame = NSRect(origin: .zero, size: size)
      view.appearance = NSAppearance(named: command["dark"] as? Bool == true ? .darkAqua : .aqua)
    case "evaluate":
      let body = "return JSON.stringify(await (\(command["code"] as? String ?? "null")))"
      return try await view.callAsyncJavaScript(body, arguments: [:], in: nil, contentWorld: .page) ?? NSNull()
    case "shot":
      let config = WKSnapshotConfiguration()
      let image = try await view.takeSnapshot(configuration: config)
      guard let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) else { throw URLError(.cannotDecodeContentData) }
      try png.write(to: URL(fileURLWithPath: command["path"] as? String ?? ""))
    default:
      throw URLError(.unsupportedURL)
    }
    return NSNull()
  }
}

/// 回覆一行 JSON。
func reply(_ value: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: value) else { return }
  FileHandle.standardOutput.write(data + Data([10]))
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
_ = Task { @MainActor in
  let driver = Driver()
  for try await line in FileHandle.standardInput.bytes.lines {
    guard let command = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { continue }
    do {
      reply(["result": try await driver.run(command)])
    } catch {
      let detail = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String
      reply(["error": detail ?? error.localizedDescription])
    }
  }
  exit(0)
}
app.run()
