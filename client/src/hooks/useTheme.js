import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react';
import { usePreferences } from '../store/preferences';
export function useMedia(query) {
  const subscribe = useCallback(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
  );
}
// The theme belongs to the workspace; the public website keeps its own colours.
export function useWorkspaceTheme() {
  const applied = useAppliedTheme();
  const density = usePreferences((s) => s.density);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = applied;
    root.dataset.density = density;
    return () => {
      delete root.dataset.theme;
      delete root.dataset.density;
    };
  }, [applied, density]);
}
export function useAppliedTheme() {
  const theme = usePreferences((s) => s.theme);
  const systemDark = useMedia('(prefers-color-scheme: dark)');
  return theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
}
