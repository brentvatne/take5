import PatchDomain
import SwiftUI
import Take5Core

struct CompareView: View {
    enum Mode: String, CaseIterable { case semantic = "Parameters", raw = "Bytes" }
    let a: StoredPatch
    let b: StoredPatch
    @State private var mode: Mode = .semantic

    var body: some View {
        if let pa = a.captured()?.patch, let pb = b.captured()?.patch {
            let c = PatchComparison(pa, pb)
            List {
                Section {
                    LabeledContent("A", value: "\(a.title) · \(a.address)")
                    LabeledContent("B", value: "\(b.title) · \(b.address)")
                    Text("\(c.changes.count) parameters, \(c.routeChanges.count) routes, \(c.byteDifferences.count) bytes differ")
                        .font(.caption).foregroundStyle(.secondary)
                    Picker("Mode", selection: $mode) { ForEach(Mode.allCases, id: \.self) { Text($0.rawValue) } }.pickerStyle(.segmented)
                }
                if mode == .semantic {
                    Section("Envelopes (solid A, dashed B)") {
                        EnvelopeGraph(envelopes: [pa.envelope(1), pa.envelope(2)], overlay: [pb.envelope(1), pb.envelope(2)]).frame(height: 120)
                    }
                    Section("Changed parameters") {
                        if c.changes.isEmpty { Text("None").foregroundStyle(.secondary) }
                        ForEach(c.changes) { ch in
                            HStack {
                                ConfidenceMark(confidence: ch.confidence)
                                Text(ch.name)
                                Spacer()
                                Text(ch.old).mono().foregroundStyle(.secondary)
                                Image(systemName: "arrow.right").font(.caption2).foregroundStyle(.secondary)
                                Text(ch.new).mono()
                                if let d = ch.delta { Text(d > 0 ? "+\(d)" : "\(d)").mono().foregroundStyle(Theme.accent) }
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                    Section("Modulation routes") {
                        if c.routeChanges.isEmpty { Text("No changes").foregroundStyle(.secondary) }
                        ForEach(c.routeChanges) { r in
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Slot \(r.slot) \(r.kind.rawValue)").font(.caption.weight(.semibold))
                                if let old = r.old { Text("A: \(old)").font(.caption) }
                                if let new = r.new { Text("B: \(new)").font(.caption) }
                            }
                        }
                    }
                    Section("Not comparable") {
                        Text(c.incomparable.isEmpty ? "None" : c.incomparable.joined(separator: ", ")).font(.caption.monospaced()).foregroundStyle(.secondary)
                    }
                } else {
                    Section("\(c.unexplainedByteDifferences.count) not explained by a mapped parameter") {
                        ForEach(c.byteDifferences.prefix(500), id: \.offset) { d in
                            HStack {
                                Text("@\(d.offset)").mono()
                                Spacer()
                                Text(d.old.map { String(format: "%02X %3d", $0, $0) } ?? "–").mono().foregroundStyle(.secondary)
                                Image(systemName: "arrow.right").font(.caption2)
                                Text(d.new.map { String(format: "%02X %3d", $0, $0) } ?? "–").mono()
                                if c.unexplainedByteDifferences.contains(d) { ConfidenceMark(confidence: .unknown) }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Compare")
            .toolbar {
                // Names carry each snapshot's origin so a reader can tell simulated or imported data from hardware.
                let nameA = "\(a.title) · \(a.address) · \(a.origin.label)", nameB = "\(b.title) · \(b.address) · \(b.origin.label)"
                let md = MarkdownExporter.comparison(c, nameA: nameA, nameB: nameB)
                Menu {
                    Button { UIPasteboard.general.string = md } label: { Label("Copy as Markdown", systemImage: "doc.on.doc") }
                    ShareLink(item: ExportFile(name: "comparison.md", data: Data(md.utf8)), preview: SharePreview("comparison.md")) { Label("Share Markdown", systemImage: "text.alignleft") }
                    if let json = try? JSONExporter.comparison(c, nameA: nameA, nameB: nameB) {
                        ShareLink(item: ExportFile(name: "comparison.json", data: json), preview: SharePreview("comparison.json")) { Label("Share JSON", systemImage: "curlybraces") }
                    }
                } label: {
                    Label("Export", systemImage: "square.and.arrow.up")
                }
            }
        } else {
            ContentUnavailableView("Cannot compare", systemImage: "exclamationmark.triangle")
        }
    }
}
