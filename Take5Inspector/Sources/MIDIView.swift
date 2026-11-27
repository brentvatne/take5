import MIDITransport
import PatchDomain
import SwiftUI
import Take5Core

struct MIDIView: View {
    @Environment(AppModel.self) private var model
    @State private var source: MIDIEndpoint.ID?
    @State private var destination: MIDIEndpoint.ID?
    @State private var filter: LogEntry.Kind?
    @State private var hexEntry: LogEntry?

    var body: some View {
        let s = model.session
        NavigationStack {
            List {
                Section {
                    HStack {
                        if s.isSimulated { SimulatedChip() }
                        StatusText()
                    }
                    Picker("Input", selection: $source) {
                        Text("None").tag(MIDIEndpoint.ID?.none)
                        ForEach(s.sources) { Text($0.name).tag(Optional($0.id)) }
                    }
                    Picker("Output", selection: $destination) {
                        Text("None").tag(MIDIEndpoint.ID?.none)
                        ForEach(s.destinations) { Text($0.name).tag(Optional($0.id)) }
                    }
                    HStack {
                        Button(s.connection.isConnected ? "Reconnect" : "Connect") { connect() }
                            .disabled(source == nil || destination == nil)
                        Spacer()
                        if s.connection.isConnected {
                            Button("Disconnect", role: .destructive) { Task { await s.disconnect() } }
                        }
                    }
                    .buttonStyle(.borderless)
                    if model.mode == .none {
                        Button("Use Core MIDI") { Task { await model.startHardware() } }
                        Button("Use simulated Take 5") { Task { await model.startDemo() } }
                    }
                } header: {
                    Text("Connection")
                } footer: {
                    Text("Only messages arriving at the selected input are shown. The app cannot see MIDI that passes through the Take 5 to other devices.")
                }
                Section("Identity") {
                    if let id = s.identity {
                        LabeledContent("Device", value: id.isTake5 ? "Sequential Take 5" : "Other device")
                        LabeledContent("Version bytes", value: id.versionBytes.map(String.init).joined(separator: " "))
                        Text(Hex.string(id.bytes)).font(.caption.monospaced()).textSelection(.enabled)
                    } else {
                        Text("No identity reply").foregroundStyle(.secondary)
                    }
                    Button("Request identity") { Task { await s.requestIdentity() } }.disabled(!s.connection.isConnected)
                }
                if let sim = model.simulator { SimulatorPanel(simulator: sim) }
                Section {
                    logControls
                    ForEach(filteredLog.reversed()) { entry in
                        LogRow(entry: entry).contentShape(Rectangle()).onTapGesture { if !entry.bytes.isEmpty { hexEntry = entry } }
                    }
                } header: {
                    Text("Messages")
                }
                if !s.unknownNRPNs.isEmpty {
                    Section("Unknown NRPNs") {
                        ForEach(s.unknownNRPNs.sorted { $0.key < $1.key }, id: \.key) { LabeledContent("NRPN \($0.key)", value: "\($0.value)×") }
                    }
                }
            }
            .navigationTitle("MIDI")
            .sheet(item: $hexEntry) { HexSheet(entry: $0) }
            .task {
                await s.refreshEndpoints()
                if case .connected(let src, let dst) = s.connection { source = src.id; destination = dst.id }
                source = source ?? (s.sources.first { $0.looksLikeTake5 } ?? s.sources.first)?.id
                destination = destination ?? (s.destinations.first { $0.looksLikeTake5 } ?? s.destinations.first)?.id
            }
        }
    }

    private var filteredLog: [LogEntry] { model.session.log.filter { filter == nil || $0.kind == filter } }

    @ViewBuilder
    private var logControls: some View {
        @Bindable var s = model.session
        HStack {
            Toggle(isOn: $s.logPaused) { Image(systemName: s.logPaused ? "play.fill" : "pause.fill") }
                .toggleStyle(.button).accessibilityLabel(s.logPaused ? "Resume" : "Pause")
            Menu {
                Picker("Filter", selection: $filter) {
                    Text("All").tag(LogEntry.Kind?.none)
                    ForEach(LogEntry.Kind.allCases, id: \.self) { Text($0.rawValue).tag(Optional($0)) }
                }
            } label: {
                Label(filter?.rawValue ?? "All", systemImage: "line.3.horizontal.decrease.circle")
            }
            Spacer()
            Button("Clear") { s.clearLog() }
            ShareLink(item: ExportFile(name: "take5-diagnostics.txt", data: Data(s.diagnosticsText().utf8)), preview: SharePreview("Diagnostics")) {
                Image(systemName: "square.and.arrow.up")
            }
            .accessibilityLabel("Export diagnostics")
        }
        .buttonStyle(.borderless)
    }

    private func connect() {
        let s = model.session
        guard let src = s.sources.first(where: { $0.id == source }), let dst = s.destinations.first(where: { $0.id == destination }) else { return }
        Task {
            do { try await s.connect(source: src, destination: dst) } catch { model.message = error.localizedDescription }
        }
    }
}

struct LogRow: View {
    let entry: LogEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                Text(entry.timestamp, format: .dateTime.hour().minute().second().secondFraction(.fractional(3))).font(.caption2.monospaced())
                Text(entry.direction.rawValue).font(.caption2.weight(.semibold))
                    .foregroundStyle(entry.direction == .error ? Theme.error : entry.direction == .outgoing ? Theme.accent : .secondary)
                Text(entry.kind.rawValue).font(.caption2).foregroundStyle(.secondary)
                Spacer()
                if !entry.bytes.isEmpty { Text("\(entry.bytes.count) B").font(.caption2.monospaced()).foregroundStyle(.secondary) }
            }
            Text(entry.summary).font(.footnote)
        }
        .accessibilityElement(children: .combine)
    }
}

struct HexSheet: View {
    let entry: LogEntry

    var body: some View {
        NavigationStack {
            ScrollView([.vertical, .horizontal]) {
                Text(Hex.dump(entry.bytes)).font(.caption2.monospaced()).textSelection(.enabled).padding()
            }
            .navigationTitle(entry.summary)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button { UIPasteboard.general.string = Hex.string(entry.bytes) } label: { Label("Copy hex", systemImage: "doc.on.doc") }
            }
        }
    }
}

/// Development controls for the simulated Take 5.
struct SimulatorPanel: View {
    @Environment(AppModel.self) private var model
    let simulator: SimulatedMIDITransport
    @State private var program = 0
    @State private var behaviour = SimulatedMIDITransport.Behaviour()
    @State private var parameterID = "filter.cutoff"
    @State private var value: Double = 512
    @State private var plugged = true
    private let knobs = ParameterSchema.bundled.patchParameters.filter(SimulatedTake5.canSimulate)

    var body: some View {
        Section {
            Picker("Program", selection: $program) {
                ForEach(Array(SimulatedTake5.syntheticPrograms().enumerated()), id: \.offset) { i, p in Text(Patch(dump: p).name).tag(i) }
            }
            .onChange(of: program) { _, i in Task { await simulator.selectProgram(i) } }
            Picker("Knob", selection: $parameterID) { ForEach(knobs) { Text($0.name).tag($0.id) } }
            if let p = knobs.first(where: { $0.id == parameterID }), let range = p.storedRange {
                HStack {
                    Slider(value: $value, in: Double(range[0])...Double(range[1]), step: 1) { editing in
                        if !editing { Task { await simulator.turn(p, to: Int(value)) } }
                    }
                    Text("\(Int(value))").mono().frame(width: 44, alignment: .trailing)
                }
            }
            Button("Play note 60") { Task { await simulator.play(note: 60, velocity: 100) } }
            Stepper("Latency \(behaviour.latency.components.seconds * 1000 + behaviour.latency.components.attoseconds / 1_000_000_000_000_000) ms",
                    value: Binding(get: { Int(behaviour.latency.components.attoseconds / 1_000_000_000_000_000) + Int(behaviour.latency.components.seconds) * 1000 },
                                   set: { behaviour.latency = .milliseconds($0) }), in: 0...6000, step: 250)
            Stepper("Packets per callback \(behaviour.packetsPerFragment)", value: $behaviour.packetsPerFragment, in: 1...1000, step: behaviour.packetsPerFragment < 10 ? 1 : 32)
            Toggle("Drop responses (timeout)", isOn: $behaviour.dropResponses)
            Toggle("Truncate responses", isOn: $behaviour.truncateResponses)
            Toggle("Duplicate responses", isOn: $behaviour.duplicateResponses)
            Toggle("Respond from other source", isOn: $behaviour.respondFromOtherSource)
            Toggle("Device plugged in", isOn: $plugged)
                .onChange(of: plugged) { _, on in Task { on ? await simulator.plugIn() : await simulator.unplug() } }
        } header: {
            Text("Simulator")
        } footer: {
            Text("Only knobs whose MIDI and stored ranges match can be simulated, because other scalings are not established.")
        }
        .onChange(of: behaviour) { _, b in Task { await simulator.setBehaviour(b) } }
        .task { behaviour = await simulator.behaviour }
    }
}
