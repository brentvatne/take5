import Foundation

public enum Take5 {
    public static let manufacturerID: UInt8 = 0x01
    public static let modelID: UInt8 = 0x35
    public static let programByteCount = 4096
    /// 586 full packing groups: 4,102 bytes, of which the last six are padding.
    public static let packedProgramLength = 4688
    /// Larger than any documented Take 5 message; longer input is classified as oversized.
    public static let maximumMessageLength = 16_384

    public enum MessageType: UInt8, Sendable {
        case storedProgram = 0x02
        case editBuffer = 0x03
        case requestStoredProgram = 0x05
        case requestEditBuffer = 0x06
        case requestGlobals = 0x0E
        case globals = 0x0F
    }

    /// Sequential numbers banks 1-9 then A-G, and programs 01-16: wire bank 9, program 1 is "A02".
    /// Wire banks 0-15 are the user banks; factory files from Sequential use 16-31 for the factory copies.
    public static func displayAddress(bank: UInt8, program: UInt8) -> String {
        let number = Int(bank % 16) + 1
        let bankName = number < 10 ? String(number) : String(UnicodeScalar(UInt8(ascii: "A") + UInt8(number - 10)))
        return (bank >= 16 ? "F" : "") + bankName + String(format: "%02d", Int(program) + 1)
    }
}

/// The only messages this app may send to hardware. All of them ask the Take 5 to transmit and change nothing.
public enum ReadOnlyRequest: Sendable, Equatable, Hashable {
    case identity
    case editBuffer
    case storedProgram(bank: UInt8, program: UInt8)
    case globals

    public var bytes: [UInt8] {
        switch self {
        case .identity: [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]
        case .editBuffer: [0xF0, Take5.manufacturerID, Take5.modelID, 0x06, 0xF7]
        case .storedProgram(let bank, let program): [0xF0, Take5.manufacturerID, Take5.modelID, 0x05, bank & 0x7F, program & 0x7F, 0xF7]
        case .globals: [0xF0, Take5.manufacturerID, Take5.modelID, 0x0E, 0xF7]
        }
    }

    public var label: String {
        switch self {
        case .identity: "Identity inquiry"
        case .editBuffer: "Edit buffer request"
        case .storedProgram(let bank, let program): "Program request \(Take5.displayAddress(bank: bank, program: program))"
        case .globals: "Globals request"
        }
    }
}

/// Byte-level allowlist applied where bytes leave for hardware, independent of how they were built.
public enum OutboundPolicy {
    public static func request(matching bytes: [UInt8]) -> ReadOnlyRequest? {
        if bytes.count == 6, bytes[0] == 0xF0, bytes[1] == 0x7E, bytes[2] < 0x80, bytes[3] == 0x06, bytes[4] == 0x01, bytes[5] == 0xF7 {
            return .identity
        }
        guard bytes.count >= 5, bytes[0] == 0xF0, bytes[1] == Take5.manufacturerID, bytes[2] == Take5.modelID, bytes.last == 0xF7 else { return nil }
        switch (bytes[3], bytes.count) {
        case (0x06, 5): return .editBuffer
        case (0x0E, 5): return .globals
        case (0x05, 7) where bytes[4] < 0x80 && bytes[5] < 0x80: return .storedProgram(bank: bytes[4], program: bytes[5])
        default: return nil
        }
    }

    public static func permits(_ bytes: [UInt8]) -> Bool { request(matching: bytes) != nil }
}

public struct IdentityReply: Sendable, Equatable, Codable {
    public let bytes: [UInt8]
    public var deviceChannel: UInt8 { bytes[2] }
    public var manufacturer: UInt8 { bytes[5] }
    /// Everything between the manufacturer ID and the terminator, as sent.
    public var detail: [UInt8] { Array(bytes[6..<(bytes.count - 1)]) }
    public var isTake5: Bool { manufacturer == Take5.manufacturerID && detail.first == Take5.modelID }
    /// The trailing three bytes, which the specification labels Main OS version high, middle and low.
    /// Shown as sent; how they map to a version such as 2.1.0.2 is not documented.
    public var versionBytes: [UInt8] { Array(detail.suffix(3)) }
    public var versionText: String { versionBytes.map(String.init).joined(separator: ".") }
}

public enum SysExClassification: Sendable, Equatable {
    case storedProgram(bank: UInt8, program: UInt8)
    case editBuffer
    case globals
    case identityReply(IdentityReply)
    case request(ReadOnlyRequest)
    case otherUniversal
    case wrongManufacturer(UInt8)
    case wrongModel(UInt8)
    case unexpectedType(UInt8)
    case missingTerminator
    case truncated
    case invalidPayloadByte(offset: Int)
    case oversized

    public var isProgramData: Bool {
        switch self {
        case .storedProgram, .editBuffer: true
        default: false
        }
    }

    public var label: String {
        switch self {
        case .storedProgram(let bank, let program): "Program dump \(Take5.displayAddress(bank: bank, program: program))"
        case .editBuffer: "Edit buffer dump"
        case .globals: "Globals dump"
        case .identityReply(let reply): reply.isTake5 ? "Identity reply (Take 5)" : "Identity reply (other device)"
        case .request(let request): request.label
        case .otherUniversal: "Universal SysEx"
        case .wrongManufacturer(let id): String(format: "Other manufacturer (%02X)", id)
        case .wrongModel(let id): String(format: "Other Sequential model (%02X)", id)
        case .unexpectedType(let type): String(format: "Unexpected Take 5 message type (%02X)", type)
        case .missingTerminator: "Missing terminator"
        case .truncated: "Truncated"
        case .invalidPayloadByte(let offset): "Invalid payload byte at \(offset)"
        case .oversized: "Oversized"
        }
    }
}

public struct SysExMessage: Sendable, Equatable {
    /// The message exactly as received, including F0 and, when present, F7.
    public let bytes: [UInt8]
    public let classification: SysExClassification

    public init(bytes: [UInt8]) {
        self.bytes = bytes
        classification = Self.classify(bytes)
    }

    static func classify(_ bytes: [UInt8]) -> SysExClassification {
        guard bytes.count <= Take5.maximumMessageLength else { return .oversized }
        guard bytes.first == 0xF0, bytes.count >= 2 else { return .truncated }
        guard bytes.last == 0xF7 else { return .missingTerminator }
        if let bad = bytes.dropFirst().dropLast().firstIndex(where: { $0 >= 0x80 }) { return .invalidPayloadByte(offset: bad) }
        if let request = OutboundPolicy.request(matching: bytes) { return .request(request) }
        if bytes[1] == 0x7E || bytes[1] == 0x7F {
            if bytes.count >= 8, bytes[3] == 0x06, bytes[4] == 0x02 { return .identityReply(IdentityReply(bytes: bytes)) }
            return .otherUniversal
        }
        guard bytes[1] == Take5.manufacturerID else { return .wrongManufacturer(bytes[1]) }
        guard bytes.count >= 5 else { return .truncated }
        // The specification prints model 31 for the globals dump and 35 everywhere else; accept either there.
        if bytes[3] == Take5.MessageType.globals.rawValue, bytes[2] == Take5.modelID || bytes[2] == 0x31 { return .globals }
        guard bytes[2] == Take5.modelID else { return .wrongModel(bytes[2]) }
        switch Take5.MessageType(rawValue: bytes[3]) {
        case .editBuffer: return .editBuffer
        case .storedProgram: return bytes.count >= 7 ? .storedProgram(bank: bytes[4], program: bytes[5]) : .truncated
        default: return .unexpectedType(bytes[3])
        }
    }
}

public enum SysExParser {
    public struct Result: Sendable, Equatable {
        public var messages: [SysExMessage] = []
        /// Bytes outside any F0...F7 frame, kept so nothing in a file is silently dropped.
        public var strayByteCount = 0
    }

    /// Splits a file or buffer holding any number of concatenated messages.
    public static func parse(_ bytes: some Sequence<UInt8>) -> Result {
        var result = Result()
        var current: [UInt8]?
        for byte in bytes {
            if byte == 0xF0 {
                if let unfinished = current { result.messages.append(SysExMessage(bytes: unfinished)) }
                current = [byte]
            } else if current != nil {
                current!.append(byte)
                if byte == 0xF7 {
                    result.messages.append(SysExMessage(bytes: current!))
                    current = nil
                }
            } else {
                result.strayByteCount += 1
            }
        }
        if let unfinished = current { result.messages.append(SysExMessage(bytes: unfinished)) }
        return result
    }
}

/// One program as it arrived, plus its unpacked bytes. The original message is never modified.
public struct ProgramDump: Sendable, Equatable, Hashable, Codable {
    public enum Origin: Sendable, Equatable, Hashable, Codable {
        case storedProgram(bank: UInt8, program: UInt8)
        case editBuffer
    }

    public let message: [UInt8]
    public let origin: Origin
    /// All unpacked bytes, including any padding after the 4,096 program bytes.
    public let unpacked: [UInt8]
    public let warnings: [String]

    public var headerLength: Int { origin == .editBuffer ? 4 : 6 }
    public var packed: ArraySlice<UInt8> { message[headerLength..<(message.count - 1)] }
    public var program: ArraySlice<UInt8> { unpacked.prefix(Take5.programByteCount) }
    public var padding: ArraySlice<UInt8> { unpacked.dropFirst(Take5.programByteCount) }

    public var addressLabel: String {
        switch origin {
        case .editBuffer: "Edit buffer"
        case .storedProgram(let bank, let program): Take5.displayAddress(bank: bank, program: program)
        }
    }

    public enum DecodeError: Error, Equatable, Sendable {
        case notProgramData(String)
    }

    public init(message: SysExMessage) throws(DecodeError) {
        switch message.classification {
        case .editBuffer: origin = .editBuffer
        case .storedProgram(let bank, let program): origin = .storedProgram(bank: bank, program: program)
        default: throw .notProgramData(message.classification.label)
        }
        self.message = message.bytes
        let packed = message.bytes[(origin == .editBuffer ? 4 : 6)..<(message.bytes.count - 1)]
        unpacked = SevenBit.unpack(packed)
        var warnings: [String] = []
        if packed.count != Take5.packedProgramLength {
            warnings.append("Packed payload is \(packed.count) bytes; \(Take5.packedProgramLength) expected.")
        }
        if unpacked.count < Take5.programByteCount {
            warnings.append("Only \(unpacked.count) of \(Take5.programByteCount) program bytes present; parameters beyond them are unavailable.")
        } else if unpacked.dropFirst(Take5.programByteCount).contains(where: { $0 != 0 }) {
            warnings.append("Non-zero bytes after the \(Take5.programByteCount) program bytes; kept as received.")
        }
        self.warnings = warnings
    }

    public init(bytes: [UInt8]) throws(DecodeError) {
        try self.init(message: SysExMessage(bytes: bytes))
    }

    /// The same packed payload reframed as an edit-buffer message, as the simulator sends it.
    /// Never sent to hardware: `OutboundPolicy` rejects it.
    public var asEditBufferMessage: [UInt8] {
        [0xF0, Take5.manufacturerID, Take5.modelID, Take5.MessageType.editBuffer.rawValue] + packed + [0xF7]
    }

    /// Builds a message from raw program bytes. For simulator fixtures and tests only.
    public static func encode(program: [UInt8], origin: Origin) -> [UInt8] {
        var data = program
        let groups = (max(data.count, 1) + 6) / 7
        data.append(contentsOf: [UInt8](repeating: 0, count: groups * 7 - data.count))
        var header: [UInt8] = [0xF0, Take5.manufacturerID, Take5.modelID]
        switch origin {
        case .editBuffer: header.append(Take5.MessageType.editBuffer.rawValue)
        case .storedProgram(let bank, let program): header += [Take5.MessageType.storedProgram.rawValue, bank & 0x7F, program & 0x7F]
        }
        return header + SevenBit.pack(data) + [0xF7]
    }
}
