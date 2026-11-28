import { useCallback, useState } from "react";

/** Which catalogue results are ticked for a batch download. */
export function useSampleSelection() {
  const [selectedSamples, setSelectedSamples] = useState<Set<string>>(new Set());

  const toggle = useCallback((uuid: string) => {
    setSelectedSamples(current => {
      const next = new Set(current);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setSelectedSamples(new Set());
  }, []);

  return { selectedSamples, toggle, clear };
}
