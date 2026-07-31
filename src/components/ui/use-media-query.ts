'use client';

import * as React from 'react';

/**
 * SSR-safe media query. Returns `initial` on the server and during the first
 * client render, then settles — so it never causes a hydration mismatch.
 */
export function useMediaQuery(query: string, initial = false): boolean {
  const [matches, setMatches] = React.useState(initial);

  React.useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);

  return matches;
}
