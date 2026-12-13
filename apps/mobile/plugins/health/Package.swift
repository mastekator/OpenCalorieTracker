// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "OctHealth",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "OctHealth", targets: ["HealthPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../../ios/App/CapApp-SPM/symlinks/capacitor-ios")
    ],
    targets: [
        .target(
            name: "HealthPlugin",
            dependencies: [.product(name: "Capacitor", package: "capacitor-ios")],
            path: "ios/Sources/HealthPlugin"
        )
    ]
)
