/** Rebuilds NRPN messages from control changes. State is kept per source, UMP group and channel. */
export type NRPNKey = { source: number; group: number; channel: number };

export type NRPNEventKind =
  /** Data entry MSB then LSB: `value` is (MSB << 7) | LSB. */
  | 'complete'
  /** Data entry MSB with no LSB yet. `value` is null; not a full-resolution value. */
  | 'msbOnly'
  | 'increment'
  | 'decrement';

export type NRPNEvent = {
  key: NRPNKey;
  parameter: number;
  kind: NRPNEventKind;
  value: number | null;
  msb: number | null;
  lsb: number | null;
};

type State = {
  paramMSB: number | null;
  paramLSB: number | null;
  rpnMSB: number | null;
  rpnLSB: number | null;
  /** True when the last selection was an RPN, which suspends NRPN data entry. */
  rpnSelected: boolean;
  dataMSB: number | null;
};

const fresh = (): State => ({ paramMSB: null, paramLSB: null, rpnMSB: null, rpnLSB: null, rpnSelected: false, dataMSB: null });
const keyString = (k: NRPNKey) => `${k.source}/${k.group}/${k.channel}`;
const parameterOf = (s: State) => (s.rpnSelected || s.paramMSB === null || s.paramLSB === null ? null : (s.paramMSB << 7) | s.paramLSB);

export class NRPNParser {
  private states = new Map<string, { key: NRPNKey; state: State }>();

  /** Returns an event when a control change completes or updates an NRPN value; null for selection bytes and unrelated controllers. */
  consume(cc: number, value: number, key: NRPNKey): NRPNEvent | null {
    const id = keyString(key);
    let s = this.states.get(id)?.state ?? fresh();
    let event: NRPNEvent | null = null;
    switch (cc) {
      case 99: s.paramMSB = value; s.rpnSelected = false; s.dataMSB = null; break;
      case 98: s.paramLSB = value; s.rpnSelected = false; s.dataMSB = null; break;
      case 101:
      case 100:
        if (cc === 101) s.rpnMSB = value; else s.rpnLSB = value;
        s.rpnSelected = true;
        s.dataMSB = null;
        // RPN 127/127 is the null RPN: it deselects any parameter.
        if (s.rpnMSB === 127 && s.rpnLSB === 127) s = fresh();
        break;
      case 6: {
        const p = parameterOf(s);
        if (p === null) break;
        s.dataMSB = value;
        event = { key, parameter: p, kind: 'msbOnly', value: null, msb: value, lsb: null };
        break;
      }
      case 38: {
        const p = parameterOf(s);
        if (p === null || s.dataMSB === null) break;
        event = { key, parameter: p, kind: 'complete', value: (s.dataMSB << 7) | value, msb: s.dataMSB, lsb: value };
        break;
      }
      case 96:
      case 97: {
        const p = parameterOf(s);
        if (p === null) break;
        event = { key, parameter: p, kind: cc === 96 ? 'increment' : 'decrement', value: null, msb: null, lsb: null };
        break;
      }
      case 121: s = fresh(); break; // Reset All Controllers
      default: break;
    }
    this.states.set(id, { key, state: s });
    return event;
  }

  reset(source?: number) {
    if (source === undefined) this.states.clear();
    else for (const [id, v] of this.states) if (v.key.source === source) this.states.delete(id);
  }
}

/** The four control changes the Take 5 sends for one parameter, as documented. */
export function nrpnMessages(parameter: number, value: number, channel: number): number[][] {
  const status = 0xb0 | (channel & 0x0f);
  return [[status, 99, (parameter >> 7) & 0x7f], [status, 98, parameter & 0x7f], [status, 6, (value >> 7) & 0x7f], [status, 38, value & 0x7f]];
}
