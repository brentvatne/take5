import { router, useSegments, type Href } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';
import { useAppValue, useLibrary } from '../app-model';
import type { CapturedPatch, LiveState } from '../session/live';
import { capturedOf } from '../storage/library';

/** Which patch a detail screen shows: the session's current patch, or a saved snapshot by id. */
export type PatchSourceId = 'current' | string;

/** The tab group the screen is in, so detail screens push onto the same tab's stack. */
export function useTabRouter() {
  const segments = useSegments() as string[];
  const group = segments.find(s => s === '(patch)' || s === '(library)' || s === '(settings)') ?? '(patch)';
  return {
    push(path: string, params: Record<string, string> = {}) {
      // Detail screens exist in both the Patch and Library stacks; the Library copies are prefixed so URLs stay unique.
      const name = group === '(library)' && ['parameter', 'expression', 'help'].includes(path) ? `snapshot-${path}` : path;
      router.push({ pathname: `/(tabs)/${group}/${name}`, params } as unknown as Href);
    },
  };
}

/**
 * The captured patch and, for the current patch only, its live state.
 * Subscribes only to the patch/live references (or library for snapshots), never to every incoming MIDI message.
 */
export function usePatchSource(src: PatchSourceId): { captured: CapturedPatch | null; live: LiveState | null } {
  const current = useAppValue(a => (src === 'current' ? a.session.current : null));
  const live = useAppValue(a => (src === 'current' ? a.session.live : null));
  const library = useLibrary();
  if (src === 'current') return { captured: current, live };
  const stored = library.find(p => p.id === src);
  return { captured: stored ? capturedOf(stored) : null, live: null };
}

const noSubscribe = () => () => {};

/** Re-renders only when a live parameter changes, ignoring notes, pitch bend and unrelated CCs. */
export function useLiveVersion(live: LiveState | null): number {
  const subscribe = useCallback((listener: () => void) => (live ? live.watchAll(listener) : noSubscribe()), [live]);
  return useSyncExternalStore(subscribe, () => live?.version ?? 0);
}
