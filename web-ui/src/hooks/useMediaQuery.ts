import { useEffect, useState } from 'react';

/** `matchMedia`, safe where it does not exist (jsdom, SSR): false there. */
export function useMediaQuery(query: string): boolean {
  const get = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query)
      : null;
  const [matches, setMatches] = useState(() => get()?.matches ?? false);
  useEffect(() => {
    const mq = get();
    if (!mq) return undefined;
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return matches;
}
