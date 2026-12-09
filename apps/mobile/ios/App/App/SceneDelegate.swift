import UIKit
import Capacitor

// SwiftUI owns the window, and a scene delegate that implements scene(_:openURLContexts:) would
// take URL delivery away from App.swift's .onOpenURL. This one only takes what SwiftUI does not
// surface: the home screen shortcut (ADR-0048 §8).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    // Cold start: the shortcut comes here only, performActionFor is not called for it.
    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        if let item = connectionOptions.shortcutItem { open(item, scene) }
    }

    // A running or suspended app.
    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        completionHandler(open(shortcutItem, windowScene))
    }

    /// The shortcut as its link (Info.plist userInfo `url`): the web layer handles both alike.
    @discardableResult
    private func open(_ item: UIApplicationShortcutItem, _ scene: UIScene) -> Bool {
        guard let link = item.userInfo?["url"] as? String, let url = URL(string: link) else {
            return false
        }
        // Held until the web view is up, and seen by the App plugin as appUrlOpen.
        SceneDelegateProxy.shared.handle(openURL: url, scene: scene)
        return true
    }
}
