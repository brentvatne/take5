import Foundation

/// MIDI 1.0 messages carried in Universal MIDI Packets (MIDI 2.0 specification, message types 1, 2 and 3).
public enum UMP {
    enum SysEx7Status: UInt32 { case complete = 0, start = 1, `continue` = 2, end = 3 }

    /// Splits a SysEx message (with F0 and F7) into 64-bit SysEx7 packets of up to six data bytes each.
    public static func sysex7Packets(_ message: [UInt8], group: UInt8 = 0) -> [[UInt32]] {
        var data = message
        if data.first == 0xF0 { data.removeFirst() }
        if data.last == 0xF7 { data.removeLast() }
        let chunks = stride(from: 0, to: max(data.count, 1), by: 6).map { Array(data[$0..<min($0 + 6, data.count)]) }
        return chunks.enumerated().map { i, chunk in
            let status: SysEx7Status = chunks.count == 1 ? .complete : i == 0 ? .start : i == chunks.count - 1 ? .end : .continue
            var b = [UInt8](repeating: 0, count: 6)
            for (j, byte) in chunk.enumerated() { b[j] = byte & 0x7F }
            let w0 = 0x3000_0000 | UInt32(group & 0xF) << 24 | status.rawValue << 20 | UInt32(chunk.count) << 16 | UInt32(b[0]) << 8 | UInt32(b[1])
            let w1 = UInt32(b[2]) << 24 | UInt32(b[3]) << 16 | UInt32(b[4]) << 8 | UInt32(b[5])
            return [w0, w1]
        }
    }

    /// A MIDI 1.0 channel voice message as a type 2 packet.
    public static func channelVoice(_ bytes: [UInt8], group: UInt8 = 0) -> [UInt32] {
        [0x2000_0000 | UInt32(group & 0xF) << 24 | UInt32(bytes[0]) << 16 | UInt32(bytes.count > 1 ? bytes[1] : 0) << 8 | UInt32(bytes.count > 2 ? bytes[2] : 0)]
    }

    public static func system(_ status: UInt8, group: UInt8 = 0) -> [UInt32] {
        [0x1000_0000 | UInt32(group & 0xF) << 24 | UInt32(status) << 16]
    }

    /// Number of 32-bit words in a packet, from its message type.
    static func wordCount(_ type: UInt32) -> Int {
        switch type {
        case 0x0, 0x1, 0x2, 0x6, 0x7: 1
        case 0x3, 0x4, 0x8, 0x9, 0xA: 2
        case 0xB, 0xC: 3
        default: 4
        }
    }
}

/// Turns UMP words from one source into MIDI events. SysEx is reassembled per group, so a message split across
/// callbacks, or with real-time packets between its parts, comes out whole. Not thread-safe; own one per source
/// and feed it from a single serial context.
public struct UMPAssembler: Sendable {
    public struct Output: Sendable, Hashable {
        public let group: UInt8
        public let event: MIDIEvent
        /// When the message's first packet arrived. For SysEx split across callbacks this is earlier than delivery,
        /// which lets a reader tell a reply to the current request from leftovers of an earlier transfer.
        public let startedAt: Date
    }

    private var pending: [UInt8: (bytes: [UInt8], startedAt: Date)] = [:]
    /// Guards against a stream that starts SysEx and never ends it.
    public var maximumSysExLength = 65_536

    public init() {}

    public mutating func consume(_ words: [UInt32], at time: Date = Date()) -> [Output] {
        var out: [Output] = []
        var i = 0
        while i < words.count {
            let w0 = words[i]
            let type = w0 >> 28
            let n = UMP.wordCount(type)
            guard i + n <= words.count else { break }
            let group = UInt8((w0 >> 24) & 0xF)
            switch type {
            case 0x1:
                let status = UInt8((w0 >> 16) & 0xFF)
                let d1 = UInt8((w0 >> 8) & 0x7F), d2 = UInt8(w0 & 0x7F)
                let data: [UInt8] = switch status {
                case 0xF1, 0xF3: [d1]
                case 0xF2: [d1, d2]
                default: []
                }
                out.append(Output(group: group, event: .system(status: status, data: data), startedAt: time))
            case 0x2:
                let status = UInt8((w0 >> 16) & 0xFF)
                if let msg = ChannelMessage(status: status, data1: UInt8((w0 >> 8) & 0x7F), data2: UInt8(w0 & 0x7F)) {
                    out.append(Output(group: group, event: .channel(msg), startedAt: time))
                }
            case 0x3:
                let w1 = words[i + 1]
                let status = (w0 >> 20) & 0xF
                let count = Int((w0 >> 16) & 0xF)
                let all = [UInt8((w0 >> 8) & 0xFF), UInt8(w0 & 0xFF), UInt8(w1 >> 24), UInt8((w1 >> 16) & 0xFF), UInt8((w1 >> 8) & 0xFF), UInt8(w1 & 0xFF)]
                let bytes = Array(all.prefix(count))
                func flush() {
                    if let unfinished = pending.removeValue(forKey: group) {
                        out.append(Output(group: group, event: .sysex(unfinished.bytes), startedAt: unfinished.startedAt))
                    }
                }
                guard count <= 6 else {
                    // A SysEx7 packet holds at most six bytes. Abandon the message so it surfaces as malformed.
                    flush()
                    i += n
                    continue
                }
                switch UMP.SysEx7Status(rawValue: status) {
                case .complete:
                    flush()
                    out.append(Output(group: group, event: .sysex([0xF0] + bytes + [0xF7]), startedAt: time))
                case .start:
                    flush()
                    pending[group] = ([0xF0] + bytes, time)
                case .continue:
                    if pending[group] == nil {
                        // A continuation without a start: report what arrived so it is visible as malformed.
                        out.append(Output(group: group, event: .sysex(bytes), startedAt: time))
                    } else {
                        pending[group]!.bytes += bytes
                        if pending[group]!.bytes.count > maximumSysExLength { flush() }
                    }
                case .end:
                    if let started = pending.removeValue(forKey: group) {
                        out.append(Output(group: group, event: .sysex(started.bytes + bytes + [0xF7]), startedAt: started.startedAt))
                    } else {
                        out.append(Output(group: group, event: .sysex(bytes + [0xF7]), startedAt: time))
                    }
                case nil:
                    break
                }
            default:
                break  // MIDI 2.0 and utility messages are not used by the Take 5.
            }
            i += n
        }
        return out
    }

    /// Drops partial SysEx, for example after the source disconnects; returns what was dropped.
    public mutating func reset() -> [[UInt8]] {
        defer { pending.removeAll() }
        return pending.values.map(\.bytes)
    }
}
