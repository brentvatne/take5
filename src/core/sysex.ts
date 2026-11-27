import { pack, unpack } from './sevenBit';

export const Take5 = {
  manufacturerID: 0x01,
  modelID: 0x35,
  programByteCount: 4096,
  /** 586 full packing groups: 4,102 bytes, of which the last six are padding. */
  packedProgramLength: 4688,
  /** Larger than any documented Take 5 message; longer input is classified as oversized. */
  maximumMessageLength: 16_384,
  messageType: {
    storedProgram: 0x02,
    editBuffer: 0x03,
    requestStoredProgram: 0x05,
    requestEditBuffer: 0x06,
    requestGlobals: 0x0e,
    globals: 0x0f,
  },
} as const;

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');

/**
 * Sequential numbers banks 1-9 then A-G, and programs 01-16: wire bank 9, program 1 is "A02".
 * Wire banks 0-15 are the user banks; factory files from Sequential use 16-31 for the factory copies.
 */
export function displayAddress(bank: number, program: number): string {
  const number = (bank % 16) + 1;
  const bankName = number < 10 ? String(number) : String.fromCharCode(0x41 + number - 10);
  return (bank >= 16 ? 'F' : '') + bankName + String(program + 1).padStart(2, '0');
}

/** The only messages this app may send to hardware. All of them ask the Take 5 to transmit and change nothing. */
export type ReadOnlyRequest =
  | { kind: 'identity' }
  | { kind: 'editBuffer' }
  | { kind: 'storedProgram'; bank: number; program: number }
  | { kind: 'globals' };

export const Requests = {
  identity: { kind: 'identity' } as ReadOnlyRequest,
  editBuffer: { kind: 'editBuffer' } as ReadOnlyRequest,
  globals: { kind: 'globals' } as ReadOnlyRequest,
  storedProgram: (bank: number, program: number): ReadOnlyRequest => ({ kind: 'storedProgram', bank, program }),
};

export function requestBytes(r: ReadOnlyRequest): number[] {
  switch (r.kind) {
    case 'identity': return [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7];
    case 'editBuffer': return [0xf0, Take5.manufacturerID, Take5.modelID, 0x06, 0xf7];
    case 'storedProgram': return [0xf0, Take5.manufacturerID, Take5.modelID, 0x05, r.bank & 0x7f, r.program & 0x7f, 0xf7];
    case 'globals': return [0xf0, Take5.manufacturerID, Take5.modelID, 0x0e, 0xf7];
  }
}

export function requestLabel(r: ReadOnlyRequest): string {
  switch (r.kind) {
    case 'identity': return 'Identity inquiry';
    case 'editBuffer': return 'Edit buffer request';
    case 'storedProgram': return `Program request ${displayAddress(r.bank, r.program)}`;
    case 'globals': return 'Globals request';
  }
}

export function requestsEqual(a: ReadOnlyRequest, b: ReadOnlyRequest): boolean {
  return requestBytes(a).join() === requestBytes(b).join();
}

/** Byte-level allowlist applied where bytes leave for hardware, independent of how they were built. */
export function requestMatching(bytes: readonly number[]): ReadOnlyRequest | null {
  if (bytes.length === 6 && bytes[0] === 0xf0 && bytes[1] === 0x7e && bytes[2] < 0x80 && bytes[3] === 0x06 && bytes[4] === 0x01 && bytes[5] === 0xf7) {
    return Requests.identity;
  }
  if (!(bytes.length >= 5 && bytes[0] === 0xf0 && bytes[1] === Take5.manufacturerID && bytes[2] === Take5.modelID && bytes[bytes.length - 1] === 0xf7)) return null;
  if (bytes[3] === 0x06 && bytes.length === 5) return Requests.editBuffer;
  if (bytes[3] === 0x0e && bytes.length === 5) return Requests.globals;
  if (bytes[3] === 0x05 && bytes.length === 7 && bytes[4] < 0x80 && bytes[5] < 0x80) return Requests.storedProgram(bytes[4], bytes[5]);
  return null;
}

export const permits = (bytes: readonly number[]) => requestMatching(bytes) !== null;

export class IdentityReply {
  constructor(readonly bytes: number[]) {}
  get deviceChannel() { return this.bytes[2]; }
  get manufacturer() { return this.bytes[5]; }
  /** Everything between the manufacturer ID and the terminator, as sent. */
  get detail() { return this.bytes.slice(6, this.bytes.length - 1); }
  get isTake5() { return this.manufacturer === Take5.manufacturerID && this.detail[0] === Take5.modelID; }
  /**
   * The trailing three bytes, which the specification labels Main OS version high, middle and low.
   * Shown as sent; how they map to a version such as 2.1.0.2 is not documented.
   */
  get versionBytes() { return this.detail.slice(-3); }
  get versionText() { return this.versionBytes.join('.'); }
}

export type SysExClassification =
  | { kind: 'storedProgram'; bank: number; program: number }
  | { kind: 'editBuffer' }
  | { kind: 'globals' }
  | { kind: 'identityReply'; reply: IdentityReply }
  | { kind: 'request'; request: ReadOnlyRequest }
  | { kind: 'otherUniversal' }
  | { kind: 'wrongManufacturer'; id: number }
  | { kind: 'wrongModel'; id: number }
  | { kind: 'unexpectedType'; type: number }
  | { kind: 'missingTerminator' }
  | { kind: 'truncated' }
  | { kind: 'invalidPayloadByte'; offset: number }
  | { kind: 'oversized' };

export const isProgramData = (c: SysExClassification) => c.kind === 'storedProgram' || c.kind === 'editBuffer';
export const isMalformed = (c: SysExClassification) =>
  c.kind === 'missingTerminator' || c.kind === 'truncated' || c.kind === 'invalidPayloadByte' || c.kind === 'oversized';

export function classificationLabel(c: SysExClassification): string {
  switch (c.kind) {
    case 'storedProgram': return `Program dump ${displayAddress(c.bank, c.program)}`;
    case 'editBuffer': return 'Edit buffer dump';
    case 'globals': return 'Globals dump';
    case 'identityReply': return c.reply.isTake5 ? 'Identity reply (Take 5)' : 'Identity reply (other device)';
    case 'request': return requestLabel(c.request);
    case 'otherUniversal': return 'Universal SysEx';
    case 'wrongManufacturer': return `Other manufacturer (${hex2(c.id)})`;
    case 'wrongModel': return `Other Sequential model (${hex2(c.id)})`;
    case 'unexpectedType': return `Unexpected Take 5 message type (${hex2(c.type)})`;
    case 'missingTerminator': return 'Missing terminator';
    case 'truncated': return 'Truncated';
    case 'invalidPayloadByte': return `Invalid payload byte at ${c.offset}`;
    case 'oversized': return 'Oversized';
  }
}

export function classify(bytes: readonly number[]): SysExClassification {
  if (bytes.length > Take5.maximumMessageLength) return { kind: 'oversized' };
  if (!(bytes[0] === 0xf0 && bytes.length >= 2)) return { kind: 'truncated' };
  if (bytes[bytes.length - 1] !== 0xf7) return { kind: 'missingTerminator' };
  for (let i = 1; i < bytes.length - 1; i++) if (bytes[i] >= 0x80) return { kind: 'invalidPayloadByte', offset: i };
  const request = requestMatching(bytes);
  if (request) return { kind: 'request', request };
  if (bytes[1] === 0x7e || bytes[1] === 0x7f) {
    if (bytes.length >= 8 && bytes[3] === 0x06 && bytes[4] === 0x02) return { kind: 'identityReply', reply: new IdentityReply([...bytes]) };
    return { kind: 'otherUniversal' };
  }
  if (bytes[1] !== Take5.manufacturerID) return { kind: 'wrongManufacturer', id: bytes[1] };
  if (bytes.length < 5) return { kind: 'truncated' };
  // The specification prints model 31 for the globals dump and 35 everywhere else; accept either there.
  if (bytes[3] === Take5.messageType.globals && (bytes[2] === Take5.modelID || bytes[2] === 0x31)) return { kind: 'globals' };
  if (bytes[2] !== Take5.modelID) return { kind: 'wrongModel', id: bytes[2] };
  switch (bytes[3]) {
    case Take5.messageType.editBuffer: return { kind: 'editBuffer' };
    case Take5.messageType.storedProgram: return bytes.length >= 7 ? { kind: 'storedProgram', bank: bytes[4], program: bytes[5] } : { kind: 'truncated' };
    default: return { kind: 'unexpectedType', type: bytes[3] };
  }
}

export type SysExMessage = {
  /** The message exactly as received, including F0 and, when present, F7. */
  bytes: number[];
  classification: SysExClassification;
};

export const sysExMessage = (bytes: number[]): SysExMessage => ({ bytes, classification: classify(bytes) });

export type ParseResult = {
  messages: SysExMessage[];
  /** Bytes outside any F0...F7 frame, kept so nothing in a file is silently dropped. */
  strayByteCount: number;
};

/** Splits a file or buffer holding any number of concatenated messages. */
export function parseSysExStream(bytes: Iterable<number>): ParseResult {
  const result: ParseResult = { messages: [], strayByteCount: 0 };
  let current: number[] | null = null;
  for (const byte of bytes) {
    if (byte === 0xf0) {
      if (current) result.messages.push(sysExMessage(current));
      current = [byte];
    } else if (current) {
      current.push(byte);
      if (byte === 0xf7) {
        result.messages.push(sysExMessage(current));
        current = null;
      }
    } else {
      result.strayByteCount += 1;
    }
  }
  if (current) result.messages.push(sysExMessage(current));
  return result;
}

export type DumpOrigin = { kind: 'storedProgram'; bank: number; program: number } | { kind: 'editBuffer' };

export const originsEqual = (a: DumpOrigin, b: DumpOrigin) =>
  a.kind === b.kind && (a.kind === 'editBuffer' || (b.kind === 'storedProgram' && a.bank === b.bank && a.program === b.program));

export class ProgramDumpError extends Error {
  constructor(readonly reason: string) {
    super(`Not program data: ${reason}`);
  }
}

/** One program as it arrived, plus its unpacked bytes. The original message is never modified. */
export class ProgramDump {
  readonly message: number[];
  readonly origin: DumpOrigin;
  /** All unpacked bytes, including any padding after the 4,096 program bytes. */
  readonly unpacked: number[];
  readonly warnings: string[];

  private constructor(message: number[], origin: DumpOrigin, unpacked: number[], warnings: string[]) {
    this.message = message;
    this.origin = origin;
    this.unpacked = unpacked;
    this.warnings = warnings;
  }

  /** Throws ProgramDumpError when the message is not a stored-program or edit-buffer dump. */
  static decode(message: SysExMessage | number[]): ProgramDump {
    const m = Array.isArray(message) ? sysExMessage(message) : message;
    const c = m.classification;
    let origin: DumpOrigin;
    if (c.kind === 'editBuffer') origin = { kind: 'editBuffer' };
    else if (c.kind === 'storedProgram') origin = { kind: 'storedProgram', bank: c.bank, program: c.program };
    else throw new ProgramDumpError(classificationLabel(c));
    const packed = m.bytes.slice(origin.kind === 'editBuffer' ? 4 : 6, m.bytes.length - 1);
    const unpacked = unpack(packed);
    const warnings: string[] = [];
    if (packed.length !== Take5.packedProgramLength) {
      warnings.push(`Packed payload is ${packed.length} bytes; ${Take5.packedProgramLength} expected.`);
    }
    if (unpacked.length < Take5.programByteCount) {
      warnings.push(`Only ${unpacked.length} of ${Take5.programByteCount} program bytes present; parameters beyond them are unavailable.`);
    } else if (unpacked.slice(Take5.programByteCount).some(b => b !== 0)) {
      warnings.push(`Non-zero bytes after the ${Take5.programByteCount} program bytes; kept as received.`);
    }
    return new ProgramDump(m.bytes, origin, unpacked, warnings);
  }

  get headerLength() { return this.origin.kind === 'editBuffer' ? 4 : 6; }
  get packed() { return this.message.slice(this.headerLength, this.message.length - 1); }
  get program() { return this.unpacked.slice(0, Take5.programByteCount); }
  get padding() { return this.unpacked.slice(Take5.programByteCount); }

  get addressLabel() {
    return this.origin.kind === 'editBuffer' ? 'Edit buffer' : displayAddress(this.origin.bank, this.origin.program);
  }

  /**
   * The same packed payload reframed as an edit-buffer message, as the simulator sends it.
   * Never sent to hardware: the outbound policy rejects it.
   */
  get asEditBufferMessage(): number[] {
    return [0xf0, Take5.manufacturerID, Take5.modelID, Take5.messageType.editBuffer, ...this.packed, 0xf7];
  }

  /** Builds a message from raw program bytes. For simulator fixtures and tests only. */
  static encode(program: readonly number[], origin: DumpOrigin): number[] {
    const data = [...program];
    const groups = Math.floor((Math.max(data.length, 1) + 6) / 7);
    while (data.length < groups * 7) data.push(0);
    const header = [0xf0, Take5.manufacturerID, Take5.modelID];
    if (origin.kind === 'editBuffer') header.push(Take5.messageType.editBuffer);
    else header.push(Take5.messageType.storedProgram, origin.bank & 0x7f, origin.program & 0x7f);
    return [...header, ...pack(data), 0xf7];
  }
}

export const decodeProgramDump = ProgramDump.decode;
export const encodeProgram = ProgramDump.encode;
