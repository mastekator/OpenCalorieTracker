import SwiftUI
import Capacitor
import WebKit

/// Capacitor creates the web view with a zero size, so a page laid out early gets a narrow width.
private final class ScreenSizedBridge: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        super.webView(with: UIScreen.main.bounds, configuration: configuration)
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ScreenSizedBridge()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
