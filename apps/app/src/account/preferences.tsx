import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { World } from '@shinka/ui';
import { useRows } from '../sync/hooks';
import { rememberWorld } from '../ui/world';
import { useAccount } from './account';
import { intensityOf, weeklyTargetOf, worldOf, type Intensity } from './profile';

/** Einstellungen aus dem Profil, die jeder Screen braucht (ADR 0030). */
export interface Preferences {
  readonly intensity: Intensity;
  readonly weeklyTarget: number;
  /** Welt im Profil; sie kann von der Welt dieser Sitzung abweichen, bis die App neu startet. */
  readonly world: World;
}

interface PreferenceRow {
  readonly world: string | null;
  readonly intensity: string | null;
  readonly weekly_target: number | null;
}

const PreferencesContext = createContext<Preferences>({ intensity: intensityOf(null), weeklyTarget: weeklyTargetOf(null), world: worldOf(null) });

/**
 * Liest die Einstellungen einmal für alle Screens, auch die Details einer Quest außerhalb der Tabs. Ohne
 * Konto gelten die Standards; der Baum darunter bleibt derselbe, damit die Navigation beim Anmelden steht.
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const client = account.phase === 'ready' ? account.client : null;
  const rows = useRows<PreferenceRow>(client?.database ?? null, 'SELECT world, intensity, weekly_target FROM profiles WHERE id = ?', [
    client?.session.userId ?? '',
  ]);
  const row = rows[0];
  const value = useMemo(
    () => ({ intensity: intensityOf(row?.intensity), weeklyTarget: weeklyTargetOf(row?.weekly_target), world: worldOf(row?.world) }),
    [row],
  );
  // Die Welt des Profils merkt sich das Gerät für seinen nächsten Start, auch wenn ein anderes Gerät sie wählte.
  const known = row !== undefined;
  useEffect(() => {
    if (known) {
      rememberWorld(value.world);
    }
  }, [known, value.world]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  return useContext(PreferencesContext);
}

/** „Aus“: keine XP und keine Stufen, Fortschritt nur in natürlichen Einheiten (Konzept). */
export function useShowsXp(): boolean {
  return usePreferences().intensity !== 'off';
}
