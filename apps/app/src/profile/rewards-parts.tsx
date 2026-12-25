import type { StatId } from '@shinka/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LIGHT_NAMES, type TitleKey, type TitleOption } from '../campaigns/rewards';
import { STAT_VIEWS } from '../home/widgets';
import { colors, fonts, scale } from '../ui/theme';

/**
 * „Belohnungen“ im Profil (ADR 0040, Punkt 5): Titel und Lichtmotiv aus den freigeschalteten. Eine Wahl, die nicht mehr
 * freigeschaltet ist, gilt als Standard und ist deshalb nicht markiert.
 */
export function RewardsPicker({
  titles,
  titleKey,
  current,
  lights,
  lightKey,
  busy,
  onTitle,
  onLight,
}: {
  titles: readonly TitleOption[];
  titleKey: TitleKey | null;
  /** Der Titel, der im Statusfenster steht. */
  current: string | null;
  lights: readonly StatId[];
  lightKey: StatId | null;
  busy: boolean;
  onTitle: (key: TitleKey | null) => void;
  onLight: (key: StatId | null) => void;
}) {
  if (titles.length === 0 && lights.length === 0) {
    return (
      <Text style={styles.body} testID="profile-rewards-empty">
        Noch keine Belohnungen. Schließ eine Kampagne ab: Sie bringt ein Emblem in Progress, einen Titel für dein Statusfenster und
        ein Lichtmotiv für Home.
      </Text>
    );
  }
  const chosenTitle = titles.some((option) => option.key === titleKey) ? titleKey : null;
  const chosenLight = lightKey !== null && lights.includes(lightKey) ? lightKey : null;
  return (
    <View style={styles.stack}>
      <Text style={styles.label}>Titel</Text>
      <View style={styles.chips} role="radiogroup" accessibilityLabel="Titel">
        <Chip label="Automatisch" active={chosenTitle === null} busy={busy} onPress={() => onTitle(null)} testID="profile-title-auto" />
        {titles.map((option) => (
          <Chip
            key={option.key}
            label={option.title}
            active={chosenTitle === option.key}
            busy={busy}
            onPress={() => onTitle(option.key)}
            testID={`profile-title-${option.key}`}
          />
        ))}
      </View>
      <Text style={styles.small} testID="profile-title-current">
        {current === null ? 'Noch kein Titel im Statusfenster.' : `Im Statusfenster: „${current}“`}
      </Text>
      <Text style={styles.label}>Lichtmotiv</Text>
      {lights.length === 0 ? (
        <Text style={styles.small} testID="profile-light-empty">
          Ein Lichtmotiv bringt die erste abgeschlossene Kampagne.
        </Text>
      ) : (
        <View style={styles.chips} role="radiogroup" accessibilityLabel="Lichtmotiv">
          <Chip label="Keins" active={chosenLight === null} busy={busy} onPress={() => onLight(null)} testID="profile-light-none" />
          {lights.map((stat) => (
            <Chip
              key={stat}
              label={LIGHT_NAMES[stat]}
              color={STAT_VIEWS[stat].color}
              active={chosenLight === stat}
              busy={busy}
              onPress={() => onLight(stat)}
              testID={`profile-light-${stat}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function Chip({
  label,
  active,
  busy,
  onPress,
  testID,
  color,
}: {
  label: string;
  active: boolean;
  busy: boolean;
  onPress: () => void;
  testID: string;
  color?: string;
}) {
  return (
    <Pressable
      role="radio"
      aria-checked={active}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
      testID={testID}
    >
      {color !== undefined && <View style={[styles.dot, { backgroundColor: color }]} aria-hidden />}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 10,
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
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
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
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  pressed: {
    opacity: 0.8,
  },
});
