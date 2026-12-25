import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { World } from '@shinka/ui';
import { useRows } from '../sync/hooks';
import { rememberWorld } from '../ui/world';
import { useAccount } from './account';
import { intensityOf, showsXpInMessages, weeklyTargetOf, worldOf, xpToastsOf, type Intensity } from './profile';

/** Einstellungen aus dem Profil, die jeder Screen braucht (ADR 0030). */
export interface Preferences {
  readonly intensity: Intensity;
  readonly weeklyTarget: number;
  /** Welt im Profil; sie kann von der Welt dieser Sitzung abweichen, bis die App neu startet. */
  readonly world: World;
  /** „XP in Meldungen“ bei „Dezent“ (ADR 0036). */
  readonly xpToasts: boolean;
}

interface PreferenceRow {
  readonly world: string | null;
  readonly intensity: string | null;
  readonly weekly_target: number | null;
  readonly xp_toasts: number | null;
}

const PreferencesContext = createContext<Preferences>({
  intensity: intensityOf(null),
  weeklyTarget: weeklyTargetOf(null),
  world: worldOf(null),
  xpToasts: xpToastsOf(null),
});

/**
 * Liest die Einstellungen einmal für alle Screens, auch die Details einer Quest außerhalb der Tabs. Ohne
 * Konto gelten die Standards; der Baum darunter bleibt derselbe, damit die Navigation beim Anmelden steht.
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const client = account.phase === 'ready' ? account.client : null;
  const rows = useRows<PreferenceRow>(client?.database ?? null, 'SELECT world, intensity, weekly_target, xp_toasts FROM profiles WHERE id = ?', [
    client?.session.userId ?? '',
  ]);
  const row = rows[0];
  const value = useMemo(
    () => ({
      intensity: intensityOf(row?.intensity),
      weeklyTarget: weeklyTargetOf(row?.weekly_target),
      world: worldOf(row?.world),
      xpToasts: xpToastsOf(row?.xp_toasts),
    }),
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

/** Ob Meldungen nach dem Abhaken XP nennen (ADR 0036): bei „Voll“, bei „Dezent“ nur mit dem Schalter. */
export function useShowsXpInMessages(): boolean {
  const { intensity, xpToasts } = usePreferences();
  return showsXpInMessages(intensity, xpToasts);
}
