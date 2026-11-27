import { channelMessage, type MIDIEvent } from './messages';

/** MIDI 1.0 messages carried in Universal MIDI Packets (MIDI 2.0 specification, message types 1, 2 and 3). */
const SysEx7Status = { complete: 0, start: 1, continue: 2, end: 3 } as const;

/** Splits a SysEx message (with F0 and F7) into 64-bit SysEx7 packets of up to six data bytes each. */
export function sysex7Packets(message: readonly number[], group = 0): number[][] {
  let data = [...message];
  if (data[0] === 0xf0) data = data.slice(1);
  if (data[data.length - 1] === 0xf7) data = data.slice(0, -1);
  const chunks: number[][] = [];
  for (let i = 0; i < Math.max(data.length, 1); i += 6) chunks.push(data.slice(i, i + 6));
  return chunks.map((chunk, i) => {
    const status = chunks.length === 1 ? SysEx7Status.complete : i === 0 ? SysEx7Status.start : i === chunks.length - 1 ? SysEx7Status.end : SysEx7Status.continue;
    const b = [0, 0, 0, 0, 0, 0];
    chunk.forEach((byte, j) => { b[j] = byte & 0x7f; });
    const w0 = (0x3 << 28 | (group & 0xf) << 24 | status << 20 | chunk.length << 16 | b[0] << 8 | b[1]) >>> 0;
    const w1 = (b[2] << 24 | b[3] << 16 | b[4] << 8 | b[5]) >>> 0;
    return [w0, w1];
  });
}

/** A MIDI 1.0 channel voice message as a type 2 packet. */
export const channelVoice = (bytes: readonly number[], group = 0): number[] =>
  [(0x2 << 28 | (group & 0xf) << 24 | bytes[0] << 16 | (bytes[1] ?? 0) << 8 | (bytes[2] ?? 0)) >>> 0];

export const system = (status: number, group = 0): number[] => [(0x1 << 28 | (group & 0xf) << 24 | status << 16) >>> 0];

/** Number of 32-bit words in a packet, from its message type. */
function wordCount(type: number): number {
  if ([0x0, 0x1, 0x2, 0x6, 0x7].includes(type)) return 1;
  if ([0x3, 0x4, 0x8, 0x9, 0xa].includes(type)) return 2;
  if (type === 0xb || type === 0xc) return 3;
  return 4;
}

export type AssemblerOutput = {
  group: number;
  event: MIDIEvent;
  /**
   * When the message's first packet arrived. For SysEx split across callbacks this is earlier than delivery,
   * which lets a reader tell a reply to the current request from leftovers of an earlier transfer.
   */
  startedAt: number;
};

/**
 * Turns UMP words from one source into MIDI events. SysEx is reassembled per group, so a message split across
 * callbacks, or with real-time packets between its parts, comes out whole. Own one per source.
 */
export class UMPAssembler {
  private pending = new Map<number, { bytes: number[]; startedAt: number }>();
  /** Guards against a stream that starts SysEx and never ends it. */
  maximumSysExLength = 65_536;

  consume(words: readonly number[], time: number = Date.now()): AssemblerOutput[] {
    const out: AssemblerOutput[] = [];
    let i = 0;
    while (i < words.length) {
      const w0 = words[i] >>> 0;
      const type = w0 >>> 28;
      const n = wordCount(type);
      if (i + n > words.length) break;
      const group = (w0 >>> 24) & 0xf;
      if (type === 0x1) {
        const status = (w0 >>> 16) & 0xff;
        const d1 = (w0 >>> 8) & 0x7f, d2 = w0 & 0x7f;
        const data = status === 0xf1 || status === 0xf3 ? [d1] : status === 0xf2 ? [d1, d2] : [];
        out.push({ group, event: { kind: 'system', status, data }, startedAt: time });
      } else if (type === 0x2) {
        const message = channelMessage((w0 >>> 16) & 0xff, (w0 >>> 8) & 0x7f, w0 & 0x7f);
        if (message) out.push({ group, event: { kind: 'channel', message }, startedAt: time });
      } else if (type === 0x3) {
        const w1 = words[i + 1] >>> 0;
        const status = (w0 >>> 20) & 0xf;
        const count = (w0 >>> 16) & 0xf;
        const all = [(w0 >>> 8) & 0xff, w0 & 0xff, w1 >>> 24, (w1 >>> 16) & 0xff, (w1 >>> 8) & 0xff, w1 & 0xff];
        const bytes = all.slice(0, count);
        const flush = () => {
          const unfinished = this.pending.get(group);
          if (unfinished) {
            this.pending.delete(group);
            out.push({ group, event: { kind: 'sysex', bytes: unfinished.bytes }, startedAt: unfinished.startedAt });
          }
        };
        if (count > 6) {
          // A SysEx7 packet holds at most six bytes. Abandon the message so it surfaces as malformed.
          flush();
          i += n;
          continue;
        }
        if (status === SysEx7Status.complete) {
          flush();
          out.push({ group, event: { kind: 'sysex', bytes: [0xf0, ...bytes, 0xf7] }, startedAt: time });
        } else if (status === SysEx7Status.start) {
          flush();
          this.pending.set(group, { bytes: [0xf0, ...bytes], startedAt: time });
        } else if (status === SysEx7Status.continue) {
          const p = this.pending.get(group);
          if (!p) {
            // A continuation without a start: report what arrived so it is visible as malformed.
            out.push({ group, event: { kind: 'sysex', bytes }, startedAt: time });
          } else {
            p.bytes.push(...bytes);
            if (p.bytes.length > this.maximumSysExLength) flush();
          }
        } else if (status === SysEx7Status.end) {
          const started = this.pending.get(group);
          if (started) {
            this.pending.delete(group);
            out.push({ group, event: { kind: 'sysex', bytes: [...started.bytes, ...bytes, 0xf7] }, startedAt: started.startedAt });
          } else {
            out.push({ group, event: { kind: 'sysex', bytes: [...bytes, 0xf7] }, startedAt: time });
          }
        }
      }
      // MIDI 2.0 and utility messages are not used by the Take 5.
      i += n;
    }
    return out;
  }

  /** Drops partial SysEx, for example after the source disconnects; returns what was dropped. */
  reset(): number[][] {
    const dropped = [...this.pending.values()].map(p => p.bytes);
    this.pending.clear();
    return dropped;
  }
}
