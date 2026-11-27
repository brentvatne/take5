// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Take5",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [
        .library(name: "Take5Core", targets: ["Take5Core"]),
        .library(name: "MIDITransport", targets: ["MIDITransport"]),
        .library(name: "PatchDomain", targets: ["PatchDomain"]),
        .executable(name: "fixture-analyzer", targets: ["FixtureAnalyzer"]),
    ],
    targets: [
        .target(name: "Take5Core", path: "Packages/Take5Core/Sources/Take5Core", resources: [.copy("Resources/take5-parameters.v1.json")]),
        .target(name: "MIDITransport", dependencies: ["Take5Core"], path: "Packages/MIDITransport/Sources/MIDITransport", resources: [.copy("Resources/synthetic-bank.syx")]),
        .target(name: "PatchDomain", dependencies: ["Take5Core", "MIDITransport"], path: "Packages/PatchDomain/Sources/PatchDomain"),
        .executableTarget(name: "FixtureAnalyzer", dependencies: ["Take5Core"], path: "Tools/FixtureAnalyzer"),
        .testTarget(name: "Take5CoreTests", dependencies: ["Take5Core", "MIDITransport"], path: "Packages/Take5Core/Tests/Take5CoreTests"),
        .testTarget(name: "MIDITransportTests", dependencies: ["MIDITransport", "Take5Core"], path: "Packages/MIDITransport/Tests/MIDITransportTests"),
        .testTarget(name: "PatchDomainTests", dependencies: ["PatchDomain", "MIDITransport", "Take5Core"], path: "Packages/PatchDomain/Tests/PatchDomainTests"),
    ]
)
