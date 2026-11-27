import Foundation
import Testing
@testable import Take5Core

@Suite("Seven-bit packing")
struct SevenBitTests {
    @Test("Every byte value survives in every group position")
    func everyByteEveryPosition() {
        for position in 0..<7 {
            for value in 0...255 {
                var group = [UInt8](repeating: 0x55, count: 7)
                group[position] = UInt8(value)
                let packed = SevenBit.pack(group)
                #expect(packed.count == 8)
                #expect(packed.allSatisfy { $0 < 0x80 })
                #expect(SevenBit.unpack(packed) == group)
            }
        }
    }

    // Vectors worked out by hand from the specification's diagram, not produced by the encoder.
    @Test("Fixed vector: full group")
    func fixedFullGroup() {
        let data: [UInt8] = [0x80, 0x01, 0xFF, 0x7F, 0x00, 0x81, 0x40]
        let packed = Hex.bytes("25 00 01 7F 7F 00 01 40")!
        #expect(SevenBit.pack(data) == packed)
        #expect(SevenBit.unpack(packed) == data)
    }

    @Test("Fixed vector: partial final group")
    func fixedPartialGroup() {
        let packed = Hex.bytes("00 41 42 43 44 45 46 47 01 7F 02")!
        #expect(SevenBit.unpack(packed) == [0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0xFF, 0x02])
        #expect(SevenBit.pack([0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0xFF, 0x02]) == packed)
    }

    @Test("Specification formula: decoded[i] = packed[i+1] | ((packed[0] >> i) & 1) << 7")
    func formula() {
        var rng = SystemRandomNumberGenerator()
        for _ in 0..<200 {
            let packed = (0..<8).map { _ in UInt8.random(in: 0...127, using: &rng) }
            let decoded = SevenBit.unpack(packed)
            for i in 0..<7 { #expect(decoded[i] == packed[i + 1] | (((packed[0] >> UInt8(i)) & 1) << 7)) }
        }
    }

    @Test("Round trip of a full program with padding")
    func programRoundTrip() {
        let program = (0..<4096).map { UInt8(truncatingIfNeeded: $0 &* 37) }
        let message = ProgramDump.encode(program: program, origin: .storedProgram(bank: 3, program: 9))
        #expect(message.count == 4695)
        let dump = try! ProgramDump(bytes: message)
        #expect(Array(dump.program) == program)
        #expect(dump.padding.count == 6)
        #expect(dump.warnings.isEmpty)
    }
}

@Suite("SysEx framing and classification")
struct SysExTests {
    @Test("Concatenated messages split, bytes preserved")
    func concatenated() {
        let a = ReadOnlyRequest.identity.bytes, b = ReadOnlyRequest.editBuffer.bytes
        let result = SysExParser.parse([0x00] + a + b + [0x42])
        #expect(result.messages.map(\.bytes) == [a, b])
        #expect(result.strayByteCount == 2)
    }

    @Test("Classifications", arguments: [
        ("F0 01 35 06 F7", "Edit buffer request"),
        ("F0 01 35 05 00 02 F7", "Program request 103"),
        ("F0 7E 7F 06 01 F7", "Identity inquiry"),
        ("F0 41 10 42 F7", "Other manufacturer (41)"),
        ("F0 01 32 03 00 F7", "Other Sequential model (32)"),
        ("F0 01 35 7A 00 F7", "Unexpected Take 5 message type (7A)"),
        ("F0 01 35 03 00 00", "Missing terminator"),
        ("F0 01 35 03 80 F7", "Invalid payload byte at 4"),
        ("F0 01 F7", "Truncated"),
    ])
    func classification(hex: String, label: String) {
        #expect(SysExMessage(bytes: Hex.bytes(hex)!).classification.label == label)
    }

    @Test("Oversized messages are classified, not decoded")
    func oversized() {
        let bytes = [0xF0] + [UInt8](repeating: 0, count: Take5.maximumMessageLength) + [0xF7]
        #expect(SysExMessage(bytes: bytes).classification == .oversized)
    }

    @Test("A truncated program dump decodes with a warning, not invented values")
    func truncatedProgram() throws {
        let full = ProgramDump.encode(program: [UInt8](repeating: 7, count: 4096), origin: .editBuffer)
        let cut = Array(full.prefix(100)) + [0xF7]
        let dump = try ProgramDump(bytes: cut)
        #expect(dump.warnings.count == 2)
        let patch = Patch(dump: dump)
        #expect(patch.value("program.name")?.isAvailable == false)
        #expect(patch.raw("mod1.source") == nil)
        #expect(patch.raw("osc1.octave") == 7)
    }

    @Test("Identity reply fields are read from the reply, not converted")
    func identity() {
        let reply = SysExMessage(bytes: Hex.bytes("F0 7E 7F 06 02 01 35 01 00 00 02 01 00 F7")!)
        guard case .identityReply(let r) = reply.classification else { Issue.record("not identity"); return }
        #expect(r.isTake5)
        #expect(r.versionBytes == [2, 1, 0])
    }

    @Test("Edit-buffer reframing keeps the packed payload")
    func reframe() throws {
        let stored = try ProgramDump(bytes: ProgramDump.encode(program: Array(repeating: 200, count: 4096), origin: .storedProgram(bank: 1, program: 2)))
        let edit = try ProgramDump(bytes: stored.asEditBufferMessage)
        #expect(edit.message.count == 4693)
        #expect(edit.packed == stored.packed)
        #expect(edit.origin == .editBuffer)
    }

    @Test("Display addresses follow the 1-9, A-G scheme")
    func addresses() {
        #expect(Take5.displayAddress(bank: 0, program: 0) == "101")
        #expect(Take5.displayAddress(bank: 8, program: 15) == "916")
        #expect(Take5.displayAddress(bank: 9, program: 1) == "A02")
        #expect(Take5.displayAddress(bank: 15, program: 5) == "G06")
        #expect(Take5.displayAddress(bank: 24, program: 0) == "F901")
    }
}

@Suite("Outbound safety")
struct SafetyTests {
    @Test("Every permitted request is a documented read-only request")
    func allowed() {
        let requests: [ReadOnlyRequest] = [.identity, .editBuffer, .globals, .storedProgram(bank: 0, program: 0), .storedProgram(bank: 15, program: 15)]
        for r in requests {
            #expect(OutboundPolicy.permits(r.bytes))
            #expect(OutboundPolicy.request(matching: r.bytes) == r)
        }
    }

    @Test("Program data, edit buffers, NRPN and other messages are blocked")
    func blocked() {
        let program = ProgramDump.encode(program: [UInt8](repeating: 0, count: 4096), origin: .storedProgram(bank: 0, program: 0))
        let edit = ProgramDump.encode(program: [UInt8](repeating: 0, count: 4096), origin: .editBuffer)
        let blocked: [[UInt8]] = [
            program, edit,
            [0xB0, 99, 0, 0xB0, 98, 29, 0xB0, 6, 0, 0xB0, 38, 64],  // NRPN write
            [0xC0, 5],  // program change
            Hex.bytes("F0 01 35 0F 00 F7")!,  // globals dump
            Hex.bytes("F0 01 35 06 00 F7")!,  // edit-buffer request with an extra byte
            Hex.bytes("F0 01 35 05 00 02 F7 F0 01 35 02 00 02 F7")!,  // a request with data appended
            Hex.bytes("F0 00 01 35 06 F7")!,
            Hex.bytes("F0 7E 7F 06 02 01 35 F7")!,  // identity reply
            Hex.bytes("F0 01 35 7F F7")!,  // unknown type, such as a firmware message
            [],
        ]
        for bytes in blocked { #expect(!OutboundPolicy.permits(bytes), "\(Hex.string(bytes.prefix(12)))") }
    }
}
