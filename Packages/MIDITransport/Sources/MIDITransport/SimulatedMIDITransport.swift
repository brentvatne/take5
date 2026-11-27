import Foundation
import Take5Core

/// A Take 5 that answers read-only requests from program fixtures. Pure state; `SimulatedMIDITransport` drives it.
public struct SimulatedTake5: Sendable {
    public var programs: [ProgramDump]
    public var selected: Int
    /// The edit buffer: starts as the selected program and takes simulated knob changes.
    public private(set) var editBuffer: [UInt8]
    public var channel: UInt8 = 0
    /// Identity reply bytes after F0 7E. The version bytes are placeholders, not a real firmware release.
    public var identityBody: [UInt8] = [0x7F, 0x06, 0x02, 0x01, 0x35, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]

    public init(programs: [ProgramDump], selected: Int = 0) {
        precondition(!programs.isEmpty, "The simulator needs at least one program")
        self.programs = programs
        self.selected = min(selected, programs.count - 1)
        editBuffer = Array(programs[self.selected].program)
    }

    public mutating func select(_ index: Int) {
        selected = min(max(index, 0), programs.count - 1)
        editBuffer = Array(programs[selected].program)
    }

    /// The response a Take 5 would send, or nil for requests it ignores.
    public func respond(to request: ReadOnlyRequest) -> [UInt8]? {
        switch request {
        case .identity:
            return [0xF0, 0x7E] + identityBody + [0xF7]
        case .editBuffer:
            // The fixture's packed payload is reused under the edit-buffer header (type 03, no address).
            if editBuffer == Array(programs[selected].program) { return programs[selected].asEditBufferMessage }
            return ProgramDump.encode(program: editBuffer, origin: .editBuffer)
        case .storedProgram(let bank, let program):
            return programs.first { $0.origin == .storedProgram(bank: bank, program: program) }?.message
        case .globals:
            return nil
        }
    }

    /// Applies a knob change to the edit buffer and returns the NRPN control changes the hardware would send.
    /// Only parameters whose NRPN and stored ranges match can be simulated; for others the scaling is unknown.
    public mutating func turn(_ parameter: ParameterDefinition, to raw: Int) -> [[UInt8]] {
        guard Self.canSimulate(parameter) else { return [] }
        let offsets = parameter.storage.offsets
        switch parameter.storage.encoding {
        case .u8: editBuffer[offsets[0]] = UInt8(clamping: raw)
        case .u16le:
            editBuffer[offsets[0]] = UInt8(raw & 0xFF)
            editBuffer[offsets[1]] = UInt8((raw >> 8) & 0xFF)
        default: return []
        }
        return NRPNParser.messages(parameter: parameter.nrpn!, value: raw, channel: channel)
    }

    public static func canSimulate(_ p: ParameterDefinition) -> Bool {
        p.scope == .patch && p.nrpn != nil && p.nrpnRange != nil && p.nrpnRange == p.storedRange && [.u8, .u16le].contains(p.storage.encoding)
    }
}

/// Simulated transport with the same interface as `CoreMIDITransport`. Responses travel as UMP packets through
/// the same `UMPAssembler` the hardware path uses, split into configurable fragments.
public actor SimulatedMIDITransport: MIDITransport {
    public struct Behaviour: Sendable, Equatable {
        public var latency: Duration = .milliseconds(40)
        /// UMP SysEx7 packets per simulated callback.
        public var packetsPerFragment = 64
        public var dropResponses = false
        public var truncateResponses = false
        public var duplicateResponses = false
        /// Sends responses from a second source instead of the connected one.
        public var respondFromOtherSource = false
        /// Inserts a timing clock packet between SysEx fragments.
        public var interleaveRealtime = true

        public init() {}

        public static let immediate: Behaviour = {
            var b = Behaviour()
            b.latency = .zero
            return b
        }()
    }

    public nonisolated let kind = TransportKind.simulated
    public nonisolated let events: AsyncStream<TransportEvent>
    private let continuation: AsyncStream<TransportEvent>.Continuation

    public static let source = MIDIEndpoint(id: 0x7A_0001, name: "Simulated Take 5", manufacturer: "Take 5 Inspector", isSimulated: true)
    public static let destination = MIDIEndpoint(id: 0x7A_0002, name: "Simulated Take 5", manufacturer: "Take 5 Inspector", isSimulated: true)
    public static let otherSource = MIDIEndpoint(id: 0x7A_0003, name: "Simulated Other Device", manufacturer: "Take 5 Inspector", isSimulated: true)

    public private(set) var device: SimulatedTake5
    public var behaviour: Behaviour
    public private(set) var isPresent = true
    private var connected = false
    private var assembler = UMPAssembler()
    private var lastReply: Task<Void, Never>?
    /// Every request received, for tests.
    public private(set) var receivedRequests: [ReadOnlyRequest] = []

    public init(device: SimulatedTake5, behaviour: Behaviour = Behaviour()) {
        self.device = device
        self.behaviour = behaviour
        (events, continuation) = AsyncStream.makeStream(bufferingPolicy: .unbounded)
    }

    public func setBehaviour(_ b: Behaviour) { behaviour = b }

    public func sources() async -> [MIDIEndpoint] { isPresent ? [Self.source, Self.otherSource] : [] }
    public func destinations() async -> [MIDIEndpoint] { isPresent ? [Self.destination] : [] }

    public func connect(source: Int32, destination: Int32) async throws {
        guard isPresent, source == Self.source.id || source == Self.otherSource.id, destination == Self.destination.id else {
            throw TransportError.endpointNotFound
        }
        connected = true
    }

    public func disconnect() async {
        connected = false
        _ = assembler.reset()
    }

    public func send(_ request: ReadOnlyRequest) async throws {
        guard OutboundPolicy.permits(request.bytes) else { throw TransportError.blockedByPolicy }
        guard connected, isPresent else { throw TransportError.notConnected }
        receivedRequests.append(request)
        continuation.yield(.sent(request, destination: Self.destination.id, at: Date()))
        guard !behaviour.dropResponses, var response = device.respond(to: request) else { return }
        if behaviour.truncateResponses { response = Array(response.prefix(response.count / 2)) }
        // Like the hardware, answer requests one at a time in the order they arrived.
        let previous = lastReply
        let latency = behaviour.latency, duplicate = behaviour.duplicateResponses
        let reply = Task {
            await previous?.value
            if latency > .zero { try? await Task.sleep(for: latency) }
            await self.deliver(sysex: response)
            if duplicate { await self.deliver(sysex: response) }
        }
        lastReply = reply
        await reply.value
    }

    /// Emits one response in fragments. It has no suspension points, so responses to concurrent requests
    /// never interleave their SysEx packets, just as one hardware output port would not.
    private func deliver(sysex: [UInt8]) {
        let from = behaviour.respondFromOtherSource ? Self.otherSource.id : Self.source.id
        var packets = UMP.sysex7Packets(sysex)
        if behaviour.truncateResponses, sysex.last != 0xF7 {
            // A cut-off transfer never sends its end packet.
            packets.removeLast()
        }
        let size = max(1, behaviour.packetsPerFragment)
        for start in stride(from: 0, to: packets.count, by: size) {
            guard connected, isPresent else { return }
            var words = packets[start..<min(start + size, packets.count)].flatMap { $0 }
            if behaviour.interleaveRealtime { words += UMP.system(0xF8) }
            emit(words, from: from)
        }
    }

    private func emit(_ words: [UInt32], from source: Int32) {
        let now = Date()
        for out in assembler.consume(words, at: now) {
            continuation.yield(.received(ReceivedMessage(source: source, out, completedAt: now)))
        }
    }

    // MARK: Simulator controls

    public func selectProgram(_ index: Int) {
        device.select(index)
        let bank = UInt8(index / 16 % 16), program = UInt8(index % 16)
        emit(UMP.channelVoice([0xB0 | device.channel, 32, bank]) + UMP.channelVoice([0xC0 | device.channel, program]), from: Self.source.id)
    }

    /// Simulates turning a front-panel control; returns false when the parameter cannot be simulated.
    @discardableResult
    public func turn(_ parameter: ParameterDefinition, to raw: Int) -> Bool {
        let messages = device.turn(parameter, to: raw)
        guard !messages.isEmpty else { return false }
        if connected { emit(messages.flatMap { UMP.channelVoice($0) }, from: Self.source.id) }
        return true
    }

    /// Sends any NRPN, including numbers the schema does not define, without changing the edit buffer.
    public func sendNRPN(parameter: Int, value: Int) {
        guard connected else { return }
        emit(NRPNParser.messages(parameter: parameter, value: value, channel: device.channel).flatMap { UMP.channelVoice($0) }, from: Self.source.id)
    }

    public func play(note: UInt8, velocity: UInt8) {
        guard connected else { return }
        emit(UMP.channelVoice([0x90 | device.channel, note, velocity]), from: Self.source.id)
    }

    public func unplug() {
        isPresent = false
        connected = false
        _ = assembler.reset()
        continuation.yield(.connectionLost("Simulated Take 5 unplugged."))
        continuation.yield(.endpointsChanged)
    }

    public func plugIn() {
        isPresent = true
        continuation.yield(.endpointsChanged)
    }
}

extension SimulatedTake5 {
    /// Synthetic programs written for this project and safe to redistribute.
    public static func syntheticPrograms() -> [ProgramDump] {
        guard let url = Bundle.module.url(forResource: "synthetic-bank", withExtension: "syx"),
              let data = try? Data(contentsOf: url) else { return [] }
        return SysExParser.parse(data).messages.compactMap { try? ProgramDump(message: $0) }
    }
}
