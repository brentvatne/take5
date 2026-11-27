import SwiftUI
import Take5Core

/// Relative envelope shapes. Segment widths are proportional to the raw 0-127 settings; the hardware's
/// time curve is not documented, so no seconds are shown. An envelope with an undecoded attack, decay, sustain
/// or release is not drawn, and an undecoded delay is left out of the shape and named in the caption.
struct EnvelopeGraph: View {
    let envelopes: [EnvelopeSettings]
    /// Optional second set drawn dashed, for comparisons.
    var overlay: [EnvelopeSettings] = []

    static let colors: [Color] = [Theme.accent, Color.orange]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Canvas { context, size in
                let all = (envelopes + overlay).filter(Self.isDrawable)
                let longest = all.map(Self.totalLength).max() ?? 1
                for (i, e) in envelopes.enumerated() where Self.isDrawable(e) {
                    context.stroke(Self.path(e, in: size, longest: longest), with: .color(Self.colors[i % 2]), lineWidth: 2)
                }
                for (i, e) in overlay.enumerated() where Self.isDrawable(e) {
                    context.stroke(Self.path(e, in: size, longest: longest), with: .color(Self.colors[i % 2].opacity(0.6)),
                                   style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
                }
            }
            HStack(spacing: 12) {
                ForEach(Array(envelopes.enumerated()), id: \.offset) { i, e in
                    Label {
                        Text("Env \(e.index)  A\(n(e.attack)) D\(n(e.decay)) S\(n(e.sustain)) R\(n(e.release))").font(.caption2.monospaced())
                    } icon: {
                        Capsule().fill(Self.colors[i % 2]).frame(width: 12, height: 3)
                    }
                }
            }
            .foregroundStyle(.secondary)
            if (envelopes + overlay).contains(where: { $0.delay == nil }) {
                Text("Delay not decoded; shapes start at note on.").font(.caption2).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spokenDescription)
    }

    private var spokenDescription: String {
        envelopes.map { (e: EnvelopeSettings) -> String in
            "Envelope \(e.index): attack \(n(e.attack)), decay \(n(e.decay)), sustain \(n(e.sustain)), release \(n(e.release))"
        }.joined(separator: ". ")
    }

    private func n(_ v: Int?) -> String { v.map(String.init) ?? "?" }

    static func isDrawable(_ e: EnvelopeSettings) -> Bool {
        e.attack != nil && e.decay != nil && e.sustain != nil && e.release != nil
    }

    /// Known delay, attack, decay, a fixed sustain hold and release, in raw units. Only for drawable envelopes.
    static func totalLength(_ e: EnvelopeSettings) -> CGFloat {
        let delay: Int = e.delay ?? 0
        let stages: Int = e.attack! + e.decay! + e.release!
        return CGFloat(delay + stages + 40 + 1)
    }

    static func path(_ e: EnvelopeSettings, in size: CGSize, longest: CGFloat) -> Path {
        let x = { (v: CGFloat) in v / longest * size.width }
        let y = { (level: CGFloat) in size.height - 2 - level * (size.height - 4) }
        let sustain = CGFloat(e.sustain!) / 127
        var t: CGFloat = CGFloat(e.delay ?? 0)
        var p = Path()
        p.move(to: CGPoint(x: 0, y: y(0)))
        p.addLine(to: CGPoint(x: x(t), y: y(0)))
        t += CGFloat(e.attack!)
        p.addLine(to: CGPoint(x: x(t), y: y(1)))
        t += CGFloat(e.decay!)
        p.addLine(to: CGPoint(x: x(t), y: y(sustain)))
        t += 40
        p.addLine(to: CGPoint(x: x(t), y: y(sustain)))
        t += CGFloat(e.release!)
        p.addLine(to: CGPoint(x: x(t), y: y(0)))
        return p
    }
}
