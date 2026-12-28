import { useSyncExternalStore } from 'react';

/** Whether a media query fits now, for what CSS alone can't do. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore((onChange) => {
    const media = matchMedia(query);
    media.addEventListener('change', onChange);
    return () => { media.removeEventListener('change', onChange); };
  }, () => matchMedia(query).matches);
}
