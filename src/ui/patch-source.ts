import { router, useSegments, type Href } from 'expo-router';
import { app, useApp, useLibrary } from '../app-model';
import type { CapturedPatch, LiveState } from '../session/live';
import { capturedOf } from '../storage/library';

/** Which patch a detail screen shows: the session's current patch, or a saved snapshot by id. */
export type PatchSourceId = 'current' | string;

/** The tab group the screen is in, so detail screens push onto the same tab's stack. */
export function useTabRouter() {
  const segments = useSegments() as string[];
  const group = segments.find(s => s === '(patch)' || s === '(library)' || s === '(midi)' || s === '(settings)') ?? '(patch)';
  return {
    push(path: string, params: Record<string, string> = {}) {
      // Detail screens exist in both the Patch and Library stacks; the Library copies are prefixed so URLs stay unique.
      const name = group === '(library)' && ['parameter', 'modulation', 'expression', 'help'].includes(path) ? `snapshot-${path}` : path;
      router.push({ pathname: `/(tabs)/${group}/${name}`, params } as unknown as Href);
    },
  };
}

/** The captured patch and, for the current patch only, its live state. */
export function usePatchSource(src: PatchSourceId): { captured: CapturedPatch | null; live: LiveState | null } {
  useApp();
  const library = useLibrary();
  if (src === 'current') return { captured: app.session.current, live: app.session.live };
  const stored = library.find(p => p.id === src);
  return { captured: stored ? capturedOf(stored) : null, live: null };
}
