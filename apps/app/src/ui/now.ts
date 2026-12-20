import { useEffect, useState } from 'react';

/**
 * Aktuelle Zeit in Millisekunden, neu alle `intervalMs`, solange ein Intervall angegeben ist. Ohne
 * Intervall bleibt sie stehen; so rechnet ein Screen nur, während etwa eine Pause läuft.
 */
export function useNow(intervalMs: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (intervalMs === null) {
      return undefined;
    }
    // Sofort einmal, damit nach einer Ruhephase keine alte Zeit stehen bleibt.
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [intervalMs]);
  return now;
}
