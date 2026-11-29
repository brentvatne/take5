// @ts-expect-error -- `bun:test` is available to the test runner, not the app.
import { describe, expect, test } from 'bun:test';
import { pairRequests } from './log';
import type { LogEntry } from './session';

let id = 0;
const entry = (direction: LogEntry['direction'], kind: LogEntry['kind'], timestamp: number, summary = ''): LogEntry =>
  ({ id: ++id, timestamp, direction, kind, summary, bytes: [], source: null });

describe('pairRequests', () => {
  test('joins a request with the reply that follows it', () => {
    const out = entry('Out', 'SysEx', 0, 'Edit buffer request');
    const reply = entry('In', 'SysEx', 300, 'Edit buffer dump, 4693 bytes');
    expect(pairRequests([out, reply])).toEqual([{ entry: out, reply }]);
  });

  test('leaves other messages between them on their own rows', () => {
    const out = entry('Out', 'SysEx', 0);
    const cc = entry('In', 'CC', 100);
    const reply = entry('In', 'SysEx', 200);
    expect(pairRequests([out, cc, reply])).toEqual([{ entry: out, reply }, { entry: cc, reply: null }]);
  });

  test('does not pair a late reply or a reply to an earlier request', () => {
    const first = entry('Out', 'SysEx', 0);
    const second = entry('Out', 'SysEx', 1_000);
    const reply = entry('In', 'SysEx', 1_200);
    const late = entry('In', 'SysEx', 20_000);
    expect(pairRequests([first, second, reply, late])).toEqual([
      { entry: first, reply: null }, { entry: second, reply }, { entry: late, reply: null },
    ]);
  });
});
