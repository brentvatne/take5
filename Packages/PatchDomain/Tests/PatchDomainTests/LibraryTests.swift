import Foundation
import MIDITransport
import Testing
import Take5Core
@testable import PatchDomain

@MainActor
@Suite("Library and end-to-end", .serialized)
struct LibraryTests {
    let syntheticFile = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        .appendingPathComponent("../../../../Fixtures/Synthetic/synthetic-bank.syx").standardized

    @Test("Importing a multi-program file stores each program with its original bytes")
    func importFile() throws {
        let library = try PatchLibrary(inMemory: true)
        let report = try library.importFile(syntheticFile)
        #expect(report.added.count == 8)
        let stored = try library.all()
        #expect(stored.count == 8)
        let original = SysExParser.parse(try Data(contentsOf: syntheticFile)).messages.map(\.bytes)
        #expect(Set(stored.map { [UInt8]($0.sysex) }) == Set(original))
        #expect(stored.allSatisfy { $0.origin == .importedFile && $0.address.hasPrefix("10") })
    }

    @Test("Non-program messages are skipped and reported")
    func skipped() {
        let data = Data(ReadOnlyRequest.identity.bytes + [0xF0, 0x41, 0x10, 0xF7] + SimulatedTake5.syntheticPrograms()[0].message + [0x00])
        let (patches, report) = PatchImporter.patches(in: data, fileName: "mixed.syx")
        #expect(patches.count == 1)
        #expect(report.skipped.count == 2)
        #expect(report.strayBytes == 1)
    }

    @Test("Metadata: display name, tags, favourite, notes")
    func metadata() throws {
        let library = try PatchLibrary(inMemory: true)
        let captured = CapturedPatch(patch: Patch(dump: SimulatedTake5.syntheticPrograms()[2]), origin: .simulatedEditBuffer)
        let stored = try library.save(captured, displayName: "My lead", tags: ["lead"])
        stored.favorite = true
        stored.notes = "Bright"
        try library.context.save()
        let fetched = try #require(try library.all().first)
        #expect(fetched.title == "My lead")
        #expect(fetched.decodedName == "Synth Sync Lead")
        #expect(fetched.tags == ["lead"] && fetched.favorite && fetched.notes == "Bright")
        #expect(fetched.captured()?.patch.name == "Synth Sync Lead")
    }

    /// The offline end-to-end flow from the specification, through the production session and library code.
    @Test("Capture, save, change, recapture, compare, export, disconnect, reconnect")
    func endToEnd() async throws {
        let (session, transport) = try await makeSession()
        let library = try PatchLibrary(inMemory: true)

        let first = try await session.captureEditBuffer()
        try library.save(first)

        await transport.turn(ParameterSchema.bundled.parameter("filter.cutoff")!, to: 999)
        // Osc 1 Shape's NRPN and stored scales differ, so its change is recorded but not applied to the bytes.
        await transport.sendNRPN(parameter: 10, value: 64)
        #expect(await waitUntil { session.live?.changes.count == 2 })
        #expect(session.live?.changes["osc1.shape"]?.storedRaw == nil)
        #expect(session.live?.inferredPatch.raw("osc1.shape") == first.patch.raw("osc1.shape"))
        #expect(session.log.contains { $0.summary.contains("NRPN 29 Cutoff = 999") })

        let second = try await session.captureEditBuffer()
        try library.save(second)
        #expect(second.patch.raw("filter.cutoff") == 999)
        #expect(session.live?.changes.isEmpty == true)

        let saved = try library.all()
        #expect(saved.count == 2)
        let comparison = PatchComparison(first.patch, second.patch)
        #expect(comparison.changes.map(\.id) == ["filter.cutoff"])
        #expect(comparison.unexplainedByteDifferences.isEmpty)

        let md = MarkdownExporter.patch(second.patch, context: second.exportContext())
        #expect(md.contains("| Cutoff | 999 | 999 | 27,28 | 29 |"))
        let json = try JSONExporter.patch(second.patch, context: second.exportContext())
        #expect(!json.isEmpty)
        #expect(second.patch.dump.message.count == 4693)
        #expect(MarkdownExporter.comparison(comparison, nameA: "A", nameB: "B").contains("+819"))

        await transport.unplug()
        #expect(await waitUntil { !session.connection.isConnected })
        await #expect(throws: PatchSession.CaptureError.notConnected) { try await session.captureEditBuffer() }
        await transport.plugIn()
        try await session.connectAutomatically()
        #expect(try await session.captureEditBuffer().patch.raw("filter.cutoff") == 999)
        // Only read-only requests ever reached the simulated hardware.
        let requests = await transport.receivedRequests
        #expect(requests.allSatisfy { [.identity, .editBuffer].contains($0) })
    }
}
