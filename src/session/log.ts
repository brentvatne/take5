import type { LogEntry } from './session';

/** One row of the message log: a message, or a request the app sent together with the reply that answered it. */
export type LogRow = { entry: LogEntry; reply: LogEntry | null };

/** A reply arriving later than this is shown on its own row. */
const REPLY_WINDOW_MS = 10_000;

/**
 * Pairs each SysEx request the app sent with the first SysEx that arrives after it, within ten seconds and before the
 * next request. Every other entry is a row of its own; the order is kept.
 */
export function pairRequests(entries: LogEntry[]): LogRow[] {
  const rows: LogRow[] = [];
  let waiting: LogRow | null = null;
  for (const e of entries) {
    if (e.direction === 'Out' && e.kind === 'SysEx') {
      waiting = { entry: e, reply: null };
      rows.push(waiting);
    } else if (waiting && e.direction === 'In' && e.kind === 'SysEx' && e.timestamp - waiting.entry.timestamp <= REPLY_WINDOW_MS) {
      waiting.reply = e;
      waiting = null;
    } else {
      rows.push({ entry: e, reply: null });
    }
  }
  return rows;
}
