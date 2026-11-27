// Bun runs these tests; its test types are intentionally not part of the Expo app's TypeScript environment.
// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';

import { hexBytes, hexString } from './hex';
import { Patch } from './patch';
import { pack, unpack } from './sevenBit';
import {
  classificationLabel, classify, displayAddress, parseSysExStream, permits, ProgramDump, requestBytes, requestMatching, Requests, Take5,
  type ReadOnlyRequest,
} from './sysex';

describe('Seven-bit packing', () => {
  test('Every byte value survives in every group position', () => {
    for (let position = 0; position < 7; position++) {
      for (let value = 0; value <= 255; value++) {
        const group = Array(7).fill(0x55);
        group[position] = value;
        const packed = pack(group);
        expect(packed.length).toBe(8);
        expect(packed.every(b => b < 0x80)).toBe(true);
        expect(unpack(packed)).toEqual(group);
      }
    }
  });

  // Vectors worked out by hand from the specification's diagram, not produced by the encoder.
  test('Fixed vector: full group', () => {
    const data = [0x80, 0x01, 0xff, 0x7f, 0x00, 0x81, 0x40];
    const packed = hexBytes('25 00 01 7F 7F 00 01 40')!;
    expect(pack(data)).toEqual(packed);
    expect(unpack(packed)).toEqual(data);
  });

  test('Fixed vector: partial final group', () => {
    const packed = hexBytes('00 41 42 43 44 45 46 47 01 7F 02')!;
    expect(unpack(packed)).toEqual([0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0xff, 0x02]);
    expect(pack([0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0xff, 0x02])).toEqual(packed);
  });

  test('Specification formula: decoded[i] = packed[i+1] | ((packed[0] >> i) & 1) << 7', () => {
    for (let n = 0; n < 200; n++) {
      const packed = Array.from({ length: 8 }, () => Math.floor(Math.random() * 128));
      const decoded = unpack(packed);
      for (let i = 0; i < 7; i++) expect(decoded[i]).toBe(packed[i + 1] | (((packed[0] >> i) & 1) << 7));
    }
  });

  test('Round trip of a full program with padding', () => {
    const program = Array.from({ length: 4096 }, (_, i) => (i * 37) & 0xff);
    const message = ProgramDump.encode(program, { kind: 'storedProgram', bank: 3, program: 9 });
    expect(message.length).toBe(4695);
    const dump = ProgramDump.decode(message);
    expect(dump.program).toEqual(program);
    expect(dump.padding.length).toBe(6);
    expect(dump.warnings).toEqual([]);
  });
});

describe('SysEx framing and classification', () => {
  test('Concatenated messages split, bytes preserved', () => {
    const a = requestBytes(Requests.identity), b = requestBytes(Requests.editBuffer);
    const result = parseSysExStream([0x00, ...a, ...b, 0x42]);
    expect(result.messages.map(m => m.bytes)).toEqual([a, b]);
    expect(result.strayByteCount).toBe(2);
  });

  const cases: [string, string][] = [
    ['F0 01 35 06 F7', 'Edit buffer request'],
    ['F0 01 35 05 00 02 F7', 'Program request 103'],
    ['F0 7E 7F 06 01 F7', 'Identity inquiry'],
    ['F0 41 10 42 F7', 'Other manufacturer (41)'],
    ['F0 01 32 03 00 F7', 'Other Sequential model (32)'],
    ['F0 01 35 7A 00 F7', 'Unexpected Take 5 message type (7A)'],
    ['F0 01 35 03 00 00', 'Missing terminator'],
    ['F0 01 35 03 80 F7', 'Invalid payload byte at 4'],
    ['F0 01 F7', 'Truncated'],
  ];
  for (const [hex, label] of cases) {
    test(`Classifications: ${hex}`, () => {
      expect(classificationLabel(classify(hexBytes(hex)!))).toBe(label);
    });
  }

  test('Oversized messages are classified, not decoded', () => {
    const bytes = [0xf0, ...Array(Take5.maximumMessageLength).fill(0), 0xf7];
    expect(classify(bytes).kind).toBe('oversized');
  });

  test('A truncated program dump decodes with a warning, not invented values', () => {
    const full = ProgramDump.encode(Array(4096).fill(7), { kind: 'editBuffer' });
    const cut = [...full.slice(0, 100), 0xf7];
    const dump = ProgramDump.decode(cut);
    expect(dump.warnings.length).toBe(2);
    const patch = new Patch(dump);
    expect(patch.value('program.name')?.isAvailable).toBe(false);
    expect(patch.raw('mod1.source')).toBeNull();
    expect(patch.raw('osc1.octave')).toBe(7);
  });

  test('Identity reply fields are read from the reply, not converted', () => {
    const c = classify(hexBytes('F0 7E 7F 06 02 01 35 01 00 00 02 01 00 F7')!);
    if (c.kind !== 'identityReply') throw new Error('not identity');
    expect(c.reply.isTake5).toBe(true);
    expect(c.reply.versionBytes).toEqual([2, 1, 0]);
  });

  test('Edit-buffer reframing keeps the packed payload', () => {
    const stored = ProgramDump.decode(ProgramDump.encode(Array(4096).fill(200), { kind: 'storedProgram', bank: 1, program: 2 }));
    const edit = ProgramDump.decode(stored.asEditBufferMessage);
    expect(edit.message.length).toBe(4693);
    expect(edit.packed).toEqual(stored.packed);
    expect(edit.origin).toEqual({ kind: 'editBuffer' });
  });

  test('Display addresses follow the 1-9, A-G scheme', () => {
    expect(displayAddress(0, 0)).toBe('101');
    expect(displayAddress(8, 15)).toBe('916');
    expect(displayAddress(9, 1)).toBe('A02');
    expect(displayAddress(15, 5)).toBe('G06');
    expect(displayAddress(24, 0)).toBe('F901');
  });
});

describe('Outbound safety', () => {
  test('Every permitted request is a documented read-only request', () => {
    const requests: ReadOnlyRequest[] = [Requests.identity, Requests.editBuffer, Requests.globals, Requests.storedProgram(0, 0), Requests.storedProgram(15, 15)];
    for (const r of requests) {
      expect(permits(requestBytes(r))).toBe(true);
      expect(requestMatching(requestBytes(r))).toEqual(r);
    }
  });

  test('Program data, edit buffers, NRPN and other messages are blocked', () => {
    const program = ProgramDump.encode(Array(4096).fill(0), { kind: 'storedProgram', bank: 0, program: 0 });
    const edit = ProgramDump.encode(Array(4096).fill(0), { kind: 'editBuffer' });
    const blocked: number[][] = [
      program, edit,
      [0xb0, 99, 0, 0xb0, 98, 29, 0xb0, 6, 0, 0xb0, 38, 64], // NRPN write
      [0xc0, 5], // program change
      hexBytes('F0 01 35 0F 00 F7')!, // globals dump
      hexBytes('F0 01 35 06 00 F7')!, // edit-buffer request with an extra byte
      hexBytes('F0 01 35 05 00 02 F7 F0 01 35 02 00 02 F7')!, // a request with data appended
      hexBytes('F0 00 01 35 06 F7')!,
      hexBytes('F0 7E 7F 06 02 01 35 F7')!, // identity reply
      hexBytes('F0 01 35 7F F7')!, // unknown type, such as a firmware message
      [],
    ];
    for (const bytes of blocked) {
      if (permits(bytes)) throw new Error(`permitted: ${hexString(bytes.slice(0, 12))}`);
    }
  });
});
