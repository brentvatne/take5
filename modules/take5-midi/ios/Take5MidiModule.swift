import CoreMIDI
import ExpoModulesCore
import Foundation

/// The read-only requests, built here so JavaScript can never hand the hardware arbitrary bytes.
enum ReadOnlyRequest {
  case identity, editBuffer, globals
  case storedProgram(bank: UInt8, program: UInt8)

  var bytes: [UInt8] {
    switch self {
    case .identity: return [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]
    case .editBuffer: return [0xF0, 0x01, 0x35, 0x06, 0xF7]
    case .globals: return [0xF0, 0x01, 0x35, 0x0E, 0xF7]
    case .storedProgram(let bank, let program): return [0xF0, 0x01, 0x35, 0x05, bank & 0x7F, program & 0x7F, 0xF7]
    }
  }

  /// Byte-level allowlist rechecked just before sending, independent of how the bytes were built.
  static func permits(_ b: [UInt8]) -> Bool {
    if b == [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7] { return true }
    guard b.count >= 5, b[0] == 0xF0, b[1] == 0x01, b[2] == 0x35, b.last == 0xF7 else { return false }
    switch (b[3], b.count) {
    case (0x06, 5), (0x0E, 5): return true
    case (0x05, 7): return b[4] < 0x80 && b[5] < 0x80
    default: return false
    }
  }
}

/// Core MIDI lives on its own thread with a run loop: setup notifications arrive on the run loop that was current
/// when the client was created, and the first Core MIDI call can block on a cold MIDIServer, so it stays off main.
private final class MidiThread: Thread {
  private let ready = DispatchSemaphore(value: 0)
  private var runLoop: CFRunLoop!

  override init() {
    super.init()
    name = "take5.midi"
    qualityOfService = .userInitiated
    start()
    ready.wait()
  }

  override func main() {
    runLoop = CFRunLoopGetCurrent()
    var context = CFRunLoopSourceContext()
    CFRunLoopAddSource(runLoop, CFRunLoopSourceCreate(nil, 0, &context), .defaultMode)
    ready.signal()
    CFRunLoopRun()
  }

  func sync<T>(_ block: @escaping () throws -> T) throws -> T {
    if Thread.current === self { return try block() }
    let done = DispatchSemaphore(value: 0)
    var result: Result<T, Error>!
    CFRunLoopPerformBlock(runLoop, CFRunLoopMode.defaultMode.rawValue) {
      result = Result { try block() }
      done.signal()
    }
    CFRunLoopWakeUp(runLoop)
    done.wait()
    return try result.get()
  }

  func stop() {
    guard let runLoop else { return }
    CFRunLoopStop(runLoop)
  }
}

/// LocalizedError, so the message reaches JavaScript instead of "The operation couldn't be completed".
struct MidiError: LocalizedError, CustomStringConvertible {
  let description: String
  var errorDescription: String? { description }
}

public class Take5MidiModule: Module {
  private let threadLock = NSLock()
  private var thread: MidiThread?
  private var client = MIDIClientRef()
  private var inputPort = MIDIPortRef()
  private var outputPort = MIDIPortRef()
  private var source: MIDIEndpointRef?
  private var sourceID: Int32?
  private var destination: MIDIEndpointRef?
  private var destinationID: Int32?
  private var isSetup = false

  private func ensureThread() -> MidiThread {
    threadLock.lock()
    defer { threadLock.unlock() }
    if let thread { return thread }
    let created = MidiThread()
    thread = created
    return created
  }

  /// Runs on the MIDI thread.
  private func disposeHandles() {
    disconnectOnThread()
    if inputPort != 0 { MIDIPortDispose(inputPort); inputPort = 0 }
    if outputPort != 0 { MIDIPortDispose(outputPort); outputPort = 0 }
    if client != 0 { MIDIClientDispose(client); client = 0 }
    isSetup = false
  }

  /// Runs on the MIDI thread.
  private func setupIfNeeded() throws {
    guard !isSetup else { return }
    var status = MIDIClientCreateWithBlock("Take 5 Inspector" as CFString, &client) { [weak self] notification in
      switch notification.pointee.messageID {
      case .msgSetupChanged:
        // Some USB/BLE drivers report disappearances through setup-changed without msgObjectRemoved.
        self?.checkRemoval()
        self?.sendEvent("onEndpointsChanged", [:])
      case .msgObjectRemoved:
        self?.checkRemoval()
      default:
        break
      }
    }
    guard status == noErr else {
      disposeHandles()
      throw MidiError(description: "MIDIClientCreateWithBlock failed with status \(status)")
    }
    status = MIDIInputPortCreateWithProtocol(client, "Input" as CFString, ._1_0, &inputPort) { [weak self] list, refCon in
      // refCon carries the source unique ID, offset by one so it is never a null pointer.
      let sourceID = Int32(truncatingIfNeeded: Int(bitPattern: refCon) - 1)
      let wordsOffset = MemoryLayout<MIDIEventPacket>.offset(of: \MIDIEventPacket.words)!
      var words: [Double] = []
      for packet in list.unsafeSequence() {
        // Packets are variable-length and wordCount may exceed the declared 64 words, so read exactly wordCount
        // words in place rather than copying the fixed-size struct.
        let count = Int(packet.pointee.wordCount)
        let first = (UnsafeRawPointer(packet) + wordsOffset).assumingMemoryBound(to: UInt32.self)
        let buffer = UnsafeBufferPointer(start: first, count: count)
        var i = 0
        while i < count {
          let w0 = buffer[i]
          let messageType = w0 >> 28
          let packetWords: Int
          switch messageType {
          case 0x0, 0x1, 0x2, 0x6, 0x7: packetWords = 1
          case 0x3, 0x4, 0x8, 0x9, 0xA: packetWords = 2
          case 0xB, 0xC: packetWords = 3
          default: packetWords = 4
          }
          guard i + packetWords <= count else { break }
          // Drop Timing Clock (0xF8) and Active Sensing (0xFE) before crossing the bridge: at 24 PPQN they
          // would otherwise wake JavaScript 48–96 times a second and change nothing the app shows.
          if messageType == 0x1 {
            let statusByte = (w0 >> 16) & 0xFF
            if statusByte == 0xF8 || statusByte == 0xFE {
              i += 1
              continue
            }
          }
          for offset in 0..<packetWords {
            words.append(Double(buffer[i + offset]))
          }
          i += packetWords
        }
      }
      guard !words.isEmpty else { return }
      // Core MIDI calls this block serially, and events reach JavaScript in the order they are sent.
      self?.sendEvent("onWords", ["source": Int(sourceID), "words": words, "timestamp": Date().timeIntervalSince1970 * 1000])
    }
    guard status == noErr else {
      disposeHandles()
      throw MidiError(description: "MIDIInputPortCreateWithProtocol failed with status \(status)")
    }
    status = MIDIOutputPortCreate(client, "Output" as CFString, &outputPort)
    guard status == noErr else {
      disposeHandles()
      throw MidiError(description: "MIDIOutputPortCreate failed with status \(status)")
    }
    isSetup = true
  }

  private func onThread<T>(_ block: @escaping () throws -> T) throws -> T {
    try ensureThread().sync {
      try self.setupIfNeeded()
      return try block()
    }
  }

  private static func describe(_ ref: MIDIEndpointRef) -> [String: Any] {
    func string(_ key: CFString) -> String? {
      var value: Unmanaged<CFString>?
      guard MIDIObjectGetStringProperty(ref, key, &value) == noErr, let value else { return nil }
      return value.takeRetainedValue() as String
    }
    var id: Int32 = 0
    MIDIObjectGetIntegerProperty(ref, kMIDIPropertyUniqueID, &id)
    var out: [String: Any] = ["id": Int(id), "name": string(kMIDIPropertyDisplayName) ?? string(kMIDIPropertyName) ?? "Unnamed"]
    if let manufacturer = string(kMIDIPropertyManufacturer) { out["manufacturer"] = manufacturer }
    return out
  }

  private static func find(_ id: Int32) -> (MIDIObjectRef, MIDIObjectType)? {
    var object = MIDIObjectRef()
    var type = MIDIObjectType.other
    guard MIDIObjectFindByUniqueID(id, &object, &type) == noErr else { return nil }
    return (object, type)
  }

  private func disconnectOnThread() {
    if let source { MIDIPortDisconnectSource(inputPort, source) }
    source = nil
    sourceID = nil
    destination = nil
    destinationID = nil
  }

  private func checkRemoval() {
    let missing = [sourceID, destinationID].compactMap { $0 }.filter { Self.find($0) == nil }
    guard !missing.isEmpty else { return }
    disconnectOnThread()
    sendEvent("onConnectionLost", ["reason": "The Take 5 MIDI endpoint was removed."])
  }

  private func send(_ request: ReadOnlyRequest) throws {
    let bytes = request.bytes
    guard ReadOnlyRequest.permits(bytes) else { throw MidiError(description: "Blocked: only read-only requests may be sent to the Take 5.") }
    try onThread {
      guard let destination = self.destination else { throw MidiError(description: "No MIDI destination is connected.") }
      // SysEx7 UMP packets: up to six data bytes each, status complete/start/continue/end.
      var data = bytes
      data.removeFirst()
      data.removeLast()
      let chunks = stride(from: 0, to: max(data.count, 1), by: 6).map { Array(data[$0..<min($0 + 6, data.count)]) }
      let size = 1024
      let raw = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: MemoryLayout<MIDIEventList>.alignment)
      defer { raw.deallocate() }
      let list = raw.bindMemory(to: MIDIEventList.self, capacity: 1)
      var packet: UnsafeMutablePointer<MIDIEventPacket>? = MIDIEventListInit(list, ._1_0)
      for (i, chunk) in chunks.enumerated() {
        let status: UInt32 = chunks.count == 1 ? 0 : i == 0 ? 1 : i == chunks.count - 1 ? 3 : 2
        var b = [UInt8](repeating: 0, count: 6)
        for (j, byte) in chunk.enumerated() { b[j] = byte }
        let words: [UInt32] = [
          0x3000_0000 | status << 20 | UInt32(chunk.count) << 16 | UInt32(b[0]) << 8 | UInt32(b[1]),
          UInt32(b[2]) << 24 | UInt32(b[3]) << 16 | UInt32(b[4]) << 8 | UInt32(b[5]),
        ]
        guard let current = packet else { throw MidiError(description: "Request too large for one event list.") }
        packet = words.withUnsafeBufferPointer { MIDIEventListAdd(list, size, current, 0, 2, $0.baseAddress!) }
      }
      let status = MIDISendEventList(self.outputPort, destination, list)
      guard status == noErr else { throw MidiError(description: "MIDISendEventList failed with status \(status)") }
    }
  }

  public func definition() -> ModuleDefinition {
    Name("Take5Midi")
    Events("onWords", "onEndpointsChanged", "onConnectionLost")

    AsyncFunction("sources") { () -> [[String: Any]] in
      try self.onThread { (0..<MIDIGetNumberOfSources()).map { Self.describe(MIDIGetSource($0)) } }
    }
    AsyncFunction("destinations") { () -> [[String: Any]] in
      try self.onThread { (0..<MIDIGetNumberOfDestinations()).map { Self.describe(MIDIGetDestination($0)) } }
    }
    AsyncFunction("connect") { (sourceID: Int, destinationID: Int) in
      guard let srcID = Int32(exactly: sourceID), let dstID = Int32(exactly: destinationID) else {
        throw MidiError(description: "Invalid MIDI endpoint identifier.")
      }
      try self.onThread {
        self.disconnectOnThread()
        guard let (src, srcType) = Self.find(srcID), srcType == .source || srcType == .externalSource,
              let (dst, dstType) = Self.find(dstID), dstType == .destination || dstType == .externalDestination
        else { throw MidiError(description: "The selected MIDI endpoint is no longer available.") }
        let status = MIDIPortConnectSource(self.inputPort, src, UnsafeMutableRawPointer(bitPattern: Int(srcID) + 1))
        guard status == noErr else { throw MidiError(description: "MIDIPortConnectSource failed with status \(status)") }
        self.source = src
        self.sourceID = srcID
        self.destination = dst
        self.destinationID = dstID
      }
    }
    AsyncFunction("disconnect") {
      try self.onThread { self.disconnectOnThread() }
    }
    AsyncFunction("requestIdentity") { try self.send(.identity) }
    AsyncFunction("requestEditBuffer") { try self.send(.editBuffer) }
    AsyncFunction("requestGlobals") { try self.send(.globals) }
    AsyncFunction("requestStoredProgram") { (bank: Int, program: Int) in
      // Reject rather than clamp: a clamped value would request a different program than the one asked for.
      guard (0...127).contains(bank), (0...127).contains(program) else {
        throw MidiError(description: "Bank and program must be 0–127.")
      }
      try self.send(.storedProgram(bank: UInt8(bank), program: UInt8(program)))
    }
    OnDestroy {
      self.threadLock.lock()
      let thread = self.thread
      self.thread = nil
      self.threadLock.unlock()
      guard let thread else { return }
      _ = try? thread.sync {
        self.disposeHandles()
      }
      thread.stop()
    }
  }
}
