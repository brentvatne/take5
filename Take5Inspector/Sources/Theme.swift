import SwiftUI
import Take5Core

/// Tokens from the Paper designs ("Take 5 Inspector" file).
enum Theme {
    static let accent = Color(light: 0x2F5BEA, dark: 0x6F93FF)
    static let fixture = Color(light: 0x2E9E5B, dark: 0x3CC274)
    static let candidate = Color(light: 0xC98500, dark: 0xE0A12B)
    static let unknown = Color(light: 0xC7C7CC, dark: 0x48484A)
    static let simulatedBackground = Color(light: 0xEFE8FB, dark: 0x2A1F45)
    static let simulatedText = Color(light: 0x5B2FB8, dark: 0xB99BFF)
    static let error = Color(light: 0xC0392B, dark: 0xFF6B5E)

    static func color(_ c: MappingConfidence) -> Color {
        switch c {
        case .hardwareVerified, .fixtureSupported: fixture
        case .documentedCandidate: candidate
        case .unknown: unknown
        }
    }
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

struct ConfidenceMark: View {
    let confidence: MappingConfidence

    var body: some View {
        Group {
            if confidence == .unknown {
                Circle().strokeBorder(Theme.unknown, lineWidth: 1.5)
            } else {
                Circle().fill(Theme.color(confidence))
            }
        }
        .frame(width: 7, height: 7)
        .accessibilityLabel(confidence.label)
    }
}

struct SimulatedChip: View {
    var body: some View {
        Label("Simulated", systemImage: "waveform.path.ecg")
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .foregroundStyle(Theme.simulatedText)
            .background(Theme.simulatedBackground, in: Capsule())
            .accessibilityLabel("Simulated Take 5, not hardware")
    }
}

extension View {
    func mono() -> some View { font(.system(.subheadline, design: .monospaced)).monospacedDigit() }
}
