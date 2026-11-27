import Foundation
import MIDITransport
import Observation
import PatchDomain
import SwiftData
import Take5Core

enum AppTab: Hashable { case patch, library, midi, settings }

@MainActor
@Observable
final class AppModel {
    enum Mode: Equatable { case none, hardware, demo }

    let session = PatchSession()
    let library: PatchLibrary
    private(set) var mode: Mode = .none
    private(set) var simulator: SimulatedMIDITransport?
    var tab: AppTab = .patch
    var message: String?
    var hasChosenStart: Bool {
        didSet { UserDefaults.standard.set(hasChosenStart, forKey: "hasChosenStart") }
    }

    init(inMemory: Bool = false) {
        do {
            library = try PatchLibrary(inMemory: inMemory)
        } catch {
            // A damaged store must not stop inspection; fall back to memory and say so.
            library = try! PatchLibrary(inMemory: true)
            message = "The patch library could not be opened, so changes will not be kept: \(error.localizedDescription)"
        }
        hasChosenStart = !inMemory && UserDefaults.standard.bool(forKey: "hasChosenStart")
    }

    func startDemo() async {
        let transport = SimulatedMIDITransport(device: SimulatedTake5(programs: SimulatedTake5.syntheticPrograms()))
        simulator = transport
        mode = .demo
        hasChosenStart = true
        tab = .patch
        await session.attach(transport)
        do {
            try await session.connectAutomatically()
            try await session.captureEditBuffer()
        } catch {
            message = error.localizedDescription
        }
    }

    func startHardware() async {
        simulator = nil
        mode = .hardware
        hasChosenStart = true
        do {
            await session.attach(try CoreMIDITransport())
        } catch {
            message = error.localizedDescription
            return
        }
        do {
            try await session.connectAutomatically()
            tab = .patch
        } catch {
            // No obvious Take 5: let the person choose endpoints.
            tab = .midi
        }
    }

    func capture() async {
        do {
            try await session.captureEditBuffer()
        } catch {
            message = error.localizedDescription
        }
    }

    func importFiles(_ urls: [URL]) {
        var reports: [String] = []
        for url in urls {
            do {
                reports.append("\(url.lastPathComponent): " + (try library.importFile(url)).summary)
            } catch {
                reports.append("\(url.lastPathComponent): \(error.localizedDescription)")
            }
        }
        hasChosenStart = true
        tab = .library
        message = reports.joined(separator: "\n")
    }

    @discardableResult
    func saveSnapshot(_ captured: CapturedPatch, name: String? = nil) -> StoredPatch? {
        do {
            return try library.save(captured, displayName: name)
        } catch {
            message = error.localizedDescription
            return nil
        }
    }

    func open(_ stored: StoredPatch) {
        guard let captured = stored.captured(schema: session.schema) else {
            message = "This snapshot could not be decoded."
            return
        }
        session.show(captured)
        tab = .patch
    }
}
