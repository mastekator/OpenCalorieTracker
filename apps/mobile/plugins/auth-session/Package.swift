// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "OctAuthSession",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "OctAuthSession", targets: ["AuthSessionPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../../ios/App/CapApp-SPM/symlinks/capacitor-ios")
    ],
    targets: [
        .target(
            name: "AuthSessionPlugin",
            dependencies: [.product(name: "Capacitor", package: "capacitor-ios")],
            path: "ios/Sources/AuthSessionPlugin"
        )
    ]
)
