import PatchDomain
import SwiftUI
import Take5Core

struct CurrentPatchView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                PatchHeader()
                if let current = model.session.current {
                    PatchInspector(captured: current, live: model.session.live)
                } else {
                    ContentUnavailableView {
                        Label("No patch", systemImage: "waveform")
                    } description: {
                        Text(model.session.connection.isConnected ? "Capture the Take 5's current sound." : "Connect a Take 5, explore the demo, or open a snapshot from the Library.")
                    }
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle(model.session.current?.patch.name ?? "Patch")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    if let current = model.session.current { ExportMenu(captured: current, live: model.session.live) }
                }
            }
        }
    }
}

struct PatchHeader: View {
    @Environment(AppModel.self) private var model
    @State private var savedName: String?

    var body: some View {
        let session = model.session
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                if session.isSimulated { SimulatedChip() }
                StatusText()
                Spacer()
                if let current = session.current {
                    Text(current.patch.dump.addressLabel).mono().foregroundStyle(.secondary)
                }
            }
            if let current = session.current {
                HStack {
                    Text(current.origin.label).lineLimit(1)
                    Spacer()
                    Text(current.capturedAt, format: .dateTime.hour().minute().second())
                }
                .font(.caption).foregroundStyle(.secondary)
                let cov = current.patch.coverage
                HStack(spacing: 10) {
                    Text("\(cov.decoded) of \(cov.documented) decoded").font(.caption.monospaced())
                    HStack(spacing: 4) { ConfidenceMark(confidence: .fixtureSupported); Text("\(cov.count(.fixtureSupported))") }
                    HStack(spacing: 4) { ConfidenceMark(confidence: .documentedCandidate); Text("\(cov.count(.documentedCandidate))") }
                    HStack(spacing: 4) { ConfidenceMark(confidence: .unknown); Text("\(cov.count(.unknown))") }
                }
                .font(.caption.monospaced())
                .foregroundStyle(.secondary)
                .accessibilityElement(children: .combine)
                .accessibilityLabel("\(cov.decoded) of \(cov.documented) parameters decoded. \(cov.count(.fixtureSupported)) fixture supported, \(cov.count(.documentedCandidate)) documented candidates, \(cov.count(.unknown)) unmapped.")
            }
            if let reason = session.staleReason {
                Label(reason, systemImage: "exclamationmark.triangle")
                    .font(.caption).foregroundStyle(Theme.candidate)
            }
            HStack {
                Button {
                    Task { await model.capture() }
                } label: {
                    Label(session.isCapturing ? "Capturing…" : "Capture Patch", systemImage: "arrow.down.circle")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(!session.connection.isConnected || session.isCapturing)
                .accessibilityIdentifier("capturePatch")
                if session.isCapturing {
                    Button("Cancel") { session.cancelCapture() }.buttonStyle(.bordered)
                }
                if let current = session.current {
                    Button {
                        if model.saveSnapshot(current) != nil { savedName = current.patch.name }
                    } label: {
                        Label("Save", systemImage: "square.and.arrow.down.on.square")
                    }
                    .buttonStyle(.bordered)
                    .accessibilityIdentifier("saveSnapshot")
                }
            }
            if let savedName {
                Text("Saved \(savedName) to the Library.").font(.caption).foregroundStyle(.secondary)
                    .task { try? await Task.sleep(for: .seconds(3)); self.savedName = nil }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }
}

struct StatusText: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let s = model.session
        switch s.connection {
        case .connected(let source, _):
            Label(source.name, systemImage: "circle.fill").font(.caption).foregroundStyle(Theme.fixture)
                .labelStyle(StatusLabelStyle())
        case .lost(let reason):
            Label(reason, systemImage: "circle.fill").font(.caption).foregroundStyle(Theme.error).labelStyle(StatusLabelStyle())
        case .disconnected:
            Label(model.mode == .none ? "Offline" : "Not connected", systemImage: "circle").font(.caption).foregroundStyle(.secondary)
                .labelStyle(StatusLabelStyle())
        }
    }
}

struct StatusLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) {
            configuration.icon.font(.system(size: 7))
            configuration.title.lineLimit(1)
        }
    }
}

struct ModulationView: View {
    enum Grouping: String, CaseIterable { case slot = "Slot", source = "Source", destination = "Destination" }
    let patch: Patch
    @State private var grouping: Grouping = .slot
    @State private var selected: Int?

    var body: some View {
        let routes = patch.modulationRoutes
        List {
            Picker("Group by", selection: $grouping) {
                ForEach(Grouping.allCases, id: \.self) { Text($0.rawValue) }
            }
            .pickerStyle(.segmented)
            .listRowBackground(Color.clear)
            switch grouping {
            case .slot:
                Section("\(routes.filter(\.isActive).count) of 16 active") { ForEach(routes) { routeButton($0) } }
            case .source, .destination:
                let active = routes.filter(\.isActive)
                let keyed = Dictionary(grouping: active) { grouping == .source ? $0.sourceName() : $0.destinationName() }
                ForEach(keyed.keys.sorted(), id: \.self) { key in
                    Section(key) { ForEach(keyed[key]!) { routeButton($0) } }
                }
                if active.isEmpty { Text("No active routes").foregroundStyle(.secondary) }
            }
        }
        .navigationTitle("Modulation")
    }

    private func routeButton(_ r: ModulationRoute) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                selected = selected == r.slot ? nil : r.slot
            } label: {
                RouteRow(route: r)
            }
            .buttonStyle(.plain)
            if selected == r.slot {
                Text(Explain.route(r)).font(.callout)
                if let source = r.source, let poly = Explain.isPolyphonicSource(source) {
                    Text(poly ? "Per-voice (poly) source, according to the guide." : "Shared by all voices (mono) source, according to the guide.")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Text("Amount raw \(patch.raw("mod\(r.slot).amount").map(String.init) ?? "?"), 127 = 0. Destination raw \(r.destination.map(String.init) ?? "?").")
                    .font(.caption.monospaced()).foregroundStyle(.secondary)
            }
        }
    }
}

struct ExpressionView: View {
    let patch: Patch

    var body: some View {
        let routes = patch.modulationRoutes.filter { $0.isActive && Explain.expressionSources.contains($0.source ?? -1) }
        List {
            Section("Stored in this patch") {
                row("Pitch bend up", "bend.up", suffix: " st")
                row("Pitch bend down", "bend.down", suffix: " st")
                row("Env 1 velocity", "env1.velocity")
                row("Env 2 velocity", "env2.velocity")
                row("Unison key mode", "unison.keyMode")
            }
            ForEach(["Velocity": [14], "Pressure (aftertouch)": [10], "Mod wheel": [9], "Pitch bend": [8], "Pedals and breath": [11, 12, 13], "Note number": [15]].sorted { $0.key < $1.key }, id: \.key) { name, sources in
                let matching = routes.filter { sources.contains($0.source!) }
                Section(name) {
                    if matching.isEmpty {
                        Text("No routes").foregroundStyle(.secondary)
                    } else {
                        ForEach(matching) { r in
                            VStack(alignment: .leading, spacing: 4) {
                                RouteRow(route: r)
                                Text(Explain.route(r)).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            Section("Not stored in the patch") {
                Text("Velocity curve, aftertouch on/off and curve, pedal function and polarity are global settings. Incoming notes, pressure and bends appear in the MIDI tab.")
                    .font(.callout).foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Expression")
    }

    private func row(_ label: String, _ id: String, suffix: String = "") -> some View {
        LabeledContent(label) { Text((patch.value(id)?.formatted ?? "–") + suffix).mono() }
    }
}
