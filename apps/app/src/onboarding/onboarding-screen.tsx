import type { StatId } from '@shinka/core';
import type { World } from '@shinka/ui';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { saveProfile, todayIn, useProfile, type Intensity } from '../account/profile';
import { messageOf } from '../account/text';
import { languageIdFor } from '../languages/data';
import { useLanguages } from '../languages/hooks';
import { IntensityPicker, TargetStepper, WorldPicker } from '../profile/parts';
import { createQuest } from '../quests/actions';
import type { SyncClient } from '../sync/sync-client';
import { colors, fonts, scale, world as sessionWorld } from '../ui/theme';
import { applyWorld } from '../ui/world';
import { INTERESTS, STARTER_CARDS_PER_DAY, languageNameOf, planOf, starterLabel, startersFor } from './onboarding';

const STEPS = ['Interessen', 'Wochenrhythmus', 'Intensität', 'Welt', 'Starter-Quests'] as const;

/**
 * Kaltstart (ADR 0041): vier Fragen und Starter-Quests, je ein Schritt mit „Weiter“, „Zurück“ und „Überspringen“.
 * „Fertig“ legt die gewählten Quests an und speichert die Antworten wie das Profil.
 */
export function OnboardingScreen({ client }: { client: SyncClient }) {
  const profile = useProfile(client);
  const languages = useLanguages(client);
  const [step, setStep] = useState(0);
  const [interests, setInterests] = useState<ReadonlySet<StatId>>(new Set());
  const [languageInput, setLanguageInput] = useState('');
  const [target, setTarget] = useState<number | null>(null);
  const [intensity, setIntensity] = useState<Intensity | null>(null);
  const [chosenWorld, setChosenWorld] = useState<World | null>(null);
  const [deselected, setDeselected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Vorgewählt ist, was das Profil schon sagt; ohne Profil die Standards der App.
  const currentTarget = target ?? profile.weeklyTarget;
  const currentIntensity = intensity ?? profile.intensity;
  const currentWorld = chosenWorld ?? (profile.exists ? profile.world : sessionWorld);
  const languageName = languageNameOf(languageInput);
  const starters = useMemo(() => startersFor(interests, languageName), [interests, languageName]);
  const last = step === STEPS.length - 1;

  const toggleInterest = (stat: StatId) =>
    setInterests((current) => {
      const next = new Set(current);
      if (next.has(stat)) {
        next.delete(stat);
      } else {
        next.add(stat);
      }
      return next;
    });

  const toggleStarter = (key: string) =>
    setDeselected((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });

  const later = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await saveProfile(client, profile, { onboarding: 'later' });
      router.replace('/');
    } catch (thrown) {
      setFailure(`Das ging nicht: ${messageOf(thrown)}`);
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const chosen = starters.filter((starter) => !deselected.has(starter.key));
      const plan = planOf(chosen, todayIn(profile.timeZone), (name) => languageIdFor(languages, name));
      for (const draft of plan.drafts) {
        await createQuest(client.writer, draft, profile.timeZone);
      }
      await saveProfile(client, profile, { weekly_target: currentTarget, intensity: currentIntensity, world: currentWorld, onboarding: 'done' });
      const cards = String(plan.language?.cardsPerDay ?? STARTER_CARDS_PER_DAY);
      const languagePath = plan.language === null ? null : `/languages/new?name=${encodeURIComponent(plan.language.name)}&cards=${cards}`;
      // Eine andere Welt gilt im Browser sofort, die Seite lädt dafür neu (ADR 0030); sonst ab dem nächsten Start.
      if (currentWorld !== sessionWorld && applyWorld(currentWorld, languagePath ?? '/')) {
        return;
      }
      if (plan.language === null) {
        router.replace('/');
      } else {
        router.replace({ pathname: '/languages/new', params: { name: plan.language.name, cards } });
      }
    } catch (thrown) {
      setFailure(`Das ging nicht: ${messageOf(thrown)}`);
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" testID="onboarding">
        <View style={styles.head}>
          <Text style={styles.small} testID="onboarding-progress">
            Schritt {step + 1} von {STEPS.length}: {STEPS[step]}
          </Text>
          <Pressable role="button" disabled={busy} onPress={() => void later()} style={({ pressed }) => [styles.link, pressed && styles.pressed]} testID="onboarding-skip">
            <Text style={styles.linkText}>Überspringen</Text>
          </Pressable>
        </View>

        {step === 0 && (
          <View style={styles.stack} testID="onboarding-step-interests">
            <Text style={styles.title} role="heading" aria-level={1}>
              Was willst du voranbringen?
            </Text>
            <Text style={styles.body}>Wähl beliebig viele. Daraus macht SHINKA zum Schluss Vorschläge für die ersten Quests.</Text>
            <View style={styles.chips}>
              {INTERESTS.map(({ stat, label }) => {
                const active = interests.has(stat);
                return (
                  <Pressable
                    key={stat}
                    role="checkbox"
                    aria-checked={active}
                    onPress={() => toggleInterest(stat)}
                    style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                    testID={`onboarding-interest-${stat}`}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {interests.has('LNG') && (
              <View style={styles.stack}>
                <Text style={styles.label}>Welche Sprache?</Text>
                <TextInput
                  value={languageInput}
                  onChangeText={setLanguageInput}
                  placeholder="z. B. Spanisch"
                  placeholderTextColor={colors.muted}
                  maxLength={40}
                  style={styles.input}
                  accessibilityLabel="Sprache"
                  testID="onboarding-language"
                />
              </View>
            )}
          </View>
        )}

        {step === 1 && (
          <View style={styles.stack} testID="onboarding-step-rhythm">
            <Text style={styles.title} role="heading" aria-level={1}>
              Wie viele aktive Tage pro Woche?
            </Text>
            <Text style={styles.body}>Der Wochenrhythmus auf Home zählt sie, Rasttage eingeschlossen.</Text>
            <TargetStepper target={currentTarget} busy={busy} onChange={setTarget} idPrefix="onboarding" />
          </View>
        )}

        {step === 2 && (
          <View style={styles.stack} testID="onboarding-step-intensity">
            <Text style={styles.title} role="heading" aria-level={1}>
              Wie viel Spiel soll es sein?
            </Text>
            <IntensityPicker chosen={currentIntensity} busy={busy} onPick={setIntensity} idPrefix="onboarding" />
          </View>
        )}

        {step === 3 && (
          <View style={styles.stack} testID="onboarding-step-world">
            <Text style={styles.title} role="heading" aria-level={1}>
              In welcher Welt?
            </Text>
            <WorldPicker chosen={currentWorld} busy={busy} onPick={setChosenWorld} idPrefix="onboarding" />
          </View>
        )}

        {step === 4 && (
          <View style={styles.stack} testID="onboarding-step-starters">
            <Text style={styles.title} role="heading" aria-level={1}>
              Deine ersten Quests
            </Text>
            {starters.length === 0 ? (
              <Text style={styles.body} testID="onboarding-starters-empty">
                Ohne Interessen gibt es keine Vorschläge. Quests legst du jederzeit mit dem Plus an.
              </Text>
            ) : (
              <>
                <Text style={styles.body}>Was du abwählst, legt SHINKA nicht an.</Text>
                {starters.map((starter) => {
                  const active = !deselected.has(starter.key);
                  return (
                    <Pressable
                      key={starter.key}
                      role="checkbox"
                      aria-checked={active}
                      onPress={() => toggleStarter(starter.key)}
                      style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && styles.pressed]}
                      testID={`onboarding-starter-${starter.key}`}
                    >
                      <View style={[styles.box, active && styles.boxActive]} aria-hidden>
                        {active && <Text style={styles.check}>✓</Text>}
                      </View>
                      <Text style={styles.rowText}>{starterLabel(starter)}</Text>
                    </Pressable>
                  );
                })}
                {interests.has('LNG') && languageName === null && (
                  <Text style={styles.small} testID="onboarding-language-missing">
                    Für Sprachen fehlt der Name der Sprache; du kannst sie später in der Schnellerfassung anlegen.
                  </Text>
                )}
              </>
            )}
          </View>
        )}

        {failure !== null && (
          <Text style={styles.critical} role="alert" testID="onboarding-failure">
            {failure}
          </Text>
        )}

        <View style={styles.footer}>
          {step > 0 && (
            <Pressable role="button" disabled={busy} onPress={() => setStep(step - 1)} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]} testID="onboarding-back">
              <Text style={styles.secondaryText}>Zurück</Text>
            </Pressable>
          )}
          <Pressable
            role="button"
            disabled={busy}
            onPress={() => (last ? void finish() : setStep(step + 1))}
            style={({ pressed }) => [styles.primary, busy && styles.disabled, pressed && styles.pressed]}
            testID={last ? 'onboarding-finish' : 'onboarding-next'}
          >
            <Text style={styles.primaryText}>{last ? 'Fertig' : 'Weiter'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: 22,
    padding: 20,
    paddingTop: 28,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  stack: {
    gap: 12,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[3],
  },
  label: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  body: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 21,
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  critical: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.ink,
    backgroundColor: colors.surface2,
  },
  chipText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  chipTextActive: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  input: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  rowActive: {
    borderColor: colors.ink,
  },
  rowText: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  check: {
    color: colors.bg,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  primary: {
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  primaryText: {
    color: colors.bg,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  secondary: {
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  link: {
    minHeight: 40,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  linkText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: scale[1],
    textDecorationLine: 'underline',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
});
