import MIDITransport
import PatchDomain
import SwiftUI
import Take5Core

struct SettingsView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var session = model.session
        let schema = ParameterSchema.bundled
        let patch = schema.patchParameters
        NavigationStack {
            List {
                Section {
                    Text("On the Take 5, press GLOBALS and set:")
                    LabeledContent("MIDI Sysex", value: "On")
                    LabeledContent("MIDI Sysex Cable", value: "USB")
                    LabeledContent("MIDI Out Select", value: "USB or All")
                    LabeledContent("MIDI Param Send", value: "NRPN")
                } header: {
                    Text("Connecting a Take 5")
                } footer: {
                    Text("Connect the Take 5's USB port directly to the iPhone or iPad with a data cable. MIDI Param Send = NRPN enables live updates when you turn knobs. MIDI Param Receive is not needed: this app never writes to the synthesizer.")
                }
                Section("Capture") {
                    Stepper("Timeout \(session.timeout.components.seconds) s", value: Binding(get: { Int(session.timeout.components.seconds) }, set: { session.timeout = .seconds($0) }), in: 1...30)
                }
                Section {
                    LabeledContent("Schema version", value: schema.schemaVersion)
                    LabeledContent("Patch parameters", value: "\(patch.count)")
                    ForEach(MappingConfidence.allCases, id: \.self) { c in
                        LabeledContent { Text("\(patch.filter { $0.confidence == c }.count)").mono() } label: {
                            HStack { ConfidenceMark(confidence: c); Text(c.label) }
                        }
                    }
                    LabeledContent("Global parameters", value: "\(schema.parameters.filter { $0.scope == .global }.count)")
                    LabeledContent("Performance controls", value: "\(schema.parameters.filter { $0.scope == .transient }.count)")
                    NavigationLink("Mapping assistant") { MappingAssistantView() }
                } header: {
                    Text("Parameter mapping")
                } footer: {
                    Text("No mapping is hardware-verified yet. Fixture-supported mappings agree with Sequential's factory presets and other evidence; documented candidates are inferred.")
                }
                Section("Start") {
                    Button("Show welcome screen") { model.hasChosenStart = false }
                }
            }
            .navigationTitle("Settings")
        }
    }
}

/// Guides one-parameter-at-a-time verification on real hardware and exports what it recorded.
struct MappingAssistantView: View {
    struct Record: Codable, Identifiable {
        var id: String { parameter + "@" + date.formatted(.iso8601) }
        let parameter: String
        let date: Date
        let expectedOffsets: [Int]
        let changedOffsets: [Int]
        let nrpnMessages: [String]
        let baselineSysexBase64: String
        let afterSysexBase64: String
        /// The change touched only the expected bytes. A small change to a two-byte value may touch only one of them.
        /// Never true when no offset is expected or nothing changed.
        var matches: Bool { !expectedOffsets.isEmpty && !changedOffsets.isEmpty && Set(expectedOffsets).isSuperset(of: changedOffsets) }
    }

    @Environment(AppModel.self) private var model
    @State private var parameterID = "filter.cutoff"
    @State private var baseline: CapturedPatch?
    @State private var baselineLogID = 0
    @State private var records: [Record] = []
    @State private var error: String?

    private var parameters: [ParameterDefinition] { ParameterSchema.bundled.patchParameters }

    var body: some View {
        let s = model.session
        List {
            Section {
                Text("1. Load an initialized patch on the Take 5. 2. Pick a parameter. 3. Capture a baseline. 4. Change only that parameter on the Take 5. 5. Capture again. Repeat at minimum, middle and maximum.")
                    .font(.callout)
                if s.isSimulated { Text("Connected to the simulator: results are not hardware evidence.").font(.caption).foregroundStyle(Theme.candidate) }
            }
            Section("Parameter") {
                Picker("Parameter", selection: $parameterID) { ForEach(parameters) { Text($0.name).tag($0.id) } }
                if let p = parameters.first(where: { $0.id == parameterID }) {
                    LabeledContent("Expected offsets", value: p.storage.offsets.map(String.init).joined(separator: ", ").ifEmpty("unknown"))
                    LabeledContent("NRPN", value: p.nrpn.map(String.init) ?? "none")
                }
            }
            Section("Steps") {
                Button(baseline == nil ? "Capture baseline" : "Recapture baseline") {
                    Task {
                        do {
                            baseline = try await s.captureEditBuffer()
                            baselineLogID = s.log.last?.id ?? 0
                        } catch { self.error = error.localizedDescription }
                    }
                }
                .disabled(!s.connection.isConnected)
                Button("Capture after change") {
                    Task { await captureAfter() }
                }
                .disabled(baseline == nil || !s.connection.isConnected)
                if let error { Text(error).foregroundStyle(Theme.error).font(.caption) }
            }
            Section("Results") {
                if records.isEmpty { Text("None yet").foregroundStyle(.secondary) }
                ForEach(records) { r in
                    VStack(alignment: .leading, spacing: 2) {
                        HStack {
                            Text(r.parameter).font(.subheadline.monospaced())
                            Spacer()
                            Image(systemName: r.matches ? "checkmark.circle" : "questionmark.circle").foregroundStyle(r.matches ? Theme.fixture : Theme.candidate)
                        }
                        Text("Changed: \(r.changedOffsets.map(String.init).joined(separator: ", ").ifEmpty("nothing"))").font(.caption.monospaced())
                        ForEach(r.nrpnMessages, id: \.self) { Text($0).font(.caption2).foregroundStyle(.secondary) }
                    }
                }
                if !records.isEmpty, let data = bundle() {
                    ShareLink(item: ExportFile(name: "take5-mapping-bundle.json", data: data), preview: SharePreview("Mapping bundle")) {
                        Label("Export diagnostic bundle", systemImage: "square.and.arrow.up")
                    }
                }
            }
        }
        .navigationTitle("Mapping assistant")
    }

    private func captureAfter() async {
        guard let baseline else { return }
        let s = model.session
        do {
            let after = try await s.captureEditBuffer()
            let diff = ByteDiff.compare(Array(baseline.patch.dump.program), Array(after.patch.dump.program)).map(\.offset)
            let nrpn = s.log.filter { $0.id > baselineLogID && $0.kind == .nrpn }.map(\.summary)
            let p = parameters.first { $0.id == parameterID }
            records.insert(Record(parameter: parameterID, date: Date(), expectedOffsets: p?.storage.offsets ?? [], changedOffsets: diff, nrpnMessages: nrpn,
                                  baselineSysexBase64: Data(baseline.patch.dump.message).base64EncodedString(),
                                  afterSysexBase64: Data(after.patch.dump.message).base64EncodedString()), at: 0)
            self.baseline = after
            baselineLogID = s.log.last?.id ?? 0
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func bundle() -> Data? {
        struct Bundle: Codable {
            let schemaVersion: String
            let transport: String
            let identity: String?
            let records: [Record]
        }
        let s = model.session
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        return try? encoder.encode(Bundle(schemaVersion: s.schema.schemaVersion, transport: s.transport?.kind.rawValue ?? "none",
                                          identity: s.identity.map { Hex.string($0.bytes) }, records: records))
    }
}

extension String {
    func ifEmpty(_ fallback: String) -> String { isEmpty ? fallback : self }
}
