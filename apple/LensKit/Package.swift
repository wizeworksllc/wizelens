// swift-tools-version: 6.0
import PackageDescription

// What the iPhone, iPad, and Watch apps share. macOS is here so `swift test` runs without a simulator.
let package = Package(
    name: "LensKit",
    platforms: [.iOS(.v18), .watchOS(.v11), .macOS(.v15)],
    products: [.library(name: "LensKit", targets: ["LensKit"])],
    targets: [
        .target(name: "LensKit"),
        .testTarget(name: "LensKitTests", dependencies: ["LensKit"], resources: [.copy("Fixtures")]),
    ]
)
