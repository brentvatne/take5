import Foundation
import Take5Core

let usage = """
fixture-analyzer: inspect Take 5 SysEx files with the app's decoder.

  fixture-analyzer summary <file.syx>...         Messages, types, lengths, addresses, names, warnings
  fixture-analyzer stats <file.syx>...           Per-offset value distribution across all programs
  fixture-analyzer ascii <file.syx> [index]      Printable ASCII runs in each unpacked program
  fixture-analyzer hex <file.syx> [index] [--packed]   Hex dump of one program (unpacked by default)
  fixture-analyzer diff <a.syx> <b.syx> [ia] [ib]       Byte and parameter differences between two programs
  fixture-analyzer decode <file.syx> [index]     Every schema parameter with raw value and confidence
  fixture-analyzer coverage                      Schema coverage numbers

index selects a message in the file (default 0).
"""

struct Fail: Error, CustomStringConvertible { let description: String }

func load(_ path: String) throws -> (bytes: Data, messages: [SysExMessage], stray: Int) {
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    let parsed = SysExParser.parse(data)
    return (data, parsed.messages, parsed.strayByteCount)
}

func dump(_ path: String, _ index: Int) throws -> ProgramDump {
    let messages = try load(path).messages
    guard messages.indices.contains(index) else { throw Fail(description: "\(path) has \(messages.count) messages; no index \(index)") }
    return try ProgramDump(message: messages[index])
}

func sha256(_ data: Data) -> String {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/shasum")
    p.arguments = ["-a", "256"]
    let input = Pipe(), output = Pipe()
    p.standardInput = input
    p.standardOutput = output
    try? p.run()
    input.fileHandleForWriting.write(data)
    try? input.fileHandleForWriting.close()
    p.waitUntilExit()
    return String(data: output.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?.split(separator: " ").first.map(String.init) ?? "?"
}

func summary(_ paths: [String]) throws {
    for path in paths {
        let (data, messages, stray) = try load(path)
        print("\(path)")
        print("  size \(data.count) bytes, sha256 \(sha256(data)), \(messages.count) messages, \(stray) stray bytes")
        var types: [String: Int] = [:]
        for m in messages { types[m.classification.isProgramData ? (m.classification == .editBuffer ? "edit buffer" : "stored program") : m.classification.label, default: 0] += 1 }
        print("  types: " + types.sorted { $0.key < $1.key }.map { "\($0.key) ×\($0.value)" }.joined(separator: ", "))
        for (i, m) in messages.enumerated() {
            guard let d = try? ProgramDump(message: m) else {
                print(String(format: "  %3d  %-30@ frame %5d", i, m.classification.label, m.bytes.count))
                continue
            }
            let bank: String = if case .storedProgram(let b, let p) = d.origin { "bank \(b) prog \(p)" } else { "edit buffer" }
            let name = Patch(dump: d).name
            print(String(format: "  %3d  %-5@ %-18@ frame %5d packed %5d unpacked %5d  %@%@", i, d.addressLabel, bank, m.bytes.count, d.packed.count,
                         d.unpacked.count, name, d.warnings.isEmpty ? "" : "  WARN: " + d.warnings.joined(separator: "; ")))
        }
    }
}

func programs(_ paths: [String]) throws -> [ProgramDump] {
    try paths.flatMap { try load($0).messages.compactMap { try? ProgramDump(message: $0) } }
}

func stats(_ paths: [String]) throws {
    let all = try programs(paths)
    guard let length = all.map(\.unpacked.count).max() else { return }
    print("\(all.count) programs. offset: min max distinct  top values (value×count)")
    var constantZero: [Int] = []
    for i in 0..<length {
        let values = all.compactMap { $0.unpacked.indices.contains(i) ? $0.unpacked[i] : nil }
        var counts: [UInt8: Int] = [:]
        for v in values { counts[v, default: 0] += 1 }
        if counts.count == 1, counts[0] != nil { constantZero.append(i); continue }
        let top = counts.sorted { $0.value > $1.value }.prefix(5).map { "\($0.key)×\($0.value)" }.joined(separator: " ")
        print(String(format: "%5d: %3d %3d %3d  %@", i, values.min()!, values.max()!, counts.count, top))
    }
    print("Always zero (candidate padding): \(ranges(constantZero))")
}

func ranges(_ xs: [Int]) -> String {
    var out: [String] = []
    var start: Int?
    var prev = -2
    for x in xs + [Int.max] {
        if x != prev + 1 {
            if let s = start { out.append(s == prev ? "\(s)" : "\(s)-\(prev)") }
            start = x
        }
        prev = x
    }
    return out.joined(separator: ", ")
}

func ascii(_ path: String, _ only: Int?) throws {
    for (i, m) in try load(path).messages.enumerated() where only == nil || only == i {
        guard let d = try? ProgramDump(message: m) else { continue }
        var runs: [String] = []
        var start: Int?
        for j in 0...d.unpacked.count {
            let printable = j < d.unpacked.count && (0x20...0x7E).contains(d.unpacked[j])
            if printable, start == nil { start = j }
            if !printable, let s = start {
                if j - s >= 4 { runs.append("@\(s) \"\(String(decoding: d.unpacked[s..<j], as: UTF8.self))\"") }
                start = nil
            }
        }
        print("\(i) \(d.addressLabel): " + runs.prefix(4).joined(separator: "  "))
    }
}

func decode(_ path: String, _ index: Int) throws {
    let patch = Patch(dump: try dump(path, index))
    print("\(patch.name)  \(patch.dump.addressLabel)  \(patch.coverage.summary)")
    for v in patch.values {
        let d = v.definition
        print(String(format: "  %-24@ %-22@ raw %-5@ off %-8@ %@", d.id, v.formatted, v.raw.map(String.init) ?? "–",
                     d.storage.offsets.map(String.init).joined(separator: ","), d.confidence.rawValue))
    }
}

let args = Array(CommandLine.arguments.dropFirst())
do {
    switch args.first {
    case "summary" where args.count > 1: try summary(Array(args.dropFirst()))
    case "stats" where args.count > 1: try stats(Array(args.dropFirst()))
    case "ascii" where args.count > 1: try ascii(args[1], args.count > 2 ? Int(args[2]) : nil)
    case "hex" where args.count > 1:
        let d = try dump(args[1], args.count > 2 ? Int(args[2]) ?? 0 : 0)
        print(Hex.dump(args.contains("--packed") ? d.message : d.unpacked))
    case "decode" where args.count > 1: try decode(args[1], args.count > 2 ? Int(args[2]) ?? 0 : 0)
    case "diff" where args.count > 2:
        let a = try dump(args[1], args.count > 3 ? Int(args[3]) ?? 0 : 0)
        let b = try dump(args[2], args.count > 4 ? Int(args[4]) ?? 0 : 0)
        let c = PatchComparison(Patch(dump: a), Patch(dump: b))
        print("\(c.byteDifferences.count) differing program bytes, \(c.unexplainedByteDifferences.count) unexplained")
        for d in c.byteDifferences { print(String(format: "  %5d  %@ → %@%@", d.offset, d.old.map { String(format: "%3d", $0) } ?? "  –", d.new.map { String(format: "%3d", $0) } ?? "–", c.unexplainedByteDifferences.contains(d) ? "  (unexplained)" : "")) }
        print(MarkdownExporter.comparison(c, nameA: c.a.name, nameB: c.b.name))
    case "coverage":
        let s = ParameterSchema.bundled
        let patch = s.patchParameters
        print("Schema \(s.schemaVersion): \(s.parameters.count) parameters (\(patch.count) patch, \(s.parameters.filter { $0.scope == .global }.count) global, \(s.parameters.filter { $0.scope == .transient }.count) transient)")
        for c in MappingConfidence.allCases { print("  \(c.rawValue): \(patch.filter { $0.confidence == c }.count)") }
        print("  Unclaimed offsets below \(s.layout.usedBytes): \(ranges(s.unclaimedOffsets))")
    default:
        print(usage)
        exit(args.isEmpty || args.first == "help" ? 0 : 2)
    }
} catch {
    FileHandle.standardError.write("error: \(error)\n".data(using: .utf8)!)
    exit(1)
}
