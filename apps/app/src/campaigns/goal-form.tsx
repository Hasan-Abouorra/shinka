import type { StatId } from '@shinka/core';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Language } from '../languages/data';
import { colors } from '../ui/theme';
import {
  fitnessGoalFrom,
  GOAL_KINDS,
  goalLabel,
  streakGoalFrom,
  wordsGoalFrom,
  type CampaignGoal,
} from './goals';
import { styles } from './styles';

function decimal(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
}

/**
 * Ziel einer Kampagne setzen oder entfernen (ADR 0038, Punkt 3), mit den Feldern ihres Bereichs: Übung mit Start und
 * Ziel in Kilogramm oder Wiederholungen, Sprache und Zahl der Wörter oder Wochen in Serie.
 */
export function GoalForm({
  stat,
  goal,
  languages,
  busy,
  onSave,
}: {
  stat: StatId;
  goal: CampaignGoal | null;
  languages: readonly Language[];
  busy: boolean;
  onSave: (goal: CampaignGoal | null) => void;
}) {
  const kinds = GOAL_KINDS[stat];
  const fitness = goal !== null && (goal.kind === 'weight' || goal.kind === 'reps') ? goal : null;
  const [unit, setUnit] = useState<'weight' | 'reps'>(fitness?.kind ?? 'weight');
  const [exercise, setExercise] = useState(fitness?.exercise ?? '');
  const [start, setStart] = useState(fitness === null ? '' : decimal(fitness.start));
  const [target, setTarget] = useState(fitness === null ? '' : decimal(fitness.target));
  const [languageId, setLanguageId] = useState<string | null>(goal?.kind === 'words' ? goal.languageId : (languages[0]?.id ?? null));
  const [words, setWords] = useState(goal?.kind === 'words' ? String(goal.target) : '');
  const [weeks, setWeeks] = useState(goal?.kind === 'streak' ? String(goal.weeks) : '');
  const [problem, setProblem] = useState<string | null>(null);

  if (kinds.length === 0) {
    return null;
  }
  const language = goal?.kind === 'words' ? (languages.find((candidate) => candidate.id === goal.languageId) ?? null) : null;

  const save = () => {
    const result =
      stat === 'FIT'
        ? fitnessGoalFrom(unit, { exercise, start, target })
        : stat === 'LNG'
          ? wordsGoalFrom(languageId, words)
          : streakGoalFrom(weeks);
    if (typeof result === 'string') {
      setProblem(result);
      return;
    }
    setProblem(null);
    onSave(result);
  };

  return (
    <View style={styles.section} testID="goal">
      <Text style={styles.sectionTitle}>Ziel</Text>
      <Text style={styles.body} testID="goal-current">
        {goal === null ? 'Noch kein Ziel. Ohne Ziel zählt der Fortschritt die Quests der Missionen.' : goalLabel(goal, language?.name ?? null)}
      </Text>

      {stat === 'FIT' && (
        <>
          <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Einheit">
            {(['weight', 'reps'] as const).map((option) => (
              <Pressable
                key={option}
                role="radio"
                aria-checked={unit === option}
                testID={`goal-unit-${option}`}
                onPress={() => setUnit(option)}
                style={[styles.chip, unit === option && styles.chipSelected]}
              >
                <Text style={styles.chipText}>{option === 'weight' ? 'Gewicht in kg' : 'Wiederholungen'}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            testID="goal-exercise"
            accessibilityLabel="Übung"
            value={exercise}
            onChangeText={setExercise}
            placeholder="Übung, z. B. Bankdrücken"
            placeholderTextColor={colors.muted}
            maxLength={80}
            style={styles.input}
          />
          <View style={styles.formRow}>
            <TextInput
              testID="goal-start"
              accessibilityLabel="Start"
              value={start}
              onChangeText={setStart}
              placeholder={unit === 'weight' ? 'Start in kg' : 'Start'}
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              style={styles.input}
            />
            <TextInput
              testID="goal-target"
              accessibilityLabel="Ziel"
              value={target}
              onChangeText={setTarget}
              placeholder={unit === 'weight' ? 'Ziel in kg' : 'Ziel'}
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              style={styles.input}
            />
          </View>
        </>
      )}

      {stat === 'LNG' &&
        (languages.length === 0 ? (
          <Text style={styles.muted} testID="goal-no-language">
            Leg zuerst eine Sprache an; die Schnellerfassung bietet das an, etwa mit „Spanisch 10 neue Karten“.
          </Text>
        ) : (
          <>
            <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Sprache">
              {languages.map((option) => (
                <Pressable
                  key={option.id}
                  role="radio"
                  aria-checked={languageId === option.id}
                  testID="goal-language-option"
                  onPress={() => setLanguageId(option.id)}
                  style={[styles.chip, languageId === option.id && styles.chipSelected]}
                >
                  <Text style={styles.chipText}>{option.name}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              testID="goal-words"
              accessibilityLabel="Zahl der Wörter"
              value={words}
              onChangeText={setWords}
              placeholder="Wörter, z. B. 760"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              style={styles.input}
            />
          </>
        ))}

      {stat === 'GRW' && (
        <TextInput
          testID="goal-weeks"
          accessibilityLabel="Wochen in Serie"
          value={weeks}
          onChangeText={setWeeks}
          placeholder="Wochen in Serie, z. B. 10"
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
          style={styles.input}
        />
      )}

      {problem !== null && (
        <Text style={styles.critical} testID="goal-error">
          {problem}
        </Text>
      )}
      <View style={styles.wrap}>
        {!(stat === 'LNG' && languages.length === 0) && (
          <Pressable role="button" testID="goal-save" disabled={busy} style={[styles.primary, busy && styles.disabled]} onPress={save}>
            <Text style={styles.primaryText}>{goal === null ? 'Ziel setzen' : 'Ziel ändern'}</Text>
          </Pressable>
        )}
        {goal !== null && (
          <Pressable role="button" testID="goal-remove" disabled={busy} style={styles.secondary} onPress={() => onSave(null)}>
            <Text style={styles.secondaryText}>Ziel entfernen</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
