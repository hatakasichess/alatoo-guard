import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

const kept = new Map<string, unknown>();

/**
 * useState that survives leaving the tab: every tab is unmounted when another one opens, and a
 * half-filled form or a search must still be there on return. Kept in memory only, never on disk.
 */
export function useKeptState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(kept.has(key) ? () => kept.get(key) as T : initial);
  useEffect(() => {
    kept.set(key, value);
  }, [key, value]);
  return [value, setValue];
}
