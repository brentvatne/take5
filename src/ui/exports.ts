import * as Clipboard from 'expo-clipboard';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import { jsonPatch, markdownPatch } from '../core/export';
import type { CapturedPatch, LiveState } from '../session/live';
import { showToast } from './toast';

export const safeFileName = (s: string) => s.replace(/[^\p{L}\p{N}-]/gu, '_').replace(/^_+|_+$/g, '') || 'patch';

/** Removes previous share temp folders so repeated exports do not accumulate in cache. */
function cleanupOldShares() {
  try {
    for (const entry of new Directory(Paths.cache).list()) {
      if (entry instanceof Directory && entry.name.startsWith('share-')) entry.delete();
    }
  } catch {
    // Best-effort cleanup; sharing still proceeds.
  }
}

/** Writes a file with the given name to a fresh cache folder and opens the share sheet for it. */
export async function shareFile(name: string, content: string | number[], mimeType = 'application/octet-stream') {
  try {
    cleanupOldShares();
    const dir = new Directory(Paths.cache, `share-${Date.now().toString(36)}`);
    dir.create();
    const file = new File(dir, name);
    file.write(typeof content === 'string' ? content : new Uint8Array(content));
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
  } catch (e) {
    Alert.alert('Could not share', e instanceof Error ? e.message : String(e));
  }
}

export async function copyMarkdown(captured: CapturedPatch, displayName: string | null = null, live: LiveState | null = null) {
  await Clipboard.setStringAsync(markdownPatch(captured.patch, captured.exportContext(displayName)));
  // A warning the reader must see stays an alert; a plain copy only needs a passing confirmation.
  if (live && live.changes.size > 0) {
    Alert.alert('Copied', 'Changes made on the Take 5 since the read are not in a plain patch export. Read Sound again for an exact copy.');
  } else showToast('Copied');
}

export async function copyLiveMarkdown(live: LiveState) {
  await Clipboard.setStringAsync(markdownPatch(live.inferredPatch, live.exportContext));
  Alert.alert('Copied', 'This is the patch as read with the changes received since, labelled as inferred. Read Sound again for an exact copy.');
}

export function exportActions(captured: CapturedPatch, displayName: string | null = null) {
  const base = safeFileName(displayName ?? captured.patch.name);
  const context = captured.exportContext(displayName);
  return {
    shareMarkdown: () => shareFile(`${base}.md`, markdownPatch(captured.patch, context), 'text/markdown'),
    shareJSON: () => shareFile(`${base}.json`, jsonPatch(captured.patch, context), 'application/json'),
    shareSysEx: () => shareFile(`${base}${captured.patch.dump.origin.kind === 'editBuffer' ? '-editbuffer' : ''}.syx`, [...captured.patch.dump.message]),
  };
}
