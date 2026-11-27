export function hexString(bytes: readonly number[], separator = ' '): string {
  return bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(separator);
}

/** Parses hex with any separators, for example "F0 01 35 06 F7". */
export function hexBytes(text: string): number[] | null {
  const digits = text.replace(/[^0-9a-fA-F]/g, '');
  if (digits.length % 2 !== 0) return null;
  const out: number[] = [];
  for (let i = 0; i < digits.length; i += 2) out.push(parseInt(digits.slice(i, i + 2), 16));
  return out;
}

/** Offset, sixteen hex bytes and their printable ASCII per line. */
export function hexDump(bytes: readonly number[], bytesPerLine = 16): string {
  const lines: string[] = [];
  for (let start = 0; start < bytes.length; start += bytesPerLine) {
    const line = bytes.slice(start, start + bytesPerLine);
    const hex = hexString(line).padEnd(bytesPerLine * 3 - 1, ' ');
    const ascii = line.map(b => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.')).join('');
    lines.push(String(start).padStart(6, '0') + '  ' + hex + '  ' + ascii);
  }
  return lines.join('\n');
}

export type ByteDifference = {
  offset: number;
  /** null when the offset is past the end of that side. */
  old: number | null;
  new: number | null;
};

export function byteDiff(a: readonly number[], b: readonly number[]): ByteDifference[] {
  const out: ByteDifference[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = i < a.length ? a[i] : null;
    const y = i < b.length ? b[i] : null;
    if (x !== y) out.push({ offset: i, old: x, new: y });
  }
  return out;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 with padding. Local so app code needs no Buffer. */
export function base64Encode(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    out += b === undefined ? '=' : ALPHABET[(n >> 6) & 63];
    out += c === undefined ? '=' : ALPHABET[n & 63];
  }
  return out;
}

export function base64Decode(text: string): number[] {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    buffer = (buffer << 6) | ALPHABET.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return out;
}
