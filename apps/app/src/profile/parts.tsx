import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { COLORS, WORLDS, type World } from '@shinka/ui';
import type { Intensity } from '../account/profile';
import { Icon } from '../ui/icons';
import { targetLabel } from './labels';
import { colors, fonts, scale, sigilFont } from '../ui/theme';

export const WORLD_VIEWS: Readonly<Record<World, { readonly name: string; readonly kanji: string; readonly description: string }>> = {
  yoru: { name: 'Yoru', kanji: '夜', description: 'Nachtindigo, Licht als Akzent' },
  asa: { name: 'Asa', kanji: '朝', description: 'Kühles Morgenlicht auf Weiß' },
  sumi: { name: 'Sumi', kanji: '墨', description: 'Tusche auf Papier, fast ohne Farbe' },
};

export const INTENSITY_VIEWS: Readonly<Record<Intensity, { readonly label: string; readonly description: string }>> = {
  full: {
    label: 'Voll',
    description: 'Wie Dezent, dazu XP in jeder Meldung, ein Combo-Zähler beim Üben von Karten und jede Woche ein Arc aus deinen Kampagnen in Explore.',
  },
  subtle: { label: 'Dezent', description: 'XP, Stufen und der Episodentitel des Tages sind sichtbar.' },
  off: {
    label: 'Aus',
    description: 'Keine XP und keine Stufen. Fortschritt zeigt sich in aktiven Tagen, Sätzen, Karten und Seiten; Home zeigt keinen Episodentitel.',
  },
};

export function Section({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  return (
    <View style={styles.section} role="region" accessibilityLabel={title} testID={testID}>
      <Text style={styles.sectionTitle} role="heading" aria-level={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function ProfileHeader({ name, since }: { name: string; since: string }) {
  return (
    <View style={styles.header}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{name.slice(0, 1).toLocaleUpperCase('de-DE')}</Text>
      </View>
      <View style={styles.headerText}>
        <Text style={styles.name} numberOfLines={1} testID="profile-name">
          {name}
        </Text>
        <Text style={styles.muted} testID="profile-since">
          {since}
        </Text>
      </View>
    </View>
  );
}

/**
 * Anzeigename für Home und Progress; leer heißt: der Name der Anmeldung. Der Aufrufer setzt `key` auf den
 * gespeicherten Namen, damit das Feld nach einer Änderung von einem anderen Gerät neu beginnt.
 */
export function NameForm({ current, placeholder, busy, onSave }: { current: string | null; placeholder: string; busy: boolean; onSave: (input: string) => void }) {
  const [draft, setDraft] = useState(current ?? '');
  const changed = draft.trim() !== (current ?? '');
  return (
    <View style={styles.row}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        maxLength={80}
        style={styles.input}
        accessibilityLabel="Anzeigename"
        testID="profile-name-input"
        onSubmitEditing={() => changed && onSave(draft)}
        returnKeyType="done"
      />
      <Pressable
        role="button"
        disabled={!changed || busy}
        onPress={() => onSave(draft)}
        style={({ pressed }) => [styles.button, (!changed || busy) && styles.disabled, pressed && styles.pressed]}
        testID="profile-name-save"
      >
        <Text style={styles.buttonText}>Speichern</Text>
      </Pressable>
    </View>
  );
}

/** Drei Welten aus dem Prototyp; die gewählte trägt einen Rahmen in der Farbe der Systemfenster. */
/** `idPrefix` trennt die Kennungen, wenn dieselbe Auswahl auch im Kaltstart steht (ADR 0041). */
export function WorldPicker({ chosen, onPick, busy, idPrefix = 'profile' }: { chosen: World; onPick: (world: World) => void; busy: boolean; idPrefix?: string }) {
  return (
    <View style={styles.worlds}>
      {WORLDS.map((world) => {
        const view = WORLD_VIEWS[world];
        const palette = COLORS[world];
        const active = world === chosen;
        return (
          <Pressable
            key={world}
            role="button"
            aria-pressed={active}
            accessibilityLabel={`${view.name}: ${view.description}`}
            disabled={busy}
            onPress={() => onPick(world)}
            style={({ pressed }) => [styles.world, active && styles.worldActive, pressed && styles.pressed]}
            testID={`${idPrefix}-world-${world}`}
          >
            <View style={[styles.swatch, { backgroundColor: palette.bg, borderColor: palette.line }]}>
              <Text style={[styles.swatchKanji, { color: palette.ink }]}>{view.kanji}</Text>
              <View style={styles.dots}>
                {[palette.dev, palette.fit, palette.lng].map((color, index) => (
                  <View key={index} style={[styles.dot, { backgroundColor: color }]} />
                ))}
              </View>
            </View>
            <Text style={styles.worldName}>{view.name}</Text>
            <Text style={styles.small}>{view.description}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function IntensityPicker({
  chosen,
  onPick,
  busy,
  idPrefix = 'profile',
}: {
  chosen: Intensity;
  onPick: (intensity: Intensity) => void;
  busy: boolean;
  idPrefix?: string;
}) {
  return (
    <View style={styles.stack}>
      <View style={styles.segments} role="radiogroup" accessibilityLabel="Intensität der Gamification">
        {(['full', 'subtle', 'off'] as const).map((intensity) => {
          const active = intensity === chosen;
          return (
            <Pressable
              key={intensity}
              role="radio"
              aria-checked={active}
              disabled={busy}
              onPress={() => onPick(intensity)}
              style={({ pressed }) => [styles.segment, active && styles.segmentActive, pressed && styles.pressed]}
              testID={`${idPrefix}-intensity-${intensity}`}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{INTENSITY_VIEWS[intensity].label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.body} testID={`${idPrefix}-intensity-text`}>
        {INTENSITY_VIEWS[chosen].description}
      </Text>
    </View>
  );
}

/**
 * „XP in Meldungen“ (ADR 0036), nur bei „Dezent“: Standardmäßig nennen Meldungen nach dem Abhaken keine XP, wie es
 * das Konzept vorsieht. „Voll“ nennt sie immer, „Aus“ nie; dort steht der Schalter deshalb nicht.
 */
export function XpMessagesSwitch({ value, onChange, busy }: { value: boolean; onChange: (value: boolean) => void; busy: boolean }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={styles.switchLabel}>XP in Meldungen</Text>
        <Text style={styles.small}>Nennt nach dem Abhaken, wie viele XP es gab, etwa „+20 XP Development“.</Text>
      </View>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={onChange}
        accessibilityLabel="XP in Meldungen"
        trackColor={{ false: colors.surface2, true: colors.positive }}
        testID="profile-xp-toasts"
      />
    </View>
  );
}

export function TargetStepper({
  target,
  onChange,
  busy,
  idPrefix = 'profile',
}: {
  target: number;
  onChange: (target: number) => void;
  busy: boolean;
  idPrefix?: string;
}) {
  return (
    <View style={styles.stack}>
      <View style={styles.row}>
        <Pressable
          role="button"
          accessibilityLabel="Wochenziel verringern"
          disabled={busy || target <= 1}
          onPress={() => onChange(target - 1)}
          style={({ pressed }) => [styles.stepper, (busy || target <= 1) && styles.disabled, pressed && styles.pressed]}
          testID={`${idPrefix}-target-minus`}
        >
          <Icon name="minus" color={colors.ink} />
        </Pressable>
        <Text style={styles.targetValue} testID={`${idPrefix}-target-value`}>
          {targetLabel(target)}
        </Text>
        <Pressable
          role="button"
          accessibilityLabel="Wochenziel erhöhen"
          disabled={busy || target >= 7}
          onPress={() => onChange(target + 1)}
          style={({ pressed }) => [styles.stepper, (busy || target >= 7) && styles.disabled, pressed && styles.pressed]}
          testID={`${idPrefix}-target-plus`}
        >
          <Icon name="plus" color={colors.ink} />
        </Pressable>
      </View>
      <Text style={styles.small}>Rasttage zählen mit. Ein neues Ziel gilt auch für die Wochen davor.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  sectionTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.system,
  },
  avatarText: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 24,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 20,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 21,
  },
  stack: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  switchText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  switchLabel: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[2],
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.button,
  },
  buttonText: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  worlds: {
    flexDirection: 'row',
    gap: 10,
  },
  world: {
    flex: 1,
    minWidth: 0,
    gap: 6,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  worldActive: {
    borderColor: colors.system,
  },
  swatch: {
    height: 64,
    borderRadius: 10,
    borderWidth: 1,
    padding: 8,
    justifyContent: 'space-between',
  },
  swatchKanji: {
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 18,
  },
  dots: {
    flexDirection: 'row',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  worldName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  segments: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: colors.surface2,
  },
  segmentText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  segmentTextActive: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  stepper: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  targetValue: {
    flex: 1,
    textAlign: 'center',
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[2],
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
});
