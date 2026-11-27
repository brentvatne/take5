/// Sequential's "packed MS bit" format: each group of up to seven data bytes is sent as one byte
/// holding their high bits (bit i belongs to data byte i) followed by the seven low-bit bytes.
public enum SevenBit {
    public static func unpack(_ packed: some Collection<UInt8>) -> [UInt8] {
        var out: [UInt8] = []
        out.reserveCapacity(packed.count * 7 / 8)
        var index = packed.startIndex
        while index != packed.endIndex {
            let high = packed[index]
            index = packed.index(after: index)
            var bit: UInt8 = 0
            while bit < 7, index != packed.endIndex {
                out.append((packed[index] & 0x7F) | (((high >> bit) & 1) << 7))
                index = packed.index(after: index)
                bit += 1
            }
        }
        return out
    }

    /// A final group shorter than seven bytes is sent short; pad the input first for a full group.
    public static func pack(_ data: some Collection<UInt8>) -> [UInt8] {
        var out: [UInt8] = []
        out.reserveCapacity((data.count * 8 + 6) / 7)
        var group: [UInt8] = []
        func flush() {
            guard !group.isEmpty else { return }
            var high: UInt8 = 0
            for (i, byte) in group.enumerated() where byte & 0x80 != 0 { high |= 1 << UInt8(i) }
            out.append(high)
            out.append(contentsOf: group.map { $0 & 0x7F })
            group.removeAll(keepingCapacity: true)
        }
        for byte in data {
            group.append(byte)
            if group.count == 7 { flush() }
        }
        flush()
        return out
    }
}
