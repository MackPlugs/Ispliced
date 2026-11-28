import { useCallback, useRef } from "react";

/**
 * A callback with a stable identity that always runs the latest render's
 * closure. Useful for memoized rows whose parent re-renders often.
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
) {
  const latest = useRef(callback);
  latest.current = callback;

  return useCallback((...args: Args) => latest.current(...args), []);
}
