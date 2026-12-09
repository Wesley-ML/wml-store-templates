import { getStoredJson, setStoredJson } from './storage';

export type SearchShelfMode = 'recently-viewed' | 'recommendations';

const NEXT_MODE_STORAGE_KEY = 'wml:search-recent-products-shelf:next-mode:v1';
let selectionQueue: Promise<void> = Promise.resolve();

export function getSearchShelfModeForVisit(): Promise<SearchShelfMode> {
  const selection = selectionQueue
    .catch(() => undefined)
    .then(async () => {
      const storedMode = await getStoredJson<SearchShelfMode>(NEXT_MODE_STORAGE_KEY).catch(() => null);
      const currentMode: SearchShelfMode = storedMode === 'recommendations' ? 'recommendations' : 'recently-viewed';
      const nextMode: SearchShelfMode = currentMode === 'recently-viewed' ? 'recommendations' : 'recently-viewed';
      await setStoredJson(NEXT_MODE_STORAGE_KEY, nextMode).catch(() => undefined);
      return currentMode;
    });

  selectionQueue = selection.then(() => undefined, () => undefined);
  return selection.catch(() => 'recently-viewed');
}
