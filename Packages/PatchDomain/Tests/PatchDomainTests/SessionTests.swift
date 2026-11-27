import Foundation
import MIDITransport
import Testing
import Take5Core
@testable import PatchDomain

@MainActor
func waitUntil(_ timeout: Duration = .seconds(2), _ condition: () -> Bool) async -> Bool {
    let deadline = ContinuousClock.now + timeout
    while !condition() {
        if ContinuousClock.now > deadline { return false }
        try? await Task.sleep(for: .milliseconds(2))
    }
    return true
}

@MainActor
func makeSession(_ behaviour: SimulatedMIDITransport.Behaviour = .immediate, timeout: Duration = .milliseconds(300)) async throws -> (PatchSession, SimulatedMIDITransport) {
    let transport = SimulatedMIDITransport(device: SimulatedTake5(programs: SimulatedTake5.syntheticPrograms()), behaviour: behaviour)
    let session = PatchSession()
    session.timeout = timeout
    await session.attach(transport)
    try await session.connectAutomatically()
    return (session, transport)
}

@MainActor
@Suite("Capture sessions", .serialized)
struct SessionTests {
    @Test("Connect, identify and capture the edit buffer")
    func capture() async throws {
        let (session, _) = try await makeSession()
        #expect(session.connection.isConnected)
        let captured = try await session.captureEditBuffer()
        #expect(captured.origin == .simulatedEditBuffer)
        #expect(captured.patch.name == "Synth Saw Bass")
        #expect(captured.patch.dump.origin == .editBuffer)
        #expect(session.current == captured)
        #expect(await waitUntil { session.identity?.isTake5 == true })
    }

    @Test("Fragmented, delayed responses still capture")
    func fragmented() async throws {
        var b = SimulatedMIDITransport.Behaviour()
        b.latency = .milliseconds(20)
        b.packetsPerFragment = 3
        let (session, _) = try await makeSession(b)
        #expect(try await session.captureEditBuffer().patch.name == "Synth Saw Bass")
    }

    @Test("Timeout when no response arrives")
    func timeout() async throws {
        var b = SimulatedMIDITransport.Behaviour.immediate
        b.dropResponses = true
        let (session, _) = try await makeSession(b, timeout: .milliseconds(100))
        await #expect(throws: PatchSession.CaptureError.timedOut(.milliseconds(100))) { try await session.captureEditBuffer() }
        #expect(session.current == nil)
        #expect(!session.isCapturing)
    }

    @Test("Responses from a different source are not accepted")
    func wrongSource() async throws {
        var b = SimulatedMIDITransport.Behaviour.immediate
        b.respondFromOtherSource = true
        let (session, _) = try await makeSession(b, timeout: .milliseconds(100))
        await #expect(throws: PatchSession.CaptureError.self) { try await session.captureEditBuffer() }
        #expect(session.log.contains { $0.summary.contains("not the selected input") })
    }

    @Test("Duplicate responses are logged and ignored")
    func duplicate() async throws {
        var b = SimulatedMIDITransport.Behaviour.immediate
        b.duplicateResponses = true
        let (session, _) = try await makeSession(b)
        let first = try await session.captureEditBuffer()
        #expect(await waitUntil { session.log.contains { $0.summary.contains("late or duplicate") } })
        #expect(session.current?.id == first.id)
    }

    @Test("Truncated responses fail as malformed")
    func malformed() async throws {
        var b = SimulatedMIDITransport.Behaviour.immediate
        b.truncateResponses = true
        let (session, _) = try await makeSession(b, timeout: .milliseconds(200))
        await #expect(throws: PatchSession.CaptureError.self) { try await session.captureEditBuffer() }
        #expect(session.current == nil)
    }

    @Test("Only one capture at a time; cancellation ends it")
    func busyAndCancel() async throws {
        var b = SimulatedMIDITransport.Behaviour.immediate
        b.dropResponses = true
        let (session, _) = try await makeSession(b, timeout: .seconds(5))
        let task = Task { try await session.captureEditBuffer() }
        #expect(await waitUntil { session.isCapturing })
        await #expect(throws: PatchSession.CaptureError.busy) { try await session.captureEditBuffer() }
        session.cancelCapture()
        await #expect(throws: PatchSession.CaptureError.cancelled) { try await task.value }
        #expect(!session.isCapturing)
    }

    @Test("Disconnection during capture fails it; reconnection works")
    func disconnectReconnect() async throws {
        var b = SimulatedMIDITransport.Behaviour.immediate
        b.dropResponses = true
        let (session, transport) = try await makeSession(b, timeout: .seconds(5))
        let task = Task { try await session.captureEditBuffer() }
        #expect(await waitUntil { session.isCapturing })
        await transport.unplug()
        await #expect(throws: PatchSession.CaptureError.connectionLost) { try await task.value }
        #expect(await waitUntil { if case .lost = session.connection { true } else { false } })
        await transport.plugIn()
        await transport.setBehaviour(.immediate)
        try await session.connectAutomatically()
        #expect(try await session.captureEditBuffer().patch.name == "Synth Saw Bass")
    }

    @Test("Captured state is required before claiming a capture")
    func notConnected() async throws {
        let session = PatchSession()
        await #expect(throws: PatchSession.CaptureError.notConnected) { try await session.captureEditBuffer() }
    }
}

@MainActor
@Suite("Live parameter state", .serialized)
struct LiveStateTests {
    @Test("NRPN updates the inferred state, not the captured dump")
    func liveUpdate() async throws {
        let (session, transport) = try await makeSession()
        let captured = try await session.captureEditBuffer()
        let original = captured.patch.dump.message
        await transport.turn(ParameterSchema.bundled.parameter("filter.cutoff")!, to: 640)
        #expect(await waitUntil { session.live?.changes["filter.cutoff"] != nil })
        #expect(session.live?.currentRaw("filter.cutoff") == 640)
        #expect(session.live?.inferredPatch.raw("filter.cutoff") == 640)
        #expect(session.current?.patch.dump.message == original)
        #expect(session.current?.patch.raw("filter.cutoff") == 180)
        #expect(session.staleReason != nil)
        let context = session.live!.exportContext
        #expect(context.origin == .inferredLiveState)
        #expect(context.liveChanges.contains { $0.id == "filter.cutoff" && $0.new == "640" })
    }

    @Test("Program change invalidates live state")
    func programChange() async throws {
        let (session, transport) = try await makeSession()
        try await session.captureEditBuffer()
        await transport.turn(ParameterSchema.bundled.parameter("filter.cutoff")!, to: 300)
        #expect(await waitUntil { session.live?.changes.isEmpty == false })
        await transport.selectProgram(3)
        #expect(await waitUntil { session.live?.changes.isEmpty == true })
        #expect(session.staleReason?.contains("Program change") == true || session.staleReason?.contains("Bank select") == true)
    }

    @Test("Unknown NRPNs appear in diagnostics")
    func unknownNRPN() async throws {
        let (session, transport) = try await makeSession()
        try await session.captureEditBuffer()
        await transport.sendNRPN(parameter: 3000, value: 5)
        #expect(await waitUntil { session.unknownNRPNs[3000] == 1 })
    }

    @Test("Notes, pressure and bends are logged")
    func performanceLogged() async throws {
        let (session, transport) = try await makeSession()
        await transport.play(note: 64, velocity: 90)
        #expect(await waitUntil { session.log.contains { $0.kind == .note && $0.summary.contains("Note On 64") } })
    }
}

