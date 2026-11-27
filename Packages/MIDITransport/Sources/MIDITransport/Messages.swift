import Foundation
import Take5Core

public struct MIDIEndpoint: Sendable, Hashable, Identifiable, Codable {
    /// Core MIDI unique ID, or a fixed value for the simulator.
    public let id: Int32
    public let name: String
    public let manufacturer: String?
    public let isSimulated: Bool

    public init(id: Int32, name: String, manufacturer: String? = nil, isSimulated: Bool = false) {
        self.id = id
        self.name = name
        self.manufacturer = manufacturer
        self.isSimulated = isSimulated
    }

    /// Heuristic for preselecting endpoints. The user can always choose another.
    public var looksLikeTake5: Bool { name.localizedCaseInsensitiveContains("take 5") || name.localizedCaseInsensitiveContains("take5") }
}

public enum ChannelMessage: Sendable, Hashable {
    case noteOff(channel: UInt8, note: UInt8, velocity: UInt8)
    case noteOn(channel: UInt8, note: UInt8, velocity: UInt8)
    case polyPressure(channel: UInt8, note: UInt8, pressure: UInt8)
    case controlChange(channel: UInt8, controller: UInt8, value: UInt8)
    case programChange(channel: UInt8, program: UInt8)
    case channelPressure(channel: UInt8, pressure: UInt8)
    /// 14-bit value; 8192 is centre.
    case pitchBend(channel: UInt8, value: UInt16)

    init?(status: UInt8, data1: UInt8, data2: UInt8) {
        let ch = status & 0x0F
        switch status & 0xF0 {
        case 0x80: self = .noteOff(channel: ch, note: data1, velocity: data2)
        case 0x90: self = data2 == 0 ? .noteOff(channel: ch, note: data1, velocity: 0) : .noteOn(channel: ch, note: data1, velocity: data2)
        case 0xA0: self = .polyPressure(channel: ch, note: data1, pressure: data2)
        case 0xB0: self = .controlChange(channel: ch, controller: data1, value: data2)
        case 0xC0: self = .programChange(channel: ch, program: data1)
        case 0xD0: self = .channelPressure(channel: ch, pressure: data1)
        case 0xE0: self = .pitchBend(channel: ch, value: UInt16(data1) | UInt16(data2) << 7)
        default: return nil
        }
    }

    public var channel: UInt8 {
        switch self {
        case .noteOff(let c, _, _), .noteOn(let c, _, _), .polyPressure(let c, _, _), .controlChange(let c, _, _),
             .programChange(let c, _), .channelPressure(let c, _), .pitchBend(let c, _): c
        }
    }

    public var description: String {
        switch self {
        case .noteOff(let c, let n, let v): "Ch \(c + 1) Note Off \(n) vel \(v)"
        case .noteOn(let c, let n, let v): "Ch \(c + 1) Note On \(n) vel \(v)"
        case .polyPressure(let c, let n, let p): "Ch \(c + 1) Poly Pressure \(n) = \(p)"
        case .controlChange(let c, let cc, let v): "Ch \(c + 1) CC \(cc) = \(v)"
        case .programChange(let c, let p): "Ch \(c + 1) Program Change \(p)"
        case .channelPressure(let c, let p): "Ch \(c + 1) Channel Pressure \(p)"
        case .pitchBend(let c, let v): "Ch \(c + 1) Pitch Bend \(Int(v) - 8192)"
        }
    }
}

public enum MIDIEvent: Sendable, Hashable {
    /// A complete or malformed SysEx message with F0, and F7 when one arrived.
    case sysex([UInt8])
    case channel(ChannelMessage)
    case system(status: UInt8, data: [UInt8])
}

public struct ReceivedMessage: Sendable, Hashable {
    public let source: MIDIEndpoint.ID
    public let group: UInt8
    /// When the message was complete.
    public let timestamp: Date
    /// When its first packet arrived; earlier than `timestamp` for SysEx split across callbacks.
    public let startedAt: Date
    public let event: MIDIEvent

    init(source: MIDIEndpoint.ID, _ output: UMPAssembler.Output, completedAt: Date) {
        self.source = source
        group = output.group
        timestamp = completedAt
        startedAt = output.startedAt
        event = output.event
    }
}

public enum TransportEvent: Sendable {
    case received(ReceivedMessage)
    case sent(ReadOnlyRequest, destination: MIDIEndpoint.ID, at: Date)
    case endpointsChanged
    /// The connected source or destination disappeared.
    case connectionLost(String)
    case error(String)
}

public enum TransportError: Error, Equatable, Sendable, LocalizedError {
    case notConnected
    case endpointNotFound
    case blockedByPolicy
    case coreMIDI(String, Int32)
    case unavailable(String)

    public var errorDescription: String? {
        switch self {
        case .notConnected: "No MIDI destination is connected."
        case .endpointNotFound: "The selected MIDI endpoint is no longer available."
        case .blockedByPolicy: "Blocked: only read-only requests may be sent to the Take 5."
        case .coreMIDI(let call, let status): "\(call) failed with Core MIDI status \(status)."
        case .unavailable(let reason): reason
        }
    }
}

public enum TransportKind: String, Sendable { case hardware, simulated }

/// One interface for real and simulated MIDI. Sending accepts only `ReadOnlyRequest`, and each implementation
/// rechecks the final bytes with `OutboundPolicy` before they leave.
public protocol MIDITransport: AnyObject, Sendable {
    var kind: TransportKind { get }
    var events: AsyncStream<TransportEvent> { get }
    func sources() async -> [MIDIEndpoint]
    func destinations() async -> [MIDIEndpoint]
    func connect(source: MIDIEndpoint.ID, destination: MIDIEndpoint.ID) async throws
    func disconnect() async
    func send(_ request: ReadOnlyRequest) async throws
}
