import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';

const TAG = 'shinka-training';

/**
 * Trainingsmodus: Solange `enabled` gilt, bleibt der Bildschirm an (Konzept, Abschnitt UX auf Mobile).
 * Liefert, ob das wirklich geklappt hat; im Browser ohne Wake-Lock-API oder ohne sicheren Ursprung
 * klappt es nicht, und die Lens behauptet es dann auch nicht.
 */
export function useTrainingAwake(enabled: boolean): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let current = true;
    activateKeepAwakeAsync(TAG).then(
      () => {
        if (current) {
          setActive(true);
        }
      },
      () => undefined,
    );
    return () => {
      current = false;
      setActive(false);
      deactivateKeepAwake(TAG).catch(() => undefined);
    };
  }, [enabled]);
  return enabled && active;
}
