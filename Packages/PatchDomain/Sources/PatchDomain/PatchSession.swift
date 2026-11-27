import Foundation
import MIDITransport
import Observation
import Take5Core

/// A patch with where and when it was obtained.
public struct CapturedPatch: Sendable, Hashable, Identifiable {
    public let id = UUID()
    public let patch: Patch
    public let origin: CaptureOrigin
    public let capturedAt: Date
    public let firmware: String?
    public let sourceFile: String?

    public init(patch: Patch, origin: CaptureOrigin, capturedAt: Date = Date(), firmware: String? = nil, sourceFile: String? = nil) {
        self.patch = patch
        self.origin = origin
        self.capturedAt = capturedAt
        self.firmware = firmware
        self.sourceFile = sourceFile
    }

    public func exportContext(displayName: String? = nil) -> ExportContext {
        ExportContext(displayName: displayName, origin: origin, capturedAt: capturedAt, firmware: firmware, sourceFile: sourceFile)
    }
}

/// A parameter change received over MIDI since the last capture.
public struct LiveChange: Sendable, Hashable, Identifiable {
    public let definition: ParameterDefinition
    public let nrpnValue: Int
    /// The equivalent stored value, when the NRPN and stored ranges match. nil when the scaling is not established.
    public let storedRaw: Int?
    public let receivedAt: Date
    public var id: String { definition.id }

    public init(definition: ParameterDefinition, nrpnValue: Int, storedRaw: Int?, receivedAt: Date) {
        self.definition = definition
        self.nrpnValue = nrpnValue
        self.storedRaw = storedRaw
        self.receivedAt = receivedAt
    }

    public var formatted: String {
        if let storedRaw { return ValueFormatter.format(storedRaw, definition) }
        return "NRPN \(nrpnValue)"
    }
}

/// The last captured patch plus changes received since. The captured dump is never modified.
public struct LiveState: Sendable {
    public let base: CapturedPatch
    public private(set) var changes: [String: LiveChange] = [:]

    public init(base: CapturedPatch) { self.base = base }

    public mutating func apply(_ change: LiveChange) { changes[change.definition.id] = change }

    public func currentRaw(_ id: String) -> Int? { changes[id]?.storedRaw ?? base.patch.raw(id) }

    /// A separate patch with the stored-scale changes applied. Changes with unknown scaling are reported, not applied.
    public var inferredPatch: Patch {
        var bytes = Array(base.patch.dump.program)
        for change in changes.values {
            guard let raw = change.storedRaw else { continue }
            let o = change.definition.storage.offsets
            // A short dump can lack the bytes a change targets; leave those out rather than invent them.
            guard o.allSatisfy(bytes.indices.contains) else { continue }
            switch change.definition.storage.encoding {
            case .u8: bytes[o[0]] = UInt8(clamping: raw)
            case .u16le:
                bytes[o[0]] = UInt8(raw & 0xFF)
                bytes[o[1]] = UInt8((raw >> 8) & 0xFF)
            default: break
            }
        }
        let message = ProgramDump.encode(program: bytes, origin: .editBuffer)
        return Patch(dump: try! ProgramDump(bytes: message))
    }

    public var unappliedChanges: [LiveChange] { changes.values.filter { $0.storedRaw == nil }.sorted { $0.id < $1.id } }

    public var exportContext: ExportContext {
        let comparison = PatchComparison(base.patch, inferredPatch)
        let unapplied = unappliedChanges.map {
            ParameterChange(id: $0.id, name: $0.definition.name, section: $0.definition.section,
                            old: base.patch.value($0.id)?.formatted ?? "unavailable", new: $0.formatted + " (scale not established; not applied)",
                            oldRaw: base.patch.raw($0.id), newRaw: nil, delta: nil, confidence: $0.definition.confidence)
        }
        return ExportContext(origin: .inferredLiveState, capturedAt: base.capturedAt, firmware: base.firmware, sourceFile: base.sourceFile,
                             liveChanges: comparison.changes + unapplied, basedOn: base.origin)
    }
}

public struct LogEntry: Sendable, Identifiable, Hashable {
    public enum Direction: String, Sendable { case incoming = "In", outgoing = "Out", info = "Info", error = "Error" }
    public enum Kind: String, Sendable, CaseIterable { case sysex = "SysEx", nrpn = "NRPN", cc = "CC", note = "Note", pressure = "Pressure", bend = "Bend", program = "Program", system = "System", status = "Status" }

    public let id: Int
    public let timestamp: Date
    public let direction: Direction
    public let kind: Kind
    public let summary: String
    public let bytes: [UInt8]
    public let source: String?
}

@MainActor
@Observable
public final class PatchSession {
    public enum ConnectionState: Equatable, Sendable {
        case disconnected
        case connected(source: MIDIEndpoint, destination: MIDIEndpoint)
        case lost(String)

        public var isConnected: Bool { if case .connected = self { true } else { false } }
    }

    public enum CaptureError: Error, Equatable, LocalizedError {
        case busy
        case notConnected
        case timedOut(Duration)
        case cancelled
        case connectionLost
        case malformed(String)

        public var errorDescription: String? {
            switch self {
            case .busy: "A capture is already in progress."
            case .notConnected: "Connect to a Take 5 first."
            case .timedOut(let d): "No edit buffer arrived within \(d.components.seconds) seconds. Check that MIDI SysEx is on and the SysEx cable is set to USB."
            case .cancelled: "Capture cancelled."
            case .connectionLost: "The connection was lost during capture."
            case .malformed(let reason): "The Take 5 sent a malformed response: \(reason)."
            }
        }
    }

    public private(set) var transport: (any MIDITransport)?
    public private(set) var connection: ConnectionState = .disconnected
    public private(set) var sources: [MIDIEndpoint] = []
    public private(set) var destinations: [MIDIEndpoint] = []
    public private(set) var identity: IdentityReply?
    public private(set) var isCapturing = false
    public private(set) var lastError: String?
    public private(set) var current: CapturedPatch?
    public private(set) var live: LiveState?
    /// Why the current patch may no longer match the hardware.
    public private(set) var staleReason: String?
    public private(set) var log: [LogEntry] = []
    public private(set) var unknownNRPNs: [Int: Int] = [:]
    public var logPaused = false
    public var timeout: Duration = .seconds(5)
    public let schema: ParameterSchema

    /// The capture being waited for. Replies whose first packet arrived before `requestedAt` belong to an earlier request.
    private var pending: (id: UUID, continuation: CheckedContinuation<CapturedPatch, Error>, requestedAt: Date)?
    /// Send times of edit-buffer requests not yet answered. Replies carry no request ID but arrive in request order,
    /// so a reply that arrives while an earlier request is outstanding answers that earlier one (for example a
    /// capture that was cancelled). Requests older than `timeout` count as lost.
    private var unansweredRequests: [Date] = []
    private var eventTask: Task<Void, Never>?
    private var nrpn = NRPNParser()
    private var nextLogID = 0
    private let logLimit = 2000

    public init(schema: ParameterSchema = .bundled) { self.schema = schema }

    public var isSimulated: Bool { transport?.kind == .simulated }

    // MARK: Transport

    public func attach(_ transport: any MIDITransport) async {
        await detach()
        self.transport = transport
        eventTask = Task { [weak self] in
            for await event in transport.events {
                guard let self else { return }
                self.handle(event)
            }
        }
        await refreshEndpoints()
        record(.info, .status, "Using \(transport.kind == .simulated ? "simulated Take 5" : "Core MIDI")")
    }

    public func detach() async {
        await disconnect()
        eventTask?.cancel()
        eventTask = nil
        transport = nil
        sources = []
        destinations = []
    }

    public func refreshEndpoints() async {
        guard let transport else { return }
        sources = await transport.sources()
        destinations = await transport.destinations()
    }

    public func connect(source: MIDIEndpoint, destination: MIDIEndpoint) async throws {
        guard let transport else { throw TransportError.notConnected }
        do {
            try await transport.connect(source: source.id, destination: destination.id)
        } catch {
            lastError = error.localizedDescription
            record(.error, .status, "Connect failed: \(error.localizedDescription)")
            throw error
        }
        connection = .connected(source: source, destination: destination)
        lastError = nil
        nrpn.reset()
        record(.info, .status, "Connected: in \(source.name), out \(destination.name)")
        // Identity is diagnostic only; failure must not block manual use.
        Task { await requestIdentity() }
    }

    /// Picks the endpoints named Take 5 (or the simulator) when there is exactly one obvious choice.
    public func connectAutomatically() async throws {
        await refreshEndpoints()
        let src = sources.first { $0.looksLikeTake5 } ?? (sources.count == 1 ? sources.first : nil)
        let dst = destinations.first { $0.looksLikeTake5 } ?? (destinations.count == 1 ? destinations.first : nil)
        guard let src, let dst else { throw TransportError.endpointNotFound }
        try await connect(source: src, destination: dst)
    }

    public func disconnect() async {
        await transport?.disconnect()
        if connection.isConnected { record(.info, .status, "Disconnected") }
        connection = .disconnected
        identity = nil
        unansweredRequests.removeAll()
        fail(.connectionLost)
        invalidateLive("Disconnected from the Take 5.")
    }

    public func requestIdentity() async {
        guard let transport, connection.isConnected else { return }
        do {
            try await transport.send(.identity)
        } catch {
            record(.error, .status, "Identity request failed: \(error.localizedDescription)")
        }
    }

    // MARK: Capture

    /// Requests the edit buffer and waits for the matching response from the connected source.
    @discardableResult
    public func captureEditBuffer() async throws -> CapturedPatch {
        guard let transport, connection.isConnected else { throw CaptureError.notConnected }
        guard pending == nil else { throw CaptureError.busy }
        isCapturing = true
        defer { isCapturing = false }
        let id = UUID()
        let timeout = self.timeout
        let result = try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<CapturedPatch, Error>) in
                // Registered before the request goes out, so a fast reply cannot be missed.
                pending = (id, continuation, Date())
                // The deadline runs from registration, not from when `send` returns.
                Task {
                    try? await Task.sleep(for: timeout)
                    self.fail(id: id, CaptureError.timedOut(timeout))
                }
                Task {
                    do {
                        self.unansweredRequests.append(Date())
                        try await transport.send(.editBuffer)
                    } catch {
                        self.unansweredRequests.removeLast()
                        self.fail(id: id, error)
                    }
                }
            }
        } onCancel: {
            Task { @MainActor in self.fail(id: id, CaptureError.cancelled) }
        }
        setCurrent(result, live: true)
        return result
    }

    public func cancelCapture() { fail(.cancelled) }

    private func fail(_ error: CaptureError) {
        guard let p = pending else { return }
        fail(id: p.id, error)
    }

    private func fail(id: UUID, _ error: Error) {
        guard let p = pending, p.id == id else { return }
        pending = nil
        let message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        lastError = message
        record(.error, .status, "Capture failed: \(message)")
        p.continuation.resume(throwing: error)
    }

    /// Shows a patch that did not come from the connected hardware, such as an imported file. Sends nothing.
    /// Knob changes are not tracked for it, because the Take 5's edit buffer may hold something else.
    public func show(_ captured: CapturedPatch) {
        setCurrent(captured, live: false)
    }

    /// Live state exists only for a patch captured from the connected Take 5 and is dropped as soon as the
    /// edit buffer may no longer match it.
    private func setCurrent(_ captured: CapturedPatch, live tracksLive: Bool) {
        current = captured
        live = tracksLive ? LiveState(base: captured) : nil
        staleReason = nil
    }

    private func invalidateLive(_ reason: String) {
        guard live != nil else { return }
        live = nil
        staleReason = reason
    }

    // MARK: Incoming

    private func handle(_ event: TransportEvent) {
        switch event {
        case .received(let message):
            handle(message)
        case .sent(let request, _, let at):
            record(.outgoing, .sysex, request.label, bytes: request.bytes, at: at)
        case .endpointsChanged:
            Task { await refreshEndpoints() }
        case .connectionLost(let reason):
            connection = .lost(reason)
            identity = nil
            unansweredRequests.removeAll()
            record(.error, .status, reason)
            fail(.connectionLost)
            invalidateLive("Connection lost; the patch on the Take 5 may have changed.")
        case .error(let message):
            record(.error, .status, message)
        }
    }

    private var selectedSource: MIDIEndpoint? {
        if case .connected(let s, _) = connection { s } else { nil }
    }

    private func handle(_ m: ReceivedMessage) {
        let fromSelected = m.source == selectedSource?.id
        let sourceName = (sources.first { $0.id == m.source })?.name ?? "source \(m.source)"
        switch m.event {
        case .sysex(let bytes):
            let sysex = SysExMessage(bytes: bytes)
            record(.incoming, .sysex, "\(sysex.classification.label), \(bytes.count) bytes", bytes: bytes, source: sourceName, at: m.timestamp)
            guard fromSelected else {
                if sysex.classification.isProgramData { record(.info, .status, "Ignored program data from \(sourceName): not the selected input.") }
                return
            }
            switch sysex.classification {
            case .identityReply(let reply):
                identity = reply
            case .editBuffer:
                unansweredRequests.removeAll { m.timestamp.timeIntervalSince($0) > timeout.seconds }
                let answersEarlierRequest = unansweredRequests.count > 1
                if !unansweredRequests.isEmpty { unansweredRequests.removeFirst() }
                guard let p = pending, !answersEarlierRequest else {
                    record(.info, .status, "Ignored an edit buffer that answers an earlier or cancelled request, or none (late or duplicate).")
                    return
                }
                pending = nil
                do {
                    let dump = try ProgramDump(message: sysex)
                    for warning in dump.warnings { record(.error, .status, "Decoder: \(warning)") }
                    let origin: CaptureOrigin = transport?.kind == .simulated ? .simulatedEditBuffer : .hardwareEditBuffer
                    p.continuation.resume(returning: CapturedPatch(patch: Patch(dump: dump, schema: schema), origin: origin,
                                                                   capturedAt: m.timestamp, firmware: identity?.versionText))
                } catch {
                    p.continuation.resume(throwing: CaptureError.malformed("\(error)"))
                }
            case .missingTerminator, .truncated, .invalidPayloadByte, .oversized:
                // Leftovers of an earlier, interrupted transfer must not fail the current request.
                if let p = pending, m.startedAt >= p.requestedAt {
                    pending = nil
                    p.continuation.resume(throwing: CaptureError.malformed(sysex.classification.label))
                }
            default:
                break
            }
        case .channel(let msg):
            handle(msg, source: m.source, group: m.group, sourceName: sourceName, fromSelected: fromSelected, at: m.timestamp)
        case .system(let status, let data):
            // Timing clock and active sensing would flood the log.
            if status != 0xF8 && status != 0xFE { record(.incoming, .system, String(format: "System %02X", status), bytes: [status] + data, source: sourceName, at: m.timestamp) }
        }
    }

    private func handle(_ msg: ChannelMessage, source: Int32, group: UInt8, sourceName: String, fromSelected: Bool, at: Date) {
        let kind: LogEntry.Kind = switch msg {
        case .noteOn, .noteOff: .note
        case .polyPressure, .channelPressure: .pressure
        case .pitchBend: .bend
        case .programChange: .program
        case .controlChange: .cc
        }
        if case .controlChange(let ch, let cc, let value) = msg {
            let key = NRPNParser.Key(source: source, group: group, channel: ch)
            if [99, 98, 6, 38, 96, 97, 100, 101].contains(cc) {
                if let event = nrpn.consume(cc, value, key: key) { handle(event, sourceName: sourceName, fromSelected: fromSelected, at: at) }
                return
            }
            _ = nrpn.consume(cc, value, key: key)
            if cc == 32, fromSelected { invalidateLive("Bank select received; the Take 5 may have loaded another program.") }
        }
        if case .programChange = msg, fromSelected { invalidateLive("Program change received; capture again to see the new patch.") }
        record(.incoming, kind, msg.description, source: sourceName, at: at)
    }

    private func handle(_ e: NRPNParser.Event, sourceName: String, fromSelected: Bool, at: Date) {
        let definition = schema.parameter(nrpn: e.parameter)
        let name = definition?.name ?? "Unknown"
        switch e.kind {
        case .msbOnly:
            // The Take 5 sends MSB then LSB; wait for the LSB before treating the value as complete.
            return
        case .complete, .increment, .decrement:
            break
        }
        guard let definition else {
            unknownNRPNs[e.parameter, default: 0] += 1
            record(.incoming, .nrpn, "NRPN \(e.parameter) (not in schema) = \(e.value.map(String.init) ?? "\(e.kind)")", source: sourceName, at: at)
            return
        }
        var value = e.value
        if value == nil, let live, let currentValue = live.changes[definition.id]?.nrpnValue ?? (definition.nrpnRange == definition.storedRange ? live.base.patch.raw(definition.id) : nil) {
            value = currentValue + (e.kind == .increment ? 1 : -1)
        }
        record(.incoming, .nrpn, "NRPN \(e.parameter) \(name) = \(value.map(String.init) ?? "\(e.kind)")", source: sourceName, at: at)
        guard fromSelected, let value, live != nil else { return }
        switch definition.scope {
        case .patch:
            let stored = definition.nrpnRange != nil && definition.nrpnRange == definition.storedRange && definition.isMapped ? value : nil
            live!.apply(LiveChange(definition: definition, nrpnValue: value, storedRaw: stored, receivedAt: at))
            if staleReason == nil { staleReason = "Changed on the Take 5 since capture." }
        case .global, .transient:
            break
        }
    }

    // MARK: Log

    private func record(_ direction: LogEntry.Direction, _ kind: LogEntry.Kind, _ summary: String, bytes: [UInt8] = [], source: String? = nil, at: Date = Date()) {
        guard !logPaused || direction == .error else { return }
        nextLogID += 1
        log.append(LogEntry(id: nextLogID, timestamp: at, direction: direction, kind: kind, summary: summary, bytes: bytes, source: source))
        if log.count > logLimit { log.removeFirst(log.count - logLimit) }
    }

    public func clearLog() { log.removeAll() }

    public func diagnosticsText() -> String {
        var lines = ["Take 5 Inspector diagnostics", "Generated: \(Date().formatted(.iso8601))",
                     "Transport: \(transport?.kind.rawValue ?? "none")", "Connection: \(connection)",
                     "Identity: \(identity.map { Hex.string($0.bytes) } ?? "none")", "Schema: \(schema.schemaVersion)",
                     "Unknown NRPNs: \(unknownNRPNs.sorted { $0.key < $1.key }.map { "\($0.key)×\($0.value)" }.joined(separator: ", "))", ""]
        for e in log {
            lines.append("\(e.timestamp.formatted(.iso8601))  \(e.direction.rawValue)  \(e.kind.rawValue)  \(e.summary)\(e.source.map { "  [\($0)]" } ?? "")")
            if !e.bytes.isEmpty { lines.append("    " + Hex.string(e.bytes.prefix(64)) + (e.bytes.count > 64 ? " … (\(e.bytes.count) bytes)" : "")) }
        }
        return lines.joined(separator: "\n")
    }
}

extension Duration {
    var seconds: Double { Double(components.seconds) + Double(components.attoseconds) / 1e18 }
}
