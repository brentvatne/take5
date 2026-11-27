/// Rebuilds NRPN messages from control changes. State is kept per source, UMP group and channel.
public struct NRPNParser: Sendable {
    public struct Key: Hashable, Sendable {
        public let source: Int32
        public let group: UInt8
        public let channel: UInt8

        public init(source: Int32, group: UInt8, channel: UInt8) {
            self.source = source
            self.group = group
            self.channel = channel
        }
    }

    public enum Kind: Sendable, Hashable {
        /// Data entry MSB then LSB: `value` is (MSB << 7) | LSB.
        case complete
        /// Data entry MSB with no LSB yet. `value` is nil; not a full-resolution value.
        case msbOnly
        case increment
        case decrement
    }

    public struct Event: Sendable, Hashable {
        public let key: Key
        public let parameter: Int
        public let kind: Kind
        public let value: Int?
        public let msb: UInt8?
        public let lsb: UInt8?
    }

    struct State {
        var paramMSB: UInt8?
        var paramLSB: UInt8?
        var rpnMSB: UInt8?
        var rpnLSB: UInt8?
        /// True when the last selection was an RPN, which suspends NRPN data entry.
        var rpnSelected = false
        var dataMSB: UInt8?
        var parameter: Int? {
            guard !rpnSelected, let m = paramMSB, let l = paramLSB else { return nil }
            return Int(m) << 7 | Int(l)
        }
    }

    private var states: [Key: State] = [:]

    public init() {}

    /// Returns an event when a control change completes or updates an NRPN value; nil for selection bytes and unrelated controllers.
    public mutating func consume(_ cc: UInt8, _ value: UInt8, key: Key) -> Event? {
        var s = states[key] ?? State()
        defer { states[key] = s }
        switch cc {
        case 99:
            s.paramMSB = value
            s.rpnSelected = false
            s.dataMSB = nil
        case 98:
            s.paramLSB = value
            s.rpnSelected = false
            s.dataMSB = nil
        case 101, 100:
            if cc == 101 { s.rpnMSB = value } else { s.rpnLSB = value }
            s.rpnSelected = true
            s.dataMSB = nil
            // RPN 127/127 is the null RPN: it deselects any parameter.
            if s.rpnMSB == 127, s.rpnLSB == 127 {
                s = State()
            }
        case 6:
            guard let p = s.parameter else { return nil }
            s.dataMSB = value
            return Event(key: key, parameter: p, kind: .msbOnly, value: nil, msb: value, lsb: nil)
        case 38:
            guard let p = s.parameter, let msb = s.dataMSB else { return nil }
            return Event(key: key, parameter: p, kind: .complete, value: Int(msb) << 7 | Int(value), msb: msb, lsb: value)
        case 96, 97:
            guard let p = s.parameter else { return nil }
            return Event(key: key, parameter: p, kind: cc == 96 ? .increment : .decrement, value: nil, msb: nil, lsb: nil)
        case 121:
            s = State()  // Reset All Controllers
        default:
            break
        }
        return nil
    }

    public mutating func reset(source: Int32? = nil) {
        if let source { states = states.filter { $0.key.source != source } } else { states.removeAll() }
    }

    /// The four control changes the Take 5 sends for one parameter, as documented.
    public static func messages(parameter: Int, value: Int, channel: UInt8) -> [[UInt8]] {
        let status = 0xB0 | (channel & 0x0F)
        return [[status, 99, UInt8((parameter >> 7) & 0x7F)], [status, 98, UInt8(parameter & 0x7F)],
                [status, 6, UInt8((value >> 7) & 0x7F)], [status, 38, UInt8(value & 0x7F)]]
    }
}
