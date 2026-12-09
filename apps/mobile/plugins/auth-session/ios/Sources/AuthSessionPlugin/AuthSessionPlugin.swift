import AuthenticationServices
import Capacitor
import Foundation
import Security

@objc(AuthSessionPlugin)
public class AuthSessionPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "AuthSessionPlugin"
    public let jsName = "AuthSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "probe", returnType: CAPPluginReturnPromise),
    ]

    private static let scheme = "opencalorietracker"
    private static let bodyLimit = 64 * 1024
    // Held so the session is not released while the browser is open.
    private var session: ASWebAuthenticationSession?

    @objc func start(_ call: CAPPluginCall) {
        guard let url = call.getString("url").flatMap(URL.init(string:)) else {
            return call.reject("A valid url is required")
        }
        DispatchQueue.main.async {
            // A second start ends the first: its handler answers `cancelled` once and leaves the new session alone.
            self.session?.cancel()
            weak var current: ASWebAuthenticationSession?
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.scheme) { [weak self] callback, error in
                if let self, self.session === current { self.session = nil }
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    return call.resolve(["cancelled": true])
                }
                if let error { return call.reject(error.localizedDescription) }
                let code = callback
                    .flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }?
                    .queryItems?.first { $0.name == "code" }?.value
                guard let code else { return call.reject("The callback has no code") }
                call.resolve(["code": code])
            }
            session.presentationContextProvider = self
            current = session
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("The browser sign-in could not start")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.webView?.window ?? ASPresentationAnchor()
    }

    // MARK: Session token in the Keychain, readable after the first unlock, never synced off the device.

    private let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "io.github.mastekator.opencalorietracker.auth",
        kSecAttrAccount as String: "session",
    ]

    @objc func getToken(_ call: CAPPluginCall) {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data, let token = String(data: data, encoding: .utf8)
        else { return call.resolve([:]) }
        call.resolve(["token": token])
    }

    @objc func setToken(_ call: CAPPluginCall) {
        guard let token = call.getString("token") else { return call.reject("token is required") }
        SecItemDelete(item as CFDictionary)
        var add = item
        add[kSecValueData as String] = Data(token.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(add as CFDictionary, nil)
        status == errSecSuccess ? call.resolve() : call.reject("Keychain error \(status)")
    }

    @objc func clearToken(_ call: CAPPluginCall) {
        SecItemDelete(item as CFDictionary)
        call.resolve()
    }

    // MARK: Probe

    @objc func probe(_ call: CAPPluginCall) {
        guard let url = call.getString("url").flatMap(URL.init(string:)) else {
            return call.reject("A valid url is required")
        }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 10
        let session = URLSession(configuration: config)
        // shortcut: the body is cut after download; /api/config is small and the 10 s timeout bounds the rest.
        session.dataTask(with: url) { data, response, error in
            session.finishTasksAndInvalidate()
            if let error = error as? URLError { return call.resolve(["error": Self.kind(of: error)]) }
            guard let response = response as? HTTPURLResponse else { return call.resolve(["error": "down"]) }
            let body = String(decoding: (data ?? Data()).prefix(Self.bodyLimit), as: UTF8.self)
            call.resolve(["status": response.statusCode, "body": body])
        }.resume()
    }

    private static func kind(of error: URLError) -> String {
        switch error.code {
        case .notConnectedToInternet, .dataNotAllowed, .internationalRoamingOff:
            return "offline"
        case .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot,
             .serverCertificateNotYetValid, .secureConnectionFailed, .clientCertificateRejected,
             .clientCertificateRequired:
            return "cert"
        default:
            return "down"
        }
    }
}
