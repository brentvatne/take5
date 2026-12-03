import type { CaptureOrigin } from '../core/export';
import { hexString } from '../core/hex';
import { Patch } from '../core/patch';
import { bundledSchema, enumLabel, isMapped, sameRange, unmappedChanges, type ParameterDefinition, type ParameterSchema } from '../core/schema';
import {
  classificationLabel, IdentityReply, isMalformed, isProgramData, ProgramDump, requestBytes, requestLabel, Requests, sysExMessage,
} from '../core/sysex';
import { describeChannelMessage, looksLikeTake5, TransportError, type ChannelMessage, type MIDIEndpoint, type ReceivedMessage, type TransportEvent } from '../midi/messages';
import { NRPNParser, type NRPNEvent } from '../midi/nrpn';
import type { MIDITransport } from '../midi/transport';
import { CapturedPatch, LiveChange, LiveState } from './live';

export type LogDirection = 'In' | 'Out' | 'Info' | 'Error';
export type LogKind = 'SysEx' | 'NRPN' | 'CC' | 'Note' | 'Pressure' | 'Bend' | 'Program' | 'System' | 'Status';
export const LOG_KINDS: LogKind[] = ['SysEx', 'NRPN', 'CC', 'Note', 'Pressure', 'Bend', 'Program', 'System', 'Status'];

export type LogEntry = {
  id: number;
  /** ms since the epoch */
  timestamp: number;
  direction: LogDirection;
  kind: LogKind;
  summary: string;
  bytes: number[];
  source: string | null;
};

/** Why the current patch may no longer match the Take 5. The Patch screen names each one. */
export const StaleReason = {
  disconnected: 'Disconnected from the Take 5.',
  connectionLost: 'Connection lost; the patch on the Take 5 may have changed.',
  bankSelect: 'Bank select received; the Take 5 may have loaded another program.',
  programChange: 'Program change received; the Take 5 may have loaded another program.',
} as const;

/** Values an event may carry. Events never carry a patch's name or its whole data, only single parameter values. */
export type EventAttributes = Record<string, string | number | boolean>;

export type ConnectionState =
  | { kind: 'disconnected' }
  | { kind: 'connected'; source: MIDIEndpoint; destination: MIDIEndpoint }
  | { kind: 'lost'; reason: string };

export const isConnected = (c: ConnectionState) => c.kind === 'connected';

export type CaptureErrorKind = 'busy' | 'notConnected' | 'timedOut' | 'cancelled' | 'connectionLost' | 'malformed';

export class CaptureError extends Error {
  constructor(readonly kind: CaptureErrorKind, readonly detail?: string | number) {
    super(CaptureError.describe(kind, detail));
    this.name = 'CaptureError';
  }

  static describe(kind: CaptureErrorKind, detail?: string | number): string {
    switch (kind) {
      case 'busy': return 'A read is already in progress.';
      case 'notConnected': return 'Connect to a Take 5 first.';
      case 'timedOut': return `No edit buffer arrived within ${Math.floor(Number(detail ?? 0) / 1000)} seconds. Check that MIDI SysEx is on and the SysEx cable is set to USB.`;
      case 'cancelled': return 'Read cancelled.';
      case 'connectionLost': return 'The connection was lost during the read.';
      case 'malformed': return `The Take 5 sent a malformed response: ${detail}.`;
    }
  }
}

type Pending = {
  id: number;
  resolve: (c: CapturedPatch) => void;
  reject: (e: Error) => void;
  /** Replies whose first packet arrived before this belong to an earlier request. */
  requestedAt: number;
  timer: ReturnType<typeof setTimeout>;
  /** A check read: in the background, compared with the knob changes, never shown. */
  check: boolean;
};

type ReadTrigger = 'user' | 'programChange' | 'check';

/**
 * Connection, capture and live state for one Take 5. A plain class: React reads it with
 * `useSyncExternalStore(session.subscribe, session.getVersion)` and re-renders when `version` changes.
 * Fields are public for reading; only the session changes them.
 */
export class PatchSession {
  transport: MIDITransport | null = null;
  connection: ConnectionState = { kind: 'disconnected' };
  sources: MIDIEndpoint[] = [];
  destinations: MIDIEndpoint[] = [];
  identity: IdentityReply | null = null;
  isCapturing = false;
  lastError: string | null = null;
  current: CapturedPatch | null = null;
  live: LiveState | null = null;
  /** Why the current patch may no longer match the hardware. */
  staleReason: string | null = null;
  log: LogEntry[] = [];
  unknownNRPNs = new Map<number, number>();
  /** ms */
  timeout = 5000;
  /** Increments on every change, for useSyncExternalStore. */
  version = 0;
  /**
   * How long to wait after the last Program Change or Bank Select before reading the new patch. Selecting a program
   * on the Take 5 sends both, and turning the program knob sends a burst; one read follows the burst.
   */
  rereadDelay = 300;
  /**
   * How long after the last knob change to make a check read: a read in the background that the screen never shows,
   * compared with the knob changes so the events show which NRPN numbers and scales are wrong.
   */
  checkDelay = 1500;
  /** Receives events worth counting across devices: connects, slow messages, data the schema does not expect, and reads. */
  onEvent: ((name: string, attributes: EventAttributes) => void) | null = null;

  private _logPaused = false;
  private pending: Pending | null = null;
  /**
   * Send times of edit-buffer requests not yet answered. Replies carry no request ID but arrive in request order,
   * so a reply that arrives while an earlier request is outstanding answers that earlier one (for example a
   * capture that was cancelled). Requests older than `timeout` count as lost.
   */
  private unansweredRequests: number[] = [];
  private unsubscribe: (() => void) | null = null;
  private nrpn = new NRPNParser();
  private nextLogID = 0;
  private nextCaptureID = 0;
  private readonly logLimit = 2000;
  private listeners = new Set<() => void>();
  /** Milliseconds from each recent message's arrival at Core MIDI to the app handling it, newest last. */
  private delays: number[] = [];
  private rereadTimer: ReturnType<typeof setTimeout> | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last check read and when it was requested; later checks compare with it, not with the read shown. */
  private checked: { patch: Patch; at: number } | null = null;
  /** Keys of events sent once per launch, such as one unknown NRPN number. */
  private reported = new Set<string>();
  private lastSlowReport = 0;
  private readonly byNrpn: Map<number, ParameterDefinition>;

  constructor(readonly schema: ParameterSchema = bundledSchema) {
    this.byNrpn = new Map();
    for (const p of schema.parameters) {
      if (p.nrpn !== null && !this.byNrpn.has(p.nrpn)) this.byNrpn.set(p.nrpn, p);
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getVersion = () => this.version;

  private notifyScheduled = false;

  /** Bumps the version at once and notifies listeners once per task, so a burst of MIDI renders once. */
  private changed() {
    this.version += 1;
    if (this.notifyScheduled) return;
    this.notifyScheduled = true;
    queueMicrotask(() => {
      this.notifyScheduled = false;
      for (const l of [...this.listeners]) l();
    });
  }

  get isSimulated() { return this.transport?.kind === 'simulated'; }

  get logPaused() { return this._logPaused; }
  set logPaused(v: boolean) {
    this._logPaused = v;
    this.changed();
  }

  setTimeoutMs(ms: number) {
    this.timeout = ms;
    this.changed();
  }

  // Transport

  async attach(transport: MIDITransport) {
    await this.detach();
    this.transport = transport;
    this.unsubscribe = transport.subscribe(e => this.handle(e));
    await this.refreshEndpoints();
    this.record('Info', 'Status', `Using ${transport.kind === 'simulated' ? 'simulated Take 5' : 'Core MIDI'}`);
  }

  async detach() {
    await this.disconnect();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.transport = null;
    this.sources = [];
    this.destinations = [];
    this.changed();
  }

  async refreshEndpoints() {
    const t = this.transport;
    if (!t) return;
    this.sources = await t.sources();
    this.destinations = await t.destinations();
    this.changed();
  }

  async connect(source: MIDIEndpoint, destination: MIDIEndpoint) {
    const t = this.transport;
    if (!t) throw new TransportError('notConnected');
    // Drop everything tied to the previous endpoints first: identity, live state, unanswered requests and any
    // pending capture. A failed connect then leaves the session disconnected, matching the native side.
    await this.disconnect();
    try {
      await t.connect(source.id, destination.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.lastError = message;
      this.record('Error', 'Status', `Connect failed: ${message}`);
      this.reportConnect('failed', { reason: error instanceof TransportError ? error.kind : 'other' });
      throw error;
    }
    this.connection = { kind: 'connected', source, destination };
    this.reportConnect('connected', { take5: looksLikeTake5(source) && looksLikeTake5(destination) });
    this.lastError = null;
    this.nrpn.reset();
    this.record('Info', 'Status', `Connected: in ${source.name}, out ${destination.name}`);
    // Identity is diagnostic only; failure must not block manual use.
    void this.requestIdentity();
  }

  /**
   * Connects to the endpoints named Take 5 (or the simulator). Any other port, even the only one, is left for the
   * user to pick: iOS always lists its network session, which would connect with nothing to answer.
   */
  async connectAutomatically() {
    await this.refreshEndpoints();
    const src = this.sources.find(looksLikeTake5);
    const dst = this.destinations.find(looksLikeTake5);
    if (!src || !dst) {
      this.reportConnect('noTake5', {});
      throw new TransportError('endpointNotFound');
    }
    await this.connect(src, dst);
  }

  async disconnect() {
    await this.transport?.disconnect();
    if (isConnected(this.connection)) this.record('Info', 'Status', 'Disconnected');
    this.connection = { kind: 'disconnected' };
    this.identity = null;
    this.unansweredRequests = [];
    this.cancelReread();
    this.cancelCheck();
    this.failPending(new CaptureError('connectionLost'));
    this.invalidateLive(StaleReason.disconnected);
    this.changed();
  }

  async requestIdentity() {
    const t = this.transport;
    if (!t || !isConnected(this.connection)) return;
    try {
      await t.send(Requests.identity);
    } catch (error) {
      this.record('Error', 'Status', `Identity request failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Capture

  /** Requests the edit buffer and waits for the matching response from the connected source. */
  captureEditBuffer(trigger: 'user' | 'programChange' = 'user'): Promise<CapturedPatch> {
    if (!this.transport || !isConnected(this.connection)) return Promise.reject(new CaptureError('notConnected'));
    // A check read gives way to a read that shows. Its reply, if it still comes, answers an earlier request and is ignored.
    if (this.pending?.check) this.fail(this.pending.id, new CaptureError('cancelled'));
    if (this.pending) return Promise.reject(new CaptureError('busy'));
    // A read the user asks for replaces the automatic ones.
    this.cancelReread();
    this.cancelCheck();
    this.isCapturing = true;
    this.changed();
    return this.request(trigger);
  }

  private request(trigger: ReadTrigger): Promise<CapturedPatch> {
    const t = this.transport!;
    const check = trigger === 'check';
    const id = ++this.nextCaptureID;
    const timeout = this.timeout;
    const promise = new Promise<CapturedPatch>((resolve, reject) => {
      // Registered before the request goes out, so a fast reply cannot be missed.
      // The deadline runs from registration, not from when `send` returns.
      const timer = setTimeout(() => this.fail(id, new CaptureError('timedOut', timeout)), timeout);
      this.pending = { id, resolve, reject, requestedAt: Date.now(), timer, check };
      void (async () => {
        const sentAt = Date.now();
        this.unansweredRequests.push(sentAt);
        try {
          await t.send(Requests.editBuffer);
        } catch (error) {
          const idx = this.unansweredRequests.lastIndexOf(sentAt);
          if (idx >= 0) this.unansweredRequests.splice(idx, 1);
          this.fail(id, error instanceof Error ? error : new Error(String(error)));
        }
      })();
    });
    const started = Date.now();
    promise.then(
      captured => {
        const warnings = captured.patch.dump.warnings;
        this.report('read.finished', { trigger, durationMs: Date.now() - started, decoderWarnings: warnings.length, ...(warnings.length ? { warnings: warnings.join(' ') } : {}) });
        this.reportUnexpectedValues(captured.patch);
      },
      (error: unknown) => this.report('read.failed', {
        trigger,
        reason: error instanceof CaptureError ? error.kind : 'transport',
        ...(error instanceof CaptureError && error.detail !== undefined ? { detail: String(error.detail) } : {}),
      }),
    );
    return promise;
  }

  /**
   * Reads the edit buffer again once a burst of program changes ends, when the patch shown was read from this Take 5.
   * A read still running may answer with the old program, so the new read waits for it.
   */
  private scheduleReread() {
    const origin = this.current?.origin;
    if (origin !== 'hardwareEditBuffer' && origin !== 'simulatedEditBuffer') return;
    this.cancelReread();
    this.rereadTimer = setTimeout(() => {
      this.rereadTimer = null;
      if (!isConnected(this.connection)) return;
      if (this.pending) {
        this.scheduleReread();
        return;
      }
      // A failed read is already in the log, and the Patch screen still says the program changed.
      this.captureEditBuffer('programChange').catch(() => {});
    }, this.rereadDelay);
  }

  /** Makes a check read once the knobs have been still for `checkDelay`, after any read already running. */
  private scheduleCheck() {
    this.cancelCheck();
    this.checkTimer = setTimeout(() => {
      this.checkTimer = null;
      if (!isConnected(this.connection) || !this.live) return;
      if (this.pending) {
        this.scheduleCheck();
        return;
      }
      // A failed check changes nothing the user sees; read.failed reports it.
      this.request('check').catch(() => {});
    }, this.checkDelay);
  }

  private cancelCheck() {
    if (this.checkTimer !== null) clearTimeout(this.checkTimer);
    this.checkTimer = null;
  }

  private cancelReread() {
    if (this.rereadTimer !== null) clearTimeout(this.rereadTimer);
    this.rereadTimer = null;
  }

  /** Whether a read follows a program change that just arrived. */
  get rereadScheduled() { return this.rereadTimer !== null; }

  cancelCapture() { this.failPending(new CaptureError('cancelled')); }

  private failPending(error: Error) {
    if (this.pending) this.fail(this.pending.id, error);
  }

  private fail(id: number, error: Error) {
    const p = this.pending;
    if (!p || p.id !== id) return;
    clearTimeout(p.timer);
    this.pending = null;
    if (p.check) {
      this.record('Info', 'Status', `Check read stopped: ${error.message}`);
    } else {
      this.isCapturing = false;
      this.lastError = error.message;
      this.record('Error', 'Status', `Read failed: ${error.message}`);
    }
    p.reject(error);
  }

  /**
   * Installs the capture before anything else is handled: a program change in the same Core MIDI callback must
   * see the new patch as live, not have the old one reinstated after it.
   */
  private resolvePending(p: Pending, captured: CapturedPatch) {
    clearTimeout(p.timer);
    this.pending = null;
    if (this.live) this.checkLive(this.live, captured);
    if (p.check) {
      this.checked = { patch: captured.patch, at: p.requestedAt };
      p.resolve(captured);
      return;
    }
    this.setCurrent(captured, true);
    this.isCapturing = false;
    this.changed();
    p.resolve(captured);
  }

  /**
   * Compares a read with what the knob changes since the previous read or check predicted, so data from real hardware
   * shows which NRPN numbers and scales are wrong: a change whose value the read does not confirm, a change on an
   * unknown scale (shown as "NRPN x") with the stored value it stands for, or a stored value that changed with no NRPN.
   * Bytes no parameter decodes are compared too, so an edit the app cannot show still names the bytes it changed.
   */
  private checkLive(live: LiveState, captured: CapturedPatch) {
    const since = this.checked ?? { patch: live.base.patch, at: -Infinity };
    for (const d of this.schema.parameters) {
      if (d.scope !== 'patch') continue;
      const latest = live.changes.get(d.id);
      const change = latest && latest.receivedAt >= since.at ? latest : undefined;
      const before = since.patch.raw(d.id), after = captured.patch.raw(d.id);
      if (!change && before === after) continue;
      const expected = change ? live.currentRaw(d.id) : null;
      this.report('read.live_check', {
        parameter: d.id,
        matched: expected !== null && expected === after,
        ...(d.nrpn !== null ? { nrpn: d.nrpn } : {}),
        ...(change ? { nrpnValue: change.nrpnValue } : {}),
        ...(expected !== null ? { expected } : {}),
        ...(before !== null ? { before } : {}),
        ...(after !== null ? { after } : {}),
      });
    }
    const bytes = unmappedChanges(since.patch.dump.program, captured.patch.dump.program, this.schema);
    // Recording a sequence rewrites hundreds of bytes; the first few and the count are enough to see where.
    for (const b of bytes.slice(0, 16)) {
      this.report('read.byte_changed', { offset: b.offset, before: b.before, after: b.after, changedBytes: bytes.length, ...(b.region ? { region: b.region } : {}) });
    }
  }

  /** Values a read holds that the schema does not expect: past the stored range, or an enum value with no name. */
  private reportUnexpectedValues(patch: Patch) {
    for (const v of patch.values) {
      if (v.raw === null) continue;
      const e = v.definition.display.kind === 'enum' ? this.schema.enums[v.definition.display.enum ?? ''] : undefined;
      const reason = v.outOfRange ? 'outOfRange' : e && enumLabel(e, v.raw) === null ? 'unnamed' : null;
      if (reason) this.reportOnce(`value ${v.id} ${v.raw}`, 'read.unexpected_value', { parameter: v.id, value: v.raw, reason });
    }
  }

  /**
   * Shows a patch that did not come from the connected hardware, such as an imported file. Sends nothing.
   * Knob changes are not tracked for it, because the Take 5's edit buffer may hold something else.
   */
  show(captured: CapturedPatch) {
    this.setCurrent(captured, false);
    this.changed();
  }

  /**
   * Live state exists only for a patch captured from the connected Take 5 and is dropped as soon as the
   * edit buffer may no longer match it.
   */
  private setCurrent(captured: CapturedPatch, tracksLive: boolean) {
    this.current = captured;
    this.live = tracksLive ? new LiveState(captured) : null;
    this.checked = null;
    this.staleReason = null;
  }

  private invalidateLive(reason: string) {
    if (!this.live) return;
    this.live = null;
    this.staleReason = reason;
  }

  // Incoming

  private handle(event: TransportEvent) {
    // Timing clock and active sensing arrive many times a second and change nothing the app shows.
    if (event.kind === 'received' && event.message.event.kind === 'system' && (event.message.event.status === 0xf8 || event.message.event.status === 0xfe)) return;
    switch (event.kind) {
      case 'received':
        this.handleMessage(event.message);
        break;
      case 'sent':
        this.record('Out', 'SysEx', requestLabel(event.request), requestBytes(event.request), null, event.at);
        break;
      case 'endpointsChanged':
        void this.refreshEndpoints();
        break;
      case 'connectionLost':
        this.connection = { kind: 'lost', reason: event.reason };
        this.identity = null;
        this.unansweredRequests = [];
        this.cancelReread();
        this.cancelCheck();
        this.record('Error', 'Status', event.reason);
        this.report('midi.connection_lost', { reading: this.pending !== null });
        this.failPending(new CaptureError('connectionLost'));
        this.invalidateLive(StaleReason.connectionLost);
        break;
      case 'error':
        this.record('Error', 'Status', event.message);
        break;
    }
    this.changed();
  }

  private get selectedSource(): MIDIEndpoint | null {
    return this.connection.kind === 'connected' ? this.connection.source : null;
  }

  /**
   * How long recent messages waited between arriving at Core MIDI and the app handling them: the median and the
   * slowest of the last 200. A long wait means the app is behind; a short one puts any lag before the message arrived.
   */
  get messageDelay(): { median: number; slowest: number; count: number } | null {
    if (this.delays.length === 0) return null;
    const sorted = [...this.delays].sort((a, b) => a - b);
    return { median: sorted[Math.floor(sorted.length / 2)], slowest: sorted[sorted.length - 1], count: sorted.length };
  }

  private handleMessage(m: ReceivedMessage) {
    const delay = Math.max(0, Date.now() - m.timestamp);
    this.delays.push(delay);
    if (this.delays.length > 200) this.delays.shift();
    // A message that waited this long shows as lag on a knob. One report a minute is enough to see how often.
    if (delay >= 100 && m.timestamp - this.lastSlowReport >= 60_000) {
      this.lastSlowReport = m.timestamp;
      this.report('midi.slow_message', { delayMs: delay, medianMs: this.messageDelay!.median, messages: this.delays.length });
    }
    const fromSelected = m.source === this.selectedSource?.id;
    const sourceName = this.sources.find(s => s.id === m.source)?.name ?? `source ${m.source}`;
    const e = m.event;
    switch (e.kind) {
      case 'sysex': {
        const sysex = sysExMessage(e.bytes);
        const c = sysex.classification;
        this.record('In', 'SysEx', `${classificationLabel(c)}, ${e.bytes.length} bytes`, e.bytes, sourceName, m.timestamp);
        if (!fromSelected) {
          if (isProgramData(c)) this.record('Info', 'Status', `Ignored program data from ${sourceName}: not the selected input.`);
          return;
        }
        if (c.kind === 'identityReply') {
          this.identity = c.reply;
        } else if (c.kind === 'editBuffer') {
          this.unansweredRequests = this.unansweredRequests.filter(t => m.timestamp - t <= this.timeout);
          const p = this.pending;
          // A reply that began before the pending request was sent answers an earlier one, even when that request
          // has already aged out of the queue (a capture that timed out just before this retry).
          const beganBeforeRequest = p !== null && m.startedAt < p.requestedAt;
          const answersEarlierRequest = beganBeforeRequest || this.unansweredRequests.length > 1;
          if (this.unansweredRequests.length > (beganBeforeRequest ? 1 : 0)) this.unansweredRequests.shift();
          if (!p || answersEarlierRequest) {
            this.record('Info', 'Status', 'Ignored an edit buffer that answers an earlier or cancelled request, or none (late or duplicate).');
            return;
          }
          try {
            const dump = ProgramDump.decode(sysex);
            for (const w of dump.warnings) this.record('Error', 'Status', `Decoder: ${w}`);
            const origin: CaptureOrigin = this.transport?.kind === 'simulated' ? 'simulatedEditBuffer' : 'hardwareEditBuffer';
            this.resolvePending(p, new CapturedPatch(new Patch(dump, this.schema), origin, m.timestamp, this.identity?.versionText ?? null));
          } catch (error) {
            this.fail(p.id, new CaptureError('malformed', String(error)));
          }
        } else if (isMalformed(c)) {
          // Leftovers of an earlier, interrupted transfer must not fail the current request.
          const p = this.pending;
          if (p && m.startedAt >= p.requestedAt) this.fail(p.id, new CaptureError('malformed', classificationLabel(c)));
        }
        return;
      }
      case 'channel':
        this.handleChannel(e.message, m, sourceName, fromSelected);
        return;
      case 'system':
        // Timing clock and active sensing would flood the log.
        if (e.status !== 0xf8 && e.status !== 0xfe) {
          this.record('In', 'System', `System ${e.status.toString(16).toUpperCase().padStart(2, '0')}`, [e.status, ...e.data], sourceName, m.timestamp);
        }
        return;
    }
  }

  private handleChannel(msg: ChannelMessage, m: ReceivedMessage, sourceName: string, fromSelected: boolean) {
    const kind: LogKind = msg.kind === 'noteOn' || msg.kind === 'noteOff' ? 'Note'
      : msg.kind === 'polyPressure' || msg.kind === 'channelPressure' ? 'Pressure'
        : msg.kind === 'pitchBend' ? 'Bend'
          : msg.kind === 'programChange' ? 'Program' : 'CC';
    if (msg.kind === 'controlChange') {
      const key = { source: m.source, group: m.group, channel: msg.channel };
      if ([99, 98, 6, 38, 96, 97, 100, 101].includes(msg.controller)) {
        const event = this.nrpn.consume(msg.controller, msg.value, key);
        if (event) this.handleNRPN(event, sourceName, fromSelected, m.timestamp);
        return;
      }
      this.nrpn.consume(msg.controller, msg.value, key);
      if (msg.controller === 32 && fromSelected) this.programChanged(StaleReason.bankSelect);
    }
    if (msg.kind === 'programChange' && fromSelected) this.programChanged(StaleReason.programChange);
    this.record('In', kind, describeChannelMessage(msg), [], sourceName, m.timestamp);
  }

  private programChanged(reason: string) {
    this.invalidateLive(reason);
    this.scheduleReread();
  }

  private handleNRPN(e: NRPNEvent, sourceName: string, fromSelected: boolean, at: number) {
    const definition = this.byNrpn.get(e.parameter) ?? null;
    const name = definition?.name ?? 'Unknown';
    // The Take 5 sends MSB then LSB; wait for the LSB before treating the value as complete.
    if (e.kind === 'msbOnly') return;
    if (!definition) {
      this.unknownNRPNs.set(e.parameter, (this.unknownNRPNs.get(e.parameter) ?? 0) + 1);
      this.reportOnce(`nrpn ${e.parameter}`, 'midi.unknown_nrpn', { nrpn: e.parameter });
      this.record('In', 'NRPN', `NRPN ${e.parameter} (not in schema) = ${e.value ?? e.kind}`, [], sourceName, at);
      return;
    }
    let value = e.value;
    const live = this.live;
    if (value === null && live) {
      const current = live.changes.get(definition.id)?.nrpnValue
        ?? (sameRange(definition.nrpnRange, definition.storedRange) ? live.base.patch.raw(definition.id) : null);
      if (current !== null && current !== undefined) value = current + (e.kind === 'increment' ? 1 : -1);
    }
    this.record('In', 'NRPN', `NRPN ${e.parameter} ${name} = ${value ?? e.kind}`, [], sourceName, at);
    const range = definition.nrpnRange;
    if (value !== null && range && (value < range[0] || value > range[1])) {
      this.reportOnce(`range ${definition.id}`, 'midi.nrpn_out_of_range', { parameter: definition.id, nrpn: e.parameter, value, min: range[0], max: range[1] });
    }
    if (!fromSelected || value === null || !live) return;
    if (definition.scope === 'patch') {
      const stored = definition.nrpnRange !== null && sameRange(definition.nrpnRange, definition.storedRange) && isMapped(definition) ? value : null;
      if (stored === null) {
        this.reportOnce(`unscaled ${definition.id}`, 'midi.nrpn_unscaled', {
          parameter: definition.id, nrpn: e.parameter, value,
          ...(definition.nrpnRange ? { nrpnMin: definition.nrpnRange[0], nrpnMax: definition.nrpnRange[1] } : {}),
          ...(definition.storedRange ? { storedMin: definition.storedRange[0], storedMax: definition.storedRange[1] } : {}),
        });
      }
      live.apply(new LiveChange(definition, value, stored, at));
      this.scheduleCheck();
      if (this.staleReason === null) this.staleReason = 'Changed on the Take 5 since the read.';
    }
  }

  // Events

  /** Adds the firmware version, when the Take 5 has said it, and whether the Take 5 is the simulator. */
  private report(name: string, attributes: EventAttributes) {
    const firmware = this.identity?.versionText;
    this.onEvent?.(name, { ...attributes, simulated: this.isSimulated, ...(firmware ? { firmware } : {}) });
  }

  /** Port counts and whether the ports are a Take 5; port names can be personal, so they stay out. */
  private reportConnect(result: 'connected' | 'failed' | 'noTake5', attributes: EventAttributes) {
    this.report('midi.connect', { result, sources: this.sources.length, destinations: this.destinations.length, ...attributes });
  }

  private reportOnce(key: string, name: string, attributes: EventAttributes) {
    if (this.reported.has(key)) return;
    this.reported.add(key);
    this.report(name, attributes);
  }

  // Log

  private record(direction: LogDirection, kind: LogKind, summary: string, bytes: number[] = [], source: string | null = null, at: number = Date.now()) {
    if (this._logPaused && direction !== 'Error') return;
    this.nextLogID += 1;
    this.log.push({ id: this.nextLogID, timestamp: at, direction, kind, summary, bytes, source });
    if (this.log.length > this.logLimit) this.log.splice(0, this.log.length - this.logLimit);
    this.changed();
  }

  clearLog() {
    this.log = [];
    this.changed();
  }

  diagnosticsText(): string {
    const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    // Messages to the millisecond, to show how fast the Take 5 sends them.
    const precise = (ms: number) => new Date(ms).toISOString();
    const delay = this.messageDelay;
    const c = this.connection;
    const connection = c.kind === 'connected' ? `connected (in ${c.source.name}, out ${c.destination.name})` : c.kind === 'lost' ? `lost: ${c.reason}` : 'disconnected';
    const lines = [
      'Take 5 Inspector diagnostics', `Generated: ${iso(Date.now())}`,
      `Transport: ${this.transport?.kind ?? 'none'}`, `Connection: ${connection}`,
      `Identity: ${this.identity ? hexString(this.identity.bytes) : 'none'}`, `Schema: ${this.schema.schemaVersion}`,
      `Unknown NRPNs: ${[...this.unknownNRPNs.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}×${v}`).join(', ')}`,
      `Delay: ${delay ? `median ${delay.median} ms, slowest ${delay.slowest} ms, last ${delay.count} messages` : 'none'}`, '',
    ];
    for (const e of this.log) {
      lines.push(`${precise(e.timestamp)}  ${e.direction}  ${e.kind}  ${e.summary}${e.source ? `  [${e.source}]` : ''}`);
      if (e.bytes.length) lines.push('    ' + hexString(e.bytes.slice(0, 64)) + (e.bytes.length > 64 ? ` … (${e.bytes.length} bytes)` : ''));
    }
    return lines.join('\n');
  }
}
