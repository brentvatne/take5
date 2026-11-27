import Foundation
import Testing
import Take5Core
@testable import MIDITransport

@Suite("UMP assembly")
struct UMPTests {
    let edit = ProgramDump.encode(program: (0..<4096).map { UInt8(truncatingIfNeeded: $0) }, origin: .editBuffer)

    @Test("SysEx survives any fragmentation", arguments: [1, 2, 7, 64, 10_000])
    func fragmentation(packetsPerCallback: Int) {
        var a = UMPAssembler()
        let packets = UMP.sysex7Packets(edit)
        var out: [UMPAssembler.Output] = []
        for start in stride(from: 0, to: packets.count, by: packetsPerCallback) {
            out += a.consume(packets[start..<min(start + packetsPerCallback, packets.count)].flatMap { $0 })
        }
        #expect(out.map(\.event) == [.sysex(edit)])
    }

    // Words worked out by hand from the UMP specification (type 3, status, byte count, data), not by the encoder.
    @Test("Fixed SysEx7 vectors")
    func fixedVectors() {
        #expect(UMP.sysex7Packets(ReadOnlyRequest.identity.bytes) == [[0x3004_7E7F, 0x0601_0000]])
        var a = UMPAssembler()
        let words: [UInt32] = [0x3016_0135, 0x0300_0102, 0x3032_0304, 0x0000_0000]  // start (status 1) 6 bytes, end (status 3) 2 bytes
        #expect(a.consume(words).map(\.event) == [.sysex([0xF0, 0x01, 0x35, 0x03, 0x00, 0x01, 0x02, 0x03, 0x04, 0xF7])])
    }

    @Test("A SysEx message reports when its first packet arrived")
    func startedAt() {
        var a = UMPAssembler()
        let packets = UMP.sysex7Packets(edit)
        let t0 = Date(timeIntervalSince1970: 100), t1 = Date(timeIntervalSince1970: 200)
        #expect(a.consume(packets.prefix(5).flatMap { $0 }, at: t0).isEmpty)
        #expect(a.consume(packets.dropFirst(5).flatMap { $0 }, at: t1).map(\.startedAt) == [t0])
    }

    @Test("A packet claiming more than six bytes abandons the message")
    func invalidByteCount() {
        var a = UMPAssembler()
        let start = UMP.sysex7Packets(edit)[0]
        let out = a.consume(start + [0x3027_0000, 0])  // continue with byte count 7
        guard case .sysex(let partial) = out.first?.event else { Issue.record(); return }
        #expect(SysExMessage(bytes: partial).classification == .missingTerminator)
    }

    @Test("Real-time and channel messages interleaved with SysEx")
    func interleaved() {
        var a = UMPAssembler()
        let packets = UMP.sysex7Packets(ReadOnlyRequest.identity.bytes + [])  // 4 data bytes: one complete packet
        #expect(packets.count == 1)
        let big = UMP.sysex7Packets(edit)
        var words: [UInt32] = []
        for (i, p) in big.enumerated() {
            words += p
            if i == 3 { words += UMP.system(0xF8) + UMP.channelVoice([0x91, 60, 100]) }
        }
        let out = a.consume(words)
        #expect(out.count == 3)
        #expect(out[0].event == .system(status: 0xF8, data: []))
        #expect(out[1].event == .channel(.noteOn(channel: 1, note: 60, velocity: 100)))
        #expect(out[2].event == .sysex(edit))
    }

    @Test("Separate groups assemble independently")
    func groups() {
        var a = UMPAssembler()
        let g0 = UMP.sysex7Packets(edit, group: 0), g1 = UMP.sysex7Packets(edit, group: 1)
        var words: [UInt32] = []
        for (x, y) in zip(g0, g1) { words += x + y }
        let out = a.consume(words)
        #expect(out.map(\.group) == [0, 1])
        #expect(out.allSatisfy { $0.event == .sysex(edit) })
    }

    @Test("Interrupted SysEx is reported as malformed, then the next message is whole")
    func interrupted() {
        var a = UMPAssembler()
        let first = UMP.sysex7Packets(edit).prefix(10).flatMap { $0 }
        let second = UMP.sysex7Packets(ReadOnlyRequest.editBuffer.bytes).flatMap { $0 }
        let out = a.consume(first + second)
        #expect(out.count == 2)
        guard case .sysex(let partial) = out[0].event else { Issue.record(); return }
        #expect(SysExMessage(bytes: partial).classification == .missingTerminator)
        #expect(out[1].event == .sysex(ReadOnlyRequest.editBuffer.bytes))
    }

    @Test("Channel voice decoding", arguments: [
        ([0xA2, 60, 33] as [UInt8], ChannelMessage.polyPressure(channel: 2, note: 60, pressure: 33)),
        ([0xD0, 90, 0], .channelPressure(channel: 0, pressure: 90)),
        ([0xE5, 0, 64], .pitchBend(channel: 5, value: 8192)),
        ([0x90, 60, 0], .noteOff(channel: 0, note: 60, velocity: 0)),
    ])
    func channelVoice(bytes: [UInt8], expected: ChannelMessage) {
        var a = UMPAssembler()
        #expect(a.consume(UMP.channelVoice(bytes)).first?.event == .channel(expected))
    }
}

@Suite("NRPN reconstruction")
struct NRPNTests {
    let key = NRPNParser.Key(source: 1, group: 0, channel: 0)

    func feed(_ p: inout NRPNParser, _ messages: [[UInt8]], key: NRPNParser.Key? = nil) -> [NRPNParser.Event] {
        messages.compactMap { p.consume($0[1], $0[2], key: key ?? self.key) }
    }

    @Test("Documented four-message sequence gives a 14-bit value")
    func complete() {
        var p = NRPNParser()
        let events = feed(&p, NRPNParser.messages(parameter: 29, value: 900, channel: 0))
        #expect(events.map(\.kind) == [.msbOnly, .complete])
        #expect(events.last?.parameter == 29)
        #expect(events.last?.value == 900)
        #expect(events.first?.value == nil)
    }

    @Test("Global NRPN numbers above 127 use the parameter MSB")
    func highNumbers() {
        var p = NRPNParser()
        #expect(feed(&p, NRPNParser.messages(parameter: 4120, value: 3, channel: 0)).last?.parameter == 4120)
    }

    @Test("Data without a selected parameter is ignored")
    func noSelection() {
        var p = NRPNParser()
        #expect(feed(&p, [[0xB0, 6, 0], [0xB0, 38, 10]]).isEmpty)
    }

    @Test("RPN selection suspends NRPN; null RPN clears it")
    func rpn() {
        var p = NRPNParser()
        _ = feed(&p, [[0xB0, 99, 0], [0xB0, 98, 31]])
        #expect(feed(&p, [[0xB0, 101, 0], [0xB0, 100, 0], [0xB0, 6, 2], [0xB0, 38, 0]]).isEmpty)
        _ = feed(&p, [[0xB0, 99, 0], [0xB0, 98, 31]])
        #expect(feed(&p, [[0xB0, 101, 127], [0xB0, 100, 127], [0xB0, 6, 0], [0xB0, 38, 5]]).isEmpty)
    }

    @Test("Increment and decrement report the selected parameter")
    func incDec() {
        var p = NRPNParser()
        let events = feed(&p, [[0xB0, 99, 0], [0xB0, 98, 31], [0xB0, 96, 0], [0xB0, 97, 0]])
        #expect(events.map(\.kind) == [.increment, .decrement])
        #expect(events.allSatisfy { $0.parameter == 31 })
    }

    @Test("Interleaved channels and sources keep separate state")
    func interleavedChannels() {
        var p = NRPNParser()
        let k1 = NRPNParser.Key(source: 1, group: 0, channel: 1), k2 = NRPNParser.Key(source: 2, group: 0, channel: 0)
        let a = NRPNParser.messages(parameter: 10, value: 50, channel: 0), b = NRPNParser.messages(parameter: 42, value: 7, channel: 1)
        var results: [NRPNParser.Event] = []
        for i in 0..<4 {
            if let e = p.consume(a[i][1], a[i][2], key: key) { results.append(e) }
            if let e = p.consume(b[i][1], b[i][2], key: k1) { results.append(e) }
            if let e = p.consume(a[i][1], 0, key: k2) { results.append(e) }
        }
        let complete = results.filter { $0.kind == .complete }
        #expect(complete.first { $0.key == key }?.value == 50)
        #expect(complete.first { $0.key == k1 }?.value == 7)
        #expect(complete.first { $0.key == k1 }?.parameter == 42)
    }
}

func isSysex(_ e: TransportEvent) -> Bool {
    if case .received(let m) = e, case .sysex = m.event { true } else { false }
}

@Suite("Simulated Take 5")
struct SimulatorTests {
    func makeTransport(_ b: SimulatedMIDITransport.Behaviour = .immediate) -> SimulatedMIDITransport {
        SimulatedMIDITransport(device: SimulatedTake5(programs: SimulatedTake5.syntheticPrograms()), behaviour: b)
    }

    func collect(_ t: SimulatedMIDITransport, until: @escaping ([TransportEvent]) -> Bool) async -> [TransportEvent] {
        var events: [TransportEvent] = []
        for await e in t.events {
            events.append(e)
            if until(events) { break }
        }
        return events
    }

    @Test("Advertises endpoints and answers the edit-buffer request with a type 03 frame")
    func editBuffer() async throws {
        let t = makeTransport()
        #expect(await t.sources().contains(SimulatedMIDITransport.source))
        try await t.connect(source: SimulatedMIDITransport.source.id, destination: SimulatedMIDITransport.destination.id)
        try await t.send(.editBuffer)
        let events = await collect(t) { $0.contains(where: isSysex) }
        guard case .received(let m) = events.last, case .sysex(let bytes) = m.event else { Issue.record(); return }
        #expect(bytes.count == 4693)
        #expect(SysExMessage(bytes: bytes).classification == .editBuffer)
        #expect(try ProgramDump(bytes: bytes).packed == SimulatedTake5.syntheticPrograms()[0].packed)
    }

    @Test("Identity reply identifies a Take 5")
    func identity() async throws {
        let t = makeTransport()
        try await t.connect(source: SimulatedMIDITransport.source.id, destination: SimulatedMIDITransport.destination.id)
        try await t.send(.identity)
        let events = await collect(t) { $0.contains(where: isSysex) }
        guard case .received(let m) = events.last, case .sysex(let b) = m.event, case .identityReply(let r) = SysExMessage(bytes: b).classification else { Issue.record(); return }
        #expect(r.isTake5)
    }

    @Test("Turning a knob changes the edit buffer and emits NRPN")
    func knob() async throws {
        let t = makeTransport()
        try await t.connect(source: SimulatedMIDITransport.source.id, destination: SimulatedMIDITransport.destination.id)
        let cutoff = ParameterSchema.bundled.parameter("filter.cutoff")!
        #expect(await t.turn(cutoff, to: 777))
        #expect(await !t.turn(ParameterSchema.bundled.parameter("osc1.shape")!, to: 10), "NRPN and stored scales differ")
        let events = await collect(t) { $0.count >= 4 }
        var p = NRPNParser()
        let nrpn = events.compactMap { e -> NRPNParser.Event? in
            guard case .received(let m) = e, case .channel(.controlChange(let ch, let cc, let v)) = m.event else { return nil }
            return p.consume(cc, v, key: .init(source: m.source, group: m.group, channel: ch))
        }
        #expect(nrpn.last?.parameter == 29)
        #expect(nrpn.last?.value == 777)
        try await t.send(.editBuffer)
        let response = await collect(t) { $0.contains(where: isSysex) }
        guard case .received(let m) = response.last, case .sysex(let bytes) = m.event else { Issue.record(); return }
        #expect(Patch(dump: try ProgramDump(bytes: bytes)).raw("filter.cutoff") == 777)
    }

    @Test("The simulator records each read-only request it receives")
    func safety() async throws {
        let t = makeTransport()
        try await t.connect(source: SimulatedMIDITransport.source.id, destination: SimulatedMIDITransport.destination.id)
        for r: ReadOnlyRequest in [.identity, .editBuffer, .globals] { try await t.send(r) }
        #expect(await t.receivedRequests == [.identity, .editBuffer, .globals])
    }

    @Test("Unplugged device rejects sends and reports the loss")
    func unplug() async throws {
        let t = makeTransport()
        try await t.connect(source: SimulatedMIDITransport.source.id, destination: SimulatedMIDITransport.destination.id)
        await t.unplug()
        await #expect(throws: TransportError.notConnected) { try await t.send(.editBuffer) }
        #expect(await t.sources().isEmpty)
        await t.plugIn()
        try await t.connect(source: SimulatedMIDITransport.source.id, destination: SimulatedMIDITransport.destination.id)
        try await t.send(.editBuffer)
    }
}
