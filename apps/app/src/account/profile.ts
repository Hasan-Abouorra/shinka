import { useMemo } from 'react';
import { DEFAULT_ACTIVE_DAYS_TARGET, isTimeZone, localDayOf, type StatId } from '@shinka/core';
import { LENSES, MAX_VOCABULARY_SIZE, type CaptureVocabulary, type LensId } from '@shinka/lenses';
import { WORLDS, type World } from '@shinka/ui';
import { adaptationModeOf, type AdaptationMode } from '../adapt/adapt';
import { lightKeyOf, titleKeyOf, type TitleKey } from '../campaigns/rewards';
import { parseLayout, serializeLayout, type HomeLayout } from '../home/layout';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';

/** Fällt die Zone des Geräts aus, gilt die der Datenbank (`profiles.timezone`). */
const FALLBACK_TIME_ZONE = 'Europe/Berlin';

export function deviceTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && isTimeZone(zone) ? zone : FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/** Intensität der Gamification (Konzept, „Intensität in drei Stufen“; ADR 0030): Voll, Dezent oder Aus. */
export type Intensity = 'full' | 'subtle' | 'off';

export const INTENSITIES: readonly Intensity[] = ['full', 'subtle', 'off'];

/** Standard des Konzepts. */
export const DEFAULT_INTENSITY: Intensity = 'subtle';
export const DEFAULT_WORLD: World = 'yoru';

export interface Profile {
  /** Gibt es die Zeile schon? Die App legt sie erst an, wenn sie etwas speichern muss (ADR 0020). */
  readonly exists: boolean;
  /** Zone des Profils, sonst die des Geräts; aus ihr ergeben sich „heute“ und Termine (ADR 0014). */
  readonly timeZone: string;
  readonly settings: Readonly<Record<string, unknown>>;
  /** Eigene Wörter aus Korrekturen der Typerkennung. */
  readonly vocabulary: CaptureVocabulary;
  /** Anzeigename für die Begrüßung auf Home, sonst `null` (ADR 0027). */
  readonly displayName: string | null;
  /** Wann das Profil angelegt wurde, wie die Datenbank es liefert; fehlt es, `null`. */
  readonly createdAt: string | null;
  /** Raster von Home; ohne eigenes das mitgebrachte (ADR 0028). */
  readonly homeLayout: HomeLayout;
  /** Welt des Profils (ADR 0030); sie gilt auf einem Gerät ab dessen nächstem Start. */
  readonly world: World;
  readonly intensity: Intensity;
  /** Aktive Tage pro Woche für den Wochenrhythmus, 1 bis 7. */
  readonly weeklyTarget: number;
  /** Wie Anpassungen wirken (ADR 0033): vorschlagen, mit Hinweis übernehmen oder aus. */
  readonly adaptationMode: AdaptationMode;
  /** „XP in Meldungen“ bei „Dezent“ (ADR 0036); standardmäßig aus. */
  readonly xpToasts: boolean;
  /** Gewählter Titel (ADR 0040); `null` heißt „Automatisch“. Ob er freigeschaltet ist, prüft, wer ihn zeigt. */
  readonly titleKey: TitleKey | null;
  /** Gewähltes Lichtmotiv (ADR 0040); `null` heißt keins. */
  readonly lightKey: StatId | null;
  /** Antwort auf den Kaltstart (ADR 0041): eingerichtet, später oder noch keine. */
  readonly onboarding: OnboardingAnswer | null;
}

export type OnboardingAnswer = 'done' | 'later';

export function onboardingOf(raw: string | null | undefined): OnboardingAnswer | null {
  return raw === 'done' || raw === 'later' ? raw : null;
}

interface ProfileRow {
  readonly timezone: string | null;
  readonly settings: string | null;
  readonly display_name: string | null;
  readonly created_at: string | null;
  readonly home_layout: string | null;
  readonly world: string | null;
  readonly intensity: string | null;
  readonly weekly_target: number | null;
  readonly adaptation_mode: string | null;
  readonly xp_toasts: number | null;
  readonly title_key: string | null;
  readonly light_key: string | null;
  readonly onboarding: string | null;
}

function parseSettings(raw: string | null): Record<string, unknown> {
  if (raw === null) {
    return {};
  }
  try {
    const value = JSON.parse(raw) as unknown;
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Nur Einträge, deren Lens es gibt; was ein anderes Gerät Unbekanntes schreibt, bleibt außen vor. */
function vocabularyOf(settings: Record<string, unknown>): CaptureVocabulary {
  const raw = settings.captureVocabulary;
  if (typeof raw !== 'object' || raw === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, LensId] => typeof entry[1] === 'string' && Object.prototype.hasOwnProperty.call(LENSES, entry[1]),
    ),
  );
}

/** Unbekannte Werte, etwa von einer neueren App, gelten als Standard. */
export function worldOf(raw: string | null | undefined): World {
  return (WORLDS as readonly string[]).includes(raw ?? '') ? (raw as World) : DEFAULT_WORLD;
}

export function intensityOf(raw: string | null | undefined): Intensity {
  return (INTENSITIES as readonly string[]).includes(raw ?? '') ? (raw as Intensity) : DEFAULT_INTENSITY;
}

export function weeklyTargetOf(raw: number | null | undefined): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 7 ? raw : DEFAULT_ACTIVE_DAYS_TARGET;
}

/** SQLite hält Wahrheitswerte als 0 oder 1; ohne Wert gilt der Standard „aus“. */
export function xpToastsOf(raw: number | boolean | null | undefined): boolean {
  return raw === 1 || raw === true;
}

/**
 * Nennen Meldungen nach dem Abhaken XP, etwa „+20 XP Development“ (ADR 0036)? Bei „Voll“ immer, bei „Dezent“ nur
 * mit dem Schalter „XP in Meldungen“, bei „Aus“ nie. Die Details zeigen XP davon unabhängig ab „Dezent“.
 */
export function showsXpInMessages(intensity: Intensity, xpToasts: boolean): boolean {
  return intensity === 'full' || (intensity === 'subtle' && xpToasts);
}

export function useProfile(client: SyncClient): Profile {
  const rows = useRows<ProfileRow>(
    client.database,
    'SELECT timezone, settings, display_name, created_at, home_layout, world, intensity, weekly_target, adaptation_mode, xp_toasts, title_key, light_key, onboarding FROM profiles WHERE id = ?',
    [client.session.userId],
  );
  const row = rows[0];
  return useMemo(() => {
    const settings = parseSettings(row?.settings ?? null);
    const zone = row?.timezone ?? null;
    return {
      exists: row !== undefined,
      timeZone: zone !== null && isTimeZone(zone) ? zone : deviceTimeZone(),
      settings,
      vocabulary: vocabularyOf(settings),
      displayName: row?.display_name?.trim() || null,
      createdAt: row?.created_at ?? null,
      homeLayout: parseLayout(row?.home_layout ?? null),
      world: worldOf(row?.world),
      intensity: intensityOf(row?.intensity),
      weeklyTarget: weeklyTargetOf(row?.weekly_target),
      adaptationMode: adaptationModeOf(row?.adaptation_mode),
      xpToasts: xpToastsOf(row?.xp_toasts),
      titleKey: titleKeyOf(row?.title_key),
      lightKey: lightKeyOf(row?.light_key),
      onboarding: onboardingOf(row?.onboarding),
    };
  }, [row]);
}

/** Heute in der Zone des Profils, als Tag JJJJ-MM-TT. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return localDayOf(now.toISOString(), timeZone);
}

/**
 * Speichert das Vokabular der Typerkennung in den Einstellungen des Profils. Fehlt das Profil, legt
 * die App es an, mit der ID des Kontos und der Zone des Geräts (Konzept: Datenmodell, `profiles`).
 */
export async function saveVocabulary(client: SyncClient, profile: Profile, vocabulary: CaptureVocabulary): Promise<void> {
  const entries = Object.entries(vocabulary).slice(-MAX_VOCABULARY_SIZE);
  const settings = { ...profile.settings, captureVocabulary: Object.fromEntries(entries) };
  if (profile.exists) {
    await client.writer.update('profiles', client.session.userId, { settings });
  } else {
    await client.writer.insert(
      'profiles',
      { timezone: profile.timeZone, app_locale: 'de', settings },
      { id: client.session.userId },
    );
  }
}

/**
 * Speichert das Raster von Home in seiner eigenen Spalte des Profils; `null` kehrt zum mitgebrachten
 * zurück. Fehlt das Profil, legt die App es an wie beim Vokabular (ADR 0028).
 */
export async function saveHomeLayout(client: SyncClient, profile: Profile, layout: HomeLayout | null): Promise<void> {
  const value = layout === null ? null : serializeLayout(layout);
  if (profile.exists) {
    await client.writer.update('profiles', client.session.userId, { home_layout: value });
  } else {
    await client.writer.insert(
      'profiles',
      { timezone: profile.timeZone, app_locale: 'de', settings: profile.settings, home_layout: value },
      { id: client.session.userId },
    );
  }
}

/** Was das Profil selbst einstellt (ADR 0030); `null` kehrt jeweils zum Standard zurück. */
export interface ProfileChanges {
  readonly display_name?: string | null;
  readonly world?: World | null;
  readonly intensity?: Intensity | null;
  readonly weekly_target?: number | null;
  readonly adaptation_mode?: AdaptationMode | null;
  readonly xp_toasts?: boolean | null;
  readonly title_key?: TitleKey | null;
  readonly light_key?: StatId | null;
  readonly onboarding?: OnboardingAnswer | null;
}

/**
 * Speichert Einstellungen des Profils, jede in ihrer eigenen Spalte, damit zwei Geräte verschiedene
 * Einstellungen ändern können, ohne sich zu überschreiben. Fehlt das Profil, legt die App es an wie beim
 * Vokabular.
 */
export async function saveProfile(client: SyncClient, profile: Profile, changes: ProfileChanges): Promise<void> {
  if (profile.exists) {
    await client.writer.update('profiles', client.session.userId, { ...changes });
  } else {
    await client.writer.insert(
      'profiles',
      { timezone: profile.timeZone, app_locale: 'de', settings: profile.settings, ...changes },
      { id: client.session.userId },
    );
  }
}

/** Anzeigename aus einer Eingabe: ohne Leerzeichen am Rand, leer heißt keiner, höchstens 80 Zeichen. */
export function displayNameOf(input: string): string | null {
  const name = input.trim().replace(/\s+/gu, ' ');
  return name === '' ? null : [...name].slice(0, 80).join('');
}
