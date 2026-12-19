import { useEffect, useState } from 'react';
import { todayIn } from '../account/profile';

/** Jede Minute neu: „heute“, Gruppen und Tagesfortschritt sollen auch nach Mitternacht stimmen. */
export function useToday(timeZone: string): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return todayIn(timeZone, new Date(now));
}
