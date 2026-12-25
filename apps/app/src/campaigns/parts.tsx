import { STATS, type StatId } from '@shinka/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { LENS_VIEWS, lensViewOf } from '../lens-views';
import { colors } from '../ui/theme';
import { STAT_LENS, type MissionOption } from './data';
import { styles } from './styles';

/** Zurück, woher der Screen kam; ohne Verlauf zu den Quests. */
export function back() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/quests');
  }
}

/** Die fünf Bereiche einer Kampagne mit Farbe und Namen wie die Filter der Quests (ADR 0037, Punkt 4). */
export function AreaChips({ value, onPick, testPrefix }: { value: StatId | null; onPick: (stat: StatId) => void; testPrefix: string }) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Bereich">
      {STATS.map((stat) => {
        const view = LENS_VIEWS[STAT_LENS[stat]];
        const selected = stat === value;
        return (
          <Pressable
            key={stat}
            role="radio"
            aria-checked={selected}
            testID={`${testPrefix}-${stat}`}
            onPress={() => onPick(stat)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <View style={[styles.chipDot, { backgroundColor: colors[view.color] }]} />
            <Text style={styles.chipText}>{view.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Balken für den Fortschritt; `aria-valuenow` trägt die Prozent für Screenreader und Tests. */
/**
 * Balken mit Rolle und Wert für Screenreader. `hidden`, wenn der Fortschritt schon im Namen des umgebenden Knopfs
 * steht: Sonst käme „Fortschritt“ ein zweites Mal hinzu (ADR 0042).
 */
export function ProgressBar({
  ratio,
  color,
  testID,
  label = 'Fortschritt',
  hidden = false,
}: {
  ratio: number;
  color: string;
  testID?: string;
  label?: string;
  hidden?: boolean;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <View
      style={styles.bar}
      role="progressbar"
      aria-label={label}
      aria-hidden={hidden || undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      testID={testID}
    >
      <View style={[styles.barFill, { width: `${percent}%`, backgroundColor: color }]} />
    </View>
  );
}

/**
 * Titel, der sich an Ort und Stelle ändern lässt. Solange niemand tippt, zeigt das Feld den gespeicherten Titel,
 * auch wenn ein anderes Gerät ihn ändert; leer bleibt der alte.
 */
export function InlineTitle({ value, onSave, testID, label }: { value: string; onSave: (title: string) => Promise<void>; testID: string; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = async () => {
    const next = (draft ?? value).trim();
    setDraft(null);
    if (next !== '' && next !== value) {
      await onSave(next);
    }
  };
  return (
    <TextInput
      testID={testID}
      accessibilityLabel={label}
      value={draft ?? value}
      multiline
      maxLength={200}
      onFocus={() => setDraft(value)}
      onChangeText={setDraft}
      onBlur={() => void save()}
      onSubmitEditing={() => void save()}
      blurOnSubmit
      style={styles.title}
    />
  );
}

/**
 * Wahl der Mission (Punkte 7 und 8): „Keine“ und die aktiven Missionen, jede mit der Farbe ihrer Kampagne.
 * „Keine“ trägt die Testkennung `<prefix>-none`, jede Mission `<prefix>-option` mit ihrem Titel als Text.
 */
export function MissionChips({
  options,
  selected,
  onPick,
  testPrefix,
  disabled = false,
}: {
  options: readonly MissionOption[];
  selected: string | null;
  onPick: (missionId: string | null) => void;
  testPrefix: string;
  disabled?: boolean;
}) {
  const known = selected !== null && options.some((option) => option.id === selected);
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Mission">
      <Pressable
        role="radio"
        aria-checked={!known}
        testID={`${testPrefix}-none`}
        disabled={disabled}
        onPress={() => onPick(null)}
        style={[styles.chip, !known && styles.chipSelected]}
      >
        <Text style={styles.chipText}>Keine</Text>
      </Pressable>
      {options.map((option) => {
        const chosen = option.id === selected;
        return (
          <Pressable
            key={option.id}
            role="radio"
            aria-checked={chosen}
            accessibilityLabel={option.campaign === null ? option.title : `${option.title}, Kampagne ${option.campaign}`}
            testID={`${testPrefix}-option`}
            disabled={disabled}
            onPress={() => onPick(option.id)}
            style={[styles.chip, chosen && styles.chipSelected]}
          >
            <View style={[styles.chipDot, { backgroundColor: colors[lensViewOf(option.lens).color] }]} />
            <Text style={styles.chipText}>{option.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
