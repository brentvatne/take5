/**
 * Sequential's "packed MS bit" format: each group of up to seven data bytes is sent as one byte
 * holding their high bits (bit i belongs to data byte i) followed by the seven low-bit bytes.
 */
export function unpack(packed: readonly number[]): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < packed.length) {
    const high = packed[i++];
    for (let bit = 0; bit < 7 && i < packed.length; bit++, i++) {
      out.push((packed[i] & 0x7f) | (((high >> bit) & 1) << 7));
    }
  }
  return out;
}

/** A final group shorter than seven bytes is sent short; pad the input first for a full group. */
export function pack(data: readonly number[]): number[] {
  const out: number[] = [];
  for (let start = 0; start < data.length; start += 7) {
    const group = data.slice(start, start + 7);
    let high = 0;
    group.forEach((byte, i) => {
      if (byte & 0x80) high |= 1 << i;
    });
    out.push(high, ...group.map(b => b & 0x7f));
  }
  return out;
}
