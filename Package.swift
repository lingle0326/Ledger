// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "LedgerEngine",
    platforms: [.macOS(.v14), .iOS(.v17)],
    targets: [
        .target(name: "LedgerCore", path: "Ledger/Core"),
        .testTarget(name: "CoreTests", dependencies: ["LedgerCore"], path: "Tests/CoreTests")
    ]
)
