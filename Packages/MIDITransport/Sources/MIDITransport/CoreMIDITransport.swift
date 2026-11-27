#if canImport(CoreMIDI)
import CoreMIDI
import Foundation
import Take5Core

/// Core MIDI transport using the MIDI 1.0 UMP APIs (`MIDIInputPortCreateWithProtocol`, `MIDISendEventList`).
/// Callbacks copy the words and assemble them in order; events reach the session through an AsyncStream,
/// so nothing touches UI state from a Core MIDI thread.
public final class CoreMIDITransport: MIDITransport, @unchecked Sendable {
    public let kind = TransportKind.hardware
    public let events: AsyncStream<TransportEvent>
    private let continuation: AsyncStream<TransportEvent>.Continuation
    private let receiver: Receiver

    // Core MIDI handles and the selected endpoints. Written only from `connect`/`disconnect`, which the session serialises.
    private var client = MIDIClientRef()
    private var inputPort = MIDIPortRef()
    private var outputPort = MIDIPortRef()
    private var source: MIDIEndpointRef?
    private var sourceID: Int32?
    private var destination: MIDIEndpointRef?
    private var destinationID: Int32?
    private let lock = NSLock()

    /// Assembles incoming data in arrival order. Core MIDI calls the read block on its own thread; the work is done
    /// synchronously there under a lock, so packets are never reordered and a reset cannot interleave with them.
    final class Receiver: @unchecked Sendable {
        private var assemblers: [Int32: UMPAssembler] = [:]
        private let lock = NSLock()
        private let continuation: AsyncStream<TransportEvent>.Continuation

        init(continuation: AsyncStream<TransportEvent>.Continuation) { self.continuation = continuation }

        func receive(_ words: [UInt32], source: Int32, at time: Date) {
            lock.withLock {
                var assembler = assemblers[source] ?? UMPAssembler()
                for output in assembler.consume(words, at: time) {
                    continuation.yield(.received(ReceivedMessage(source: source, output, completedAt: time)))
                }
                assemblers[source] = assembler
            }
        }

        func reset(source: Int32) {
            lock.withLock { assemblers[source] = nil }
        }
    }

    public init(clientName: String = "Take 5 Inspector") throws {
        (events, continuation) = AsyncStream.makeStream(bufferingPolicy: .unbounded)
        receiver = Receiver(continuation: continuation)
        let cont = continuation
        var status = MIDIClientCreateWithBlock(clientName as CFString, &client) { [weak self] notification in
            let id = notification.pointee.messageID
            switch id {
            case .msgSetupChanged:
                cont.yield(.endpointsChanged)
            case .msgObjectRemoved:
                self?.handleRemoval()
            default:
                break
            }
        }
        guard status == noErr else { throw TransportError.coreMIDI("MIDIClientCreateWithBlock", status) }
        let recv = receiver
        status = MIDIInputPortCreateWithProtocol(client, "Input" as CFString, ._1_0, &inputPort) { list, refCon in
            // refCon carries the source unique ID (offset by one so it is never a null pointer).
            let sourceID = Int32(truncatingIfNeeded: Int(bitPattern: refCon) - 1)
            let now = Date()
            var words: [UInt32] = []
            let wordsOffset = MemoryLayout<MIDIEventPacket>.offset(of: \MIDIEventPacket.words)!
            for packet in list.unsafeSequence() {
                // Packets are variable-length and wordCount may exceed the declared 64 words, so read exactly
                // wordCount words from the packet in place rather than copying the fixed-size struct.
                let count = Int(packet.pointee.wordCount)
                let first = (UnsafeRawPointer(packet) + wordsOffset).assumingMemoryBound(to: UInt32.self)
                words.append(contentsOf: UnsafeBufferPointer(start: first, count: count))
            }
            recv.receive(words, source: sourceID, at: now)
        }
        guard status == noErr else { throw TransportError.coreMIDI("MIDIInputPortCreateWithProtocol", status) }
        status = MIDIOutputPortCreate(client, "Output" as CFString, &outputPort)
        guard status == noErr else { throw TransportError.coreMIDI("MIDIOutputPortCreate", status) }
    }

    deinit {
        MIDIPortDispose(inputPort)
        MIDIPortDispose(outputPort)
        MIDIClientDispose(client)
        continuation.finish()
    }

    private static func endpoint(_ ref: MIDIEndpointRef) -> MIDIEndpoint {
        func string(_ key: CFString) -> String? {
            var value: Unmanaged<CFString>?
            guard MIDIObjectGetStringProperty(ref, key, &value) == noErr, let value else { return nil }
            return value.takeRetainedValue() as String
        }
        var id: Int32 = 0
        MIDIObjectGetIntegerProperty(ref, kMIDIPropertyUniqueID, &id)
        return MIDIEndpoint(id: id, name: string(kMIDIPropertyDisplayName) ?? string(kMIDIPropertyName) ?? "Unnamed",
                            manufacturer: string(kMIDIPropertyManufacturer))
    }

    private static func find(_ id: Int32) -> (MIDIObjectRef, MIDIObjectType)? {
        var object = MIDIObjectRef()
        var type = MIDIObjectType.other
        guard MIDIObjectFindByUniqueID(id, &object, &type) == noErr else { return nil }
        return (object, type)
    }

    public func sources() async -> [MIDIEndpoint] {
        (0..<MIDIGetNumberOfSources()).map { Self.endpoint(MIDIGetSource($0)) }
    }

    public func destinations() async -> [MIDIEndpoint] {
        (0..<MIDIGetNumberOfDestinations()).map { Self.endpoint(MIDIGetDestination($0)) }
    }

    public func connect(source sourceID: Int32, destination destinationID: Int32) async throws {
        await disconnect()
        guard let (src, srcType) = Self.find(sourceID), srcType == .source || srcType == .externalSource,
              let (dst, dstType) = Self.find(destinationID), dstType == .destination || dstType == .externalDestination
        else { throw TransportError.endpointNotFound }
        let refCon = UnsafeMutableRawPointer(bitPattern: Int(sourceID) + 1)
        let status = MIDIPortConnectSource(inputPort, src, refCon)
        guard status == noErr else { throw TransportError.coreMIDI("MIDIPortConnectSource", status) }
        lock.withLock {
            source = src
            self.sourceID = sourceID
            destination = dst
            self.destinationID = destinationID
        }
    }

    public func disconnect() async {
        let (src, id) = lock.withLock { () -> (MIDIEndpointRef?, Int32?) in
            defer { source = nil; sourceID = nil; destination = nil; destinationID = nil }
            return (source, sourceID)
        }
        if let src { MIDIPortDisconnectSource(inputPort, src) }
        if let id { receiver.reset(source: id) }
    }

    private func handleRemoval() {
        let (srcID, dstID) = lock.withLock { (sourceID, destinationID) }
        let missing = [srcID, dstID].compactMap { $0 }.filter { Self.find($0) == nil }
        guard !missing.isEmpty else { return }
        continuation.yield(.connectionLost("The Take 5 MIDI endpoint was removed."))
        Task { await disconnect() }
    }

    public func send(_ request: ReadOnlyRequest) async throws {
        let bytes = request.bytes
        // Second, byte-level check: whatever produced the bytes, only the documented read-only requests leave.
        guard OutboundPolicy.permits(bytes) else { throw TransportError.blockedByPolicy }
        guard let (dst, dstID) = lock.withLock({ destination.flatMap { d in destinationID.map { (d, $0) } } }) else {
            throw TransportError.notConnected
        }
        let packets = UMP.sysex7Packets(bytes)
        let size = 1024
        let raw = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: MemoryLayout<MIDIEventList>.alignment)
        defer { raw.deallocate() }
        let list = raw.bindMemory(to: MIDIEventList.self, capacity: 1)
        var packet: UnsafeMutablePointer<MIDIEventPacket>? = MIDIEventListInit(list, ._1_0)
        for words in packets {
            guard let current = packet else { throw TransportError.unavailable("Request too large for one event list.") }
            packet = words.withUnsafeBufferPointer { MIDIEventListAdd(list, size, current, 0, words.count, $0.baseAddress!) }
        }
        let status = MIDISendEventList(outputPort, dst, list)
        guard status == noErr else { throw TransportError.coreMIDI("MIDISendEventList", status) }
        continuation.yield(.sent(request, destination: dstID, at: Date()))
    }
}
#endif
