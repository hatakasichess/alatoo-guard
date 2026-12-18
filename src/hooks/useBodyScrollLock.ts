import { useEffect } from 'react';

let locks = 0;
let saved = '';

/** Keeps the page behind an open dialog from scrolling. Nested dialogs share one lock. */
export function useBodyScrollLock(): void {
  useEffect(() => {
    if (locks === 0) {
      saved = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    locks++;
    return () => {
      locks--;
      if (locks === 0) document.body.style.overflow = saved;
    };
  }, []);
}
