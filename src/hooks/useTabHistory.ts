import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const TABS = ['routes', 'map', 'timer', 'guides'] as const;
export type ActiveTab = (typeof TABS)[number];

export function tabFromState(state: unknown): ActiveTab | null {
  const tab = (state as { tab?: unknown } | null)?.tab;
  return TABS.find((known) => known === tab) ?? null;
}

const stamp = (tab: ActiveTab) => window.history.replaceState({ ...window.history.state, tab }, '');

/**
 * The open tab, with a browser history entry for each switch, so Back returns to the previous tab
 * instead of leaving the app. The address does not change: rescue and route links live in its hash.
 */
export function useTabHistory(): {
  tab: ActiveTab;
  /** A tab the person chose: Back returns from it. */
  openTab: (next: ActiveTab) => void;
  /** A tab the app chose (a route link): Back leaves to where the link was. */
  replaceTab: (next: ActiveTab) => void;
} {
  const [tab, setTab] = useState<ActiveTab>(() => tabFromState(window.history.state) ?? 'routes');
  const current = useRef(tab);
  const listScroll = useRef(0);

  const show = useCallback((next: ActiveTab) => {
    if (current.current === 'routes') listScroll.current = window.scrollY;
    current.current = next;
    setTab(next);
  }, []);

  const openTab = useCallback(
    (next: ActiveTab) => {
      if (next === current.current) return;
      window.history.pushState({ tab: next }, '');
      show(next);
    },
    [show]
  );
  const replaceTab = useCallback(
    (next: ActiveTab) => {
      stamp(next);
      if (next !== current.current) show(next);
    },
    [show]
  );

  useEffect(() => {
    // The tabs differ in height: the browser's own guess would land in the wrong place.
    window.history.scrollRestoration = 'manual';
    if (!tabFromState(window.history.state)) stamp(current.current);
    const onPopState = (e: PopStateEvent) => {
      const next = tabFromState(e.state);
      if (!next) stamp(current.current);
      else if (next !== current.current) show(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [show]);

  // The route list opens where it was left, the other tabs from the top.
  const shown = useRef(tab);
  useLayoutEffect(() => {
    if (shown.current === tab) return;
    shown.current = tab;
    window.scrollTo(0, tab === 'routes' ? listScroll.current : 0);
  }, [tab]);

  return { tab, openTab, replaceTab };
}
