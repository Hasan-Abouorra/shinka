import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { World } from '@shinka/ui';
import { useAccount } from '../../src/account/account';
import type { AdaptationMode } from '../../src/adapt/adapt';
import { ADAPTATION_MODE_VIEWS, AdaptationLog, AdaptationModePicker } from '../../src/adapt/parts';
import { NotificationSection } from '../../src/notify/parts';
import { displayNameOf, saveProfile, useProfile, type Intensity, type ProfileChanges } from '../../src/account/profile';
import { SignOut } from '../../src/account/sign-out';
import { CAMPAIGNS, type CampaignRow } from '../../src/campaigns/data';
import { LIGHT_NAMES, chosenTitle, titleOptions, unlockedStats, type TitleKey } from '../../src/campaigns/rewards';
import { steadyUnlocked } from '../../src/progress/progress';
import { RewardsPicker } from '../../src/profile/rewards-parts';
import { DeleteAccount, DevicesSection, ExportSection, SyncStatus } from '../../src/profile/account-sections';
import { messageOf } from '../../src/account/text';
import { FIRST_QUEST, episodeNumber, firstDayOf } from '../../src/home/episode';
import { useEvents } from '../../src/home/event-data';
import {
  INTENSITY_VIEWS,
  IntensityPicker,
  NameForm,
  ProfileHeader,
  Section,
  TargetStepper,
  WORLD_VIEWS,
  WorldPicker,
  XpMessagesSwitch,
} from '../../src/profile/parts';
import { sinceLabel, targetLabel } from '../../src/profile/labels';
import { useToday } from '../../src/quests/today';
import { useRows, useSyncState } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { colors, fonts, scale, sigilFont, world } from '../../src/ui/theme';
import { applyWorld } from '../../src/ui/world';

const MAX_WIDTH = 720;

/** Name im Profil: der Anzeigename, sonst der Teil der Anmeldung vor dem @ (wie in Progress, ADR 0029). */
function loginName(sessionName: string): string {
  return sessionName.split('@')[0] || sessionName;
}

/**
 * Profil (Roadmap-Schritt 8, Teil 2; ADR 0030): Wie soll sich die App verhalten? Name, Welt, Intensität der
 * Gamification, Wochenziel und Konto. Jede Einstellung steht in ihrer eigenen Spalte des Profils und gilt
 * auf allen Geräten; die Welt auf einem Gerät ab dessen nächstem Start. Teil 3 (ADR 0031) bringt Stand
 * des Abgleichs, Export, Geräte und das Löschen des Kontos, Teil 5 (ADR 0033) die Einstellung „Anpassung
 * durch die App“ und das Anpassungs-Log.
 */
export default function ProfileScreen() {
  const account = useAccount();
  return <ProfileView client={account.client!} />;
}

function ProfileView({ client }: { client: SyncClient }) {
  const account = useAccount();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const events = useEvents();
  const firstQuest = useRows<{ stamp: string | null }>(client.database, FIRST_QUEST);
  const state = useSyncState(client.database);
  const [busy, setBusy] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string) => {
    setToast(message);
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const firstDay = useMemo(
    () => firstDayOf(events.map((event) => event.localDay), [firstQuest[0]?.stamp ?? null, profile.createdAt], profile.timeZone),
    [events, firstQuest, profile.createdAt, profile.timeZone],
  );
  const fallback = loginName(client.session.name);
  const name = profile.displayName ?? fallback;
  // Bis das Profil geladen ist, gilt die Welt dieser Sitzung; sonst blinkte kurz ein falscher Hinweis.
  const chosenWorld = profile.exists ? profile.world : world;

  const save = useCallback(
    async (changes: ProfileChanges, done: string | null) => {
      setBusy(true);
      try {
        await saveProfile(client, profile, changes);
        if (done !== null) {
          show(done);
        }
        return true;
      } catch (thrown) {
        show(`Das ging nicht: ${messageOf(thrown)}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [client, profile, show],
  );

  const pickWorld = useCallback(
    async (next: World) => {
      if (next === chosenWorld && next === world) {
        return;
      }
      if (await save({ world: next }, null)) {
        if (!applyWorld(next)) {
          show(`${WORLD_VIEWS[next].name} gilt ab dem nächsten Start der App.`);
        }
      }
    },
    [chosenWorld, save, show],
  );

  const pickAdaptationMode = useCallback(
    (mode: AdaptationMode) => {
      if (mode !== profile.adaptationMode) {
        void save({ adaptation_mode: mode }, `Anpassung durch die App: ${ADAPTATION_MODE_VIEWS[mode].label}`);
      }
    },
    [profile.adaptationMode, save],
  );

  // Belohnungen (ADR 0040): freigeschaltet ist, was abgeschlossene Kampagnen und „Der Beständige“ hergeben.
  const campaigns = useRows<CampaignRow>(client.database, CAMPAIGNS);
  const stats = useMemo(() => unlockedStats(campaigns), [campaigns]);
  const steady = useMemo(() => steadyUnlocked(events, profile.weeklyTarget), [events, profile.weeklyTarget]);
  const titles = useMemo(() => titleOptions(steady, stats), [steady, stats]);
  const pickTitle = useCallback(
    (key: TitleKey | null) => {
      const label = key === null ? 'Automatisch' : (titles.find((option) => option.key === key)?.title ?? key);
      void save({ title_key: key }, `Titel: ${label}`);
    },
    [save, titles],
  );

  const pickIntensity = useCallback(
    (intensity: Intensity) => {
      if (intensity !== profile.intensity) {
        void save({ intensity }, `Intensität: ${INTENSITY_VIEWS[intensity].label}`);
      }
    },
    [profile.intensity, save],
  );

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.page, { maxWidth: MAX_WIDTH }]} testID="profile">
        <View style={styles.title}>
          <Text style={styles.heading} role="heading" aria-level={1}>
            Profile
          </Text>
          <Text style={styles.kanji} aria-hidden>
            自分
          </Text>
        </View>

        <ProfileHeader name={name} since={sinceLabel(episodeNumber(firstDay, today))} />

        <Section title="Name">
          <NameForm
            key={profile.displayName ?? ''}
            current={profile.displayName}
            placeholder={fallback}
            busy={busy}
            onSave={(input) => {
              const next = displayNameOf(input);
              void save({ display_name: next }, next === null ? 'Name entfernt.' : 'Name gespeichert.');
            }}
          />
        </Section>

        <Section title="Welt" testID="profile-worlds">
          <WorldPicker chosen={chosenWorld} busy={busy} onPick={(next) => void pickWorld(next)} />
          {chosenWorld !== world && (
            <View style={styles.hint}>
              <Text style={styles.hintText} testID="profile-world-hint">
                Im Profil steht {WORLD_VIEWS[chosenWorld].name}. Hier gilt sie ab dem nächsten Start der App.
              </Text>
              {Platform.OS === 'web' && (
                <Pressable role="button" onPress={() => applyWorld(chosenWorld)} style={({ pressed }) => [styles.chip, pressed && styles.pressed]} testID="profile-world-apply">
                  <Text style={styles.chipText}>Jetzt wechseln</Text>
                </Pressable>
              )}
            </View>
          )}
        </Section>

        <Section title="Gamification">
          <IntensityPicker chosen={profile.intensity} busy={busy} onPick={pickIntensity} />
          {profile.intensity === 'subtle' && (
            <XpMessagesSwitch
              value={profile.xpToasts}
              busy={busy}
              onChange={(value) => void save({ xp_toasts: value }, value ? 'XP in Meldungen: an' : 'XP in Meldungen: aus')}
            />
          )}
        </Section>

        <Section title="Belohnungen" testID="profile-rewards">
          <RewardsPicker
            titles={titles}
            titleKey={profile.titleKey}
            current={chosenTitle(profile.titleKey, titles)}
            lights={stats}
            lightKey={profile.lightKey}
            busy={busy}
            onTitle={pickTitle}
            onLight={(key) => void save({ light_key: key }, `Lichtmotiv: ${key === null ? 'Keins' : LIGHT_NAMES[key]}`)}
          />
        </Section>

        <Section title="Wochenziel">
          <TargetStepper
            target={profile.weeklyTarget}
            busy={busy}
            onChange={(target) => void save({ weekly_target: target }, `Wochenziel: ${targetLabel(target)}`)}
          />
        </Section>

        <Section title="Anpassung durch die App" testID="profile-adapt">
          <AdaptationModePicker chosen={profile.adaptationMode} busy={busy} onPick={pickAdaptationMode} />
        </Section>

        <Section title="Anpassungs-Log">
          <AdaptationLog client={client} today={today} timeZone={profile.timeZone} onMessage={show} />
        </Section>

        <Section title="Benachrichtigungen" testID="profile-notify">
          <NotificationSection timeZone={profile.timeZone} />
        </Section>

        <Section title="Daten und Sync" testID="profile-sync">
          <SyncStatus state={state} />
          <ExportSection client={client} state={state} day={today} />
        </Section>

        <Section title="Geräte" testID="profile-devices">
          <DevicesSection client={client} />
        </Section>

        <Section title="Konto">
          <Text style={styles.muted} testID="profile-account">
            Angemeldet als {client.session.name}
          </Text>
          <SignOut client={client} connected={state.connected} onSignedOut={account.signedOut} />
          <DeleteAccount client={client} state={state} day={today} onDeleted={account.deleted} />
        </Section>
      </ScrollView>

      {toast !== null && (
        <View style={styles.toast} accessibilityLiveRegion="polite" role="status">
          <Text style={styles.toastText} testID="profile-toast">
            {toast}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: 20,
    paddingTop: 56,
    paddingBottom: 104,
    gap: 24,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  heading: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 32,
    lineHeight: 36,
  },
  kanji: {
    color: colors.muted,
    fontFamily: sigilFont,
    fontWeight: '600',
    fontSize: scale[2],
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  hint: {
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface2,
  },
  hintText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 20,
  },
  chip: {
    alignSelf: 'flex-start',
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  chipText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  pressed: {
    opacity: 0.8,
  },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.line,
  },
  toastText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
});
