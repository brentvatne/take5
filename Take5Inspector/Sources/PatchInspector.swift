import PatchDomain
import SwiftUI
import Take5Core

/// Shows one patch. Used for the current capture and for saved snapshots, so every source gets the same view.
struct PatchInspector: View {
    enum Mode: String, CaseIterable { case overview = "Overview", all = "All Parameters" }

    let captured: CapturedPatch
    var live: LiveState?
    @State private var mode: Mode = .overview
    @State private var query = ""

    private var patch: Patch { captured.patch }

    var body: some View {
        List {
            Section {
                Picker("View", selection: $mode) {
                    ForEach(Mode.allCases, id: \.self) { Text($0.rawValue) }
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
            if !query.isEmpty {
                searchResults
            } else if mode == .overview {
                overview
            } else {
                allParameters
            }
        }
        .listStyle(.insetGrouped)
        .searchable(text: $query, prompt: "Search parameters")
    }

    private func value(_ id: String) -> ParameterValue? { patch.value(id) }

    @ViewBuilder
    private func row(_ id: String, _ label: String? = nil) -> some View {
        if let v = value(id) { ParameterRow(value: v, label: label, live: live?.changes[id]) }
    }

    // MARK: Overview

    @ViewBuilder
    private var overview: some View {
        Section("Oscillators") {
            row("osc1.octave"); row("osc1.shape"); row("osc1.fine")
            row("osc2.octave"); row("osc2.shape"); row("osc2.fine")
            row("osc.sync"); row("osc.fm"); row("osc2.filterBypass")
        }
        Section("Mixer") { row("mixer.osc1"); row("mixer.osc2"); row("mixer.sub"); row("mixer.noise") }
        Section("Filter") {
            CutoffBar(value: live?.currentRaw("filter.cutoff") ?? patch.raw("filter.cutoff"),
                      confidence: patch.value("filter.cutoff")?.definition.confidence ?? .unknown)
            row("filter.resonance"); row("filter.drive"); row("filter.keyAmount")
        }
        Section("Envelopes") {
            EnvelopeGraph(envelopes: [patch.envelope(1), patch.envelope(2)])
                .frame(height: 120)
                .padding(.vertical, 4)
            row("env.routing"); row("env1.auxDestination"); row("env.repeat")
            row("env1.amount"); row("env1.velocity"); row("env2.amount"); row("env2.velocity")
        }
        Section("LFOs") {
            ForEach(1...2, id: \.self) { n in
                LFOSummary(patch: patch, index: n)
            }
        }
        Section {
            let active = patch.modulationRoutes.filter(\.isActive)
            if active.isEmpty { Text("No active routes").foregroundStyle(.secondary) }
            ForEach(active) { RouteRow(route: $0) }
            NavigationLink("All 16 slots") { ModulationView(patch: patch) }
        } header: {
            Text("Modulation")
        }
        Section {
            row("bend.up"); row("bend.down")
            NavigationLink("Expression inspector") { ExpressionView(patch: patch) }
        } header: {
            Text("Expression")
        }
        Section("Effects") {
            row("fx.on"); row("fx.type"); row("fx.mix"); row("fx.time"); row("fx.misc")
            row("reverb.on"); row("reverb.mix"); row("reverb.decay")
        }
        Section("Arpeggiator and Sequencer") {
            row("arp.on"); row("arp.mode"); row("arp.range"); row("clock.bpm"); row("clock.divide"); row("seq.length")
        }
        Section("Voice") {
            row("unison.on"); row("unison.voices"); row("unison.detune"); row("glide.on"); row("glide.mode")
            row("character.vintage"); row("character.overdrive"); row("program.volume")
        }
    }

    // MARK: All parameters

    private var sections: [(String, [ParameterValue])] {
        var order: [String] = []
        var groups: [String: [ParameterValue]] = [:]
        for v in patch.values {
            if groups[v.definition.section] == nil { order.append(v.definition.section) }
            groups[v.definition.section, default: []].append(v)
        }
        return order.map { ($0, groups[$0]!) }
    }

    @ViewBuilder
    private var allParameters: some View {
        ForEach(sections, id: \.0) { section, values in
            Section(MarkdownExporter.sectionTitle(section)) {
                ForEach(values) { ParameterRow(value: $0, live: live?.changes[$0.id], detailed: true) }
            }
        }
        Section("Unmapped bytes") {
            let schema = ParameterSchema.bundled
            ForEach(schema.regions) { region in
                VStack(alignment: .leading, spacing: 2) {
                    HStack {
                        ConfidenceMark(confidence: region.confidence)
                        Text(region.name)
                        Spacer()
                        Text("\(region.range[0])–\(region.range[1])").mono().foregroundStyle(.secondary)
                    }
                    Text(region.note).font(.caption).foregroundStyle(.secondary)
                }
            }
            Text("\(schema.unclaimedOffsets.count) offsets below \(schema.layout.usedBytes) have no known meaning.")
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private var searchResults: some View {
        let matches = patch.values.filter {
            $0.definition.name.localizedCaseInsensitiveContains(query) || $0.id.localizedCaseInsensitiveContains(query)
                || $0.formatted.localizedCaseInsensitiveContains(query) || "\($0.definition.nrpn ?? -1)" == query
        }
        Section("\(matches.count) matches") {
            ForEach(matches) { ParameterRow(value: $0, live: live?.changes[$0.id], detailed: true) }
        }
    }
}

struct ParameterRow: View {
    let value: ParameterValue
    var label: String?
    var live: LiveChange?
    var detailed = false

    var body: some View {
        NavigationLink {
            ParameterDetail(value: value, live: live)
        } label: {
            HStack(spacing: 8) {
                ConfidenceMark(confidence: value.definition.confidence)
                VStack(alignment: .leading, spacing: 1) {
                    Text(label ?? value.definition.name)
                        .foregroundStyle(value.isNeutral && !detailed ? .secondary : .primary)
                    if detailed {
                        Text(meta).font(.caption2.monospaced()).foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if let live {
                    Text(value.formatted).mono().strikethrough().foregroundStyle(.secondary)
                    Text(live.formatted).mono().foregroundStyle(Theme.accent)
                } else {
                    Text(value.isAvailable ? value.formatted : "— \(value.formatted)")
                        .mono()
                        .foregroundStyle(value.isAvailable ? .primary : .secondary)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var meta: String {
        let d = value.definition
        var parts: [String] = []
        if let raw = value.raw { parts.append("raw \(raw)") }
        if !d.storage.offsets.isEmpty { parts.append("@\(d.storage.offsets.map(String.init).joined(separator: ","))") }
        if let n = d.nrpn { parts.append("NRPN \(n)") }
        return parts.joined(separator: " · ")
    }
}

struct ParameterDetail: View {
    let value: ParameterValue
    var live: LiveChange?

    var body: some View {
        let d = value.definition
        List {
            Section {
                LabeledContent("Value", value: value.formatted)
                LabeledContent("Raw", value: value.raw.map(String.init) ?? "unavailable")
                if let live { LabeledContent("Live (since capture)", value: live.formatted) }
            }
            Section("Mapping") {
                LabeledContent("Confidence") { HStack { ConfidenceMark(confidence: d.confidence); Text(d.confidence.label) } }
                LabeledContent("Byte offsets", value: d.storage.offsets.isEmpty ? "none established" : d.storage.offsets.map(String.init).joined(separator: ", "))
                LabeledContent("Encoding", value: d.storage.encoding.rawValue)
                LabeledContent("Stored range", value: d.storedRange.map { "\($0[0])–\($0[1])" } ?? "unknown")
                LabeledContent("NRPN", value: d.nrpn.map(String.init) ?? "none")
                LabeledContent("NRPN range", value: d.nrpnRange.map { "\($0[0])–\($0[1])" } ?? "–")
                LabeledContent("CC", value: d.cc.map(String.init) ?? "none")
                LabeledContent("Firmware", value: d.firmware)
                LabeledContent("ID", value: d.id).font(.caption.monospaced())
            }
            if let text = d.description { Section("Notes") { Text(text) } }
            if let e = d.display.enum, let def = ParameterSchema.bundled.enums[e] {
                Section("Values") {
                    ForEach(Array(def.labels.enumerated()), id: \.offset) { i, label in
                        HStack {
                            Text("\(i)").mono().frame(width: 32, alignment: .trailing).foregroundStyle(.secondary)
                            Text(label)
                            Spacer()
                            if i == value.raw { Image(systemName: "checkmark").foregroundStyle(Theme.accent) }
                        }
                    }
                    Text(def.note).font(.caption).foregroundStyle(.secondary)
                }
            }
            Section("Sources") { ForEach(d.sources, id: \.self) { Text($0) } }
        }
        .navigationTitle(d.name)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct CutoffBar: View {
    let value: Int?
    let confidence: MappingConfidence

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                ConfidenceMark(confidence: confidence)
                Text("Cutoff")
                Spacer()
                Text(value.map { "\($0)" } ?? "unavailable").font(.title2.monospaced().weight(.semibold))
                Text("/ 1023").mono().foregroundStyle(.secondary)
            }
            if let value {
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.secondary.opacity(0.15))
                        Capsule().fill(Theme.accent).frame(width: g.size.width * CGFloat(value) / 1023)
                    }
                }
                .frame(height: 6)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cutoff \(value.map(String.init) ?? "unavailable") of 1023")
    }
}

struct LFOSummary: View {
    let patch: Patch
    let index: Int

    var body: some View {
        let f = { (id: String) in patch.value("lfo\(index).\(id)")?.formatted ?? "–" }
        let amount = patch.value("lfo\(index).amount")
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("LFO \(index)").font(.subheadline.weight(.semibold))
                Spacer()
                Text("\(f("shape")) → \(f("destination"))").foregroundStyle(amount?.isNeutral == true ? .secondary : .primary)
            }
            HStack(spacing: 12) {
                Text("Freq \(f("frequency"))")
                Text("Amt \(f("amount"))")
                Text("Sync \(f("sync"))")
                Text("Slew \(f("slew"))")
            }
            .font(.caption.monospaced())
            .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

struct RouteRow: View {
    let route: ModulationRoute

    var body: some View {
        HStack {
            Text("\(route.slot)").mono().foregroundStyle(.secondary).frame(width: 22, alignment: .trailing)
            Text(route.sourceName()).lineLimit(1)
            Image(systemName: "arrow.right").font(.caption).foregroundStyle(.secondary)
            Text(route.destinationName()).lineLimit(1)
            Spacer()
            Text(route.amount.map { $0 > 0 ? "+\($0)" : "\($0)" } ?? "–").mono()
        }
        .foregroundStyle(route.isActive ? .primary : .secondary)
        .accessibilityElement(children: .combine)
    }
}
