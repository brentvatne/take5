import Foundation

public enum Hex {
    public static func string(_ bytes: some Sequence<UInt8>, separator: String = " ") -> String {
        bytes.map { String(format: "%02X", $0) }.joined(separator: separator)
    }

    /// Parses hex with any separators, for example "F0 01 35 06 F7".
    public static func bytes(_ text: String) -> [UInt8]? {
        let digits = text.filter(\.isHexDigit)
        guard digits.count.isMultiple(of: 2) else { return nil }
        var out: [UInt8] = []
        var index = digits.startIndex
        while index < digits.endIndex {
            let next = digits.index(index, offsetBy: 2)
            guard let byte = UInt8(digits[index..<next], radix: 16) else { return nil }
            out.append(byte)
            index = next
        }
        return out
    }

    /// Offset, sixteen hex bytes and their printable ASCII per line.
    public static func dump(_ bytes: [UInt8], bytesPerLine: Int = 16) -> String {
        stride(from: 0, to: bytes.count, by: bytesPerLine).map { start in
            let line = bytes[start..<min(start + bytesPerLine, bytes.count)]
            let hex = string(line).padding(toLength: bytesPerLine * 3 - 1, withPad: " ", startingAt: 0)
            let ascii = String(line.map { (0x20...0x7E).contains($0) ? Character(UnicodeScalar($0)) : "." })
            return String(format: "%06d  ", start) + hex + "  " + ascii
        }.joined(separator: "\n")
    }
}

public struct ByteDifference: Sendable, Equatable, Codable {
    public let offset: Int
    /// nil when the offset is past the end of that side.
    public let old: UInt8?
    public let new: UInt8?
}

public enum ByteDiff {
    public static func compare(_ a: [UInt8], _ b: [UInt8]) -> [ByteDifference] {
        (0..<max(a.count, b.count)).compactMap { i in
            let x = i < a.count ? a[i] : nil, y = i < b.count ? b[i] : nil
            return x == y ? nil : ByteDifference(offset: i, old: x, new: y)
        }
    }
}
