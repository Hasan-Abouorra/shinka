import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import {
  isRecord,
  nextSetOf,
  occurrenceOf,
  restSecondsOf,
  stepReps,
  stepWeight,
  upcomingAfter,
  workoutOf,
  type ExerciseState,
  type NextSet,
  type SetValues,
  type WorkoutState,
} from '@shinka/lenses';
import { useShowsXpInMessages } from '../../account/preferences';
import { messageOf } from '../../account/text';
import { completeQuestRow } from '../../quests/actions';
import { dayLabel } from '../../quests/labels';
import type { QuestRow } from '../../quests/rows';
import { useToday } from '../../quests/today';
import { FitnessCampaignGoals } from '../../campaigns/fitness-goal';
import { useRows } from '../../sync/hooks';
import type { SyncClient } from '../../sync/sync-client';
import { useLayout } from '../../ui/layout';
import { useNow } from '../../ui/now';
import { colors, fonts, tint } from '../../ui/theme';
import { useTrainingAwake } from './awake';
import { ALL_SETS, addExercise, logSet, loggedSetOf, PLAN_OF_QUEST, plannedExerciseOf, removeExercise, updateExercise, type FitnessItemRow } from './data';
import { EMPTY_FIELDS, fieldsOf, parseExerciseFields, setLabel, volumeLabel, weightLabel, type ExerciseDraft, type ExerciseFields } from './form';
import { clockOf } from './rest';
import { restStore } from './rest-store';

function isPresent<T>(value: T | null): value is T {
  return value !== null;
}

/**
 * Lens „Fitness“ (Roadmap-Schritt 5, ADR 0022): eine Spalte mit dem aktuellen Satz, großen Steppern
 * und den Übungskarten, gebaut für eine Hand im Studio. Satz abschließen speichert den Satz und startet
 * die Pause; „Training abschließen“ hakt die Quest ab. Alles läuft lokal und damit ohne Netz.
 */
export function FitnessLens({ client, quest, timeZone }: { client: SyncClient; quest: QuestRow; timeZone: string }) {
  const planRows = useRows<FitnessItemRow>(client.database, PLAN_OF_QUEST, [quest.id]);
  const setRows = useRows<FitnessItemRow>(client.database, ALL_SETS);
  // XP nennt die Meldung nur bei „Voll“ oder mit „XP in Meldungen“ (ADR 0036).
  const xpInMessages = useShowsXpInMessages();
  const plan = useMemo(() => planRows.map(plannedExerciseOf).filter(isPresent), [planRows]);
  const exerciseNames = useMemo(() => plan.map((exercise) => exercise.name), [plan]);
  const sets = useMemo(() => setRows.map(loggedSetOf).filter(isPresent), [setRows]);
  const today = useToday(timeZone);
  const occurrence = occurrenceOf(quest, today);
  const workout = useMemo(() => workoutOf(plan, sets, { questId: quest.id, occurrence }), [plan, sets, quest.id, occurrence]);

  /** Übung, deren nächsten Satz die Stepper zeigen; `null` folgt dem Plan. */
  const [selected, setSelected] = useState<string | null>(null);
  /** Geänderte Stepper-Werte, nur für den Satz, zu dem sie gehören. */
  const [override, setOverride] = useState<{ readonly key: string; readonly values: SetValues } | null>(null);
  /** Aufgeklappte Karte; `null` folgt dem aktuellen Satz, `''` klappt alle zu. */
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const closed = quest.status === 'done' || quest.status === 'archived';
  const next = closed ? null : nextSetOf(workout, selected);
  const nextKey = next === null ? null : `${next.exerciseId}:${next.number}`;
  const values = next === null ? null : override !== null && override.key === nextKey ? override.values : next.values;
  const open = expanded ?? next?.exerciseId ?? null;

  const layout = useLayout();
  const focused = useIsFocused();
  const awake = useTrainingAwake(focused && !closed && layout !== 'desktop');
  const now = useNow(workout.startedAt !== null && !closed ? 1000 : null);

  useEffect(() => {
    if (message === null) {
      return undefined;
    }
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  const run = async (action: () => Promise<string | null>) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      setMessage(await action());
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setBusy(false);
    }
  };

  const change = (update: (current: SetValues) => SetValues) => {
    if (nextKey !== null && values !== null) {
      setOverride({ key: nextKey, values: update(values) });
    }
  };

  const completeSet = () =>
    void run(async () => {
      const state = next === null ? undefined : workout.exercises.find((entry) => entry.exercise.id === next.exerciseId);
      if (state === undefined || values === null) {
        return null;
      }
      const record = isRecord(values, state.best);
      const upcoming = upcomingAfter(workout, state.exercise.id);
      await logSet(client.writer, quest, state.exercise, values, { now: new Date().toISOString(), timeZone });
      setSelected(null);
      setOverride(null);
      setExpanded(null);
      if (upcoming === null) {
        restStore.skip();
      } else {
        const name = workout.exercises.find((entry) => entry.exercise.id === upcoming.exerciseId)?.exercise.name ?? '';
        restStore.start(quest.id, restSecondsOf(state.exercise), `${name}, Satz ${upcoming.number}`);
      }
      return record ? `Neue Bestleistung: ${setLabel(values)}` : xpInMessages ? '+5 XP Fitness' : 'Satz erledigt.';
    });

  const finish = () =>
    void run(async () => {
      restStore.skip();
      const completion = await completeQuestRow(client, quest, { now: new Date().toISOString(), timeZone });
      setSelected(null);
      setExpanded(null);
      return 'due_on' in completion.changes && completion.changes.due_on !== null
        ? `Training abgeschlossen. Nächster Termin ${dayLabel(completion.changes.due_on, today)}.`
        : 'Training abgeschlossen.';
    });

  const end = closed ? workout.lastAt : now;
  const duration = workout.startedAt === null || end === null ? null : clockOf(Math.max(0, end - workout.startedAt) / 1000);

  return (
    <View style={styles.lens} testID="fitness-lens">
      {awake && (
        <Text style={styles.awake} testID="fitness-awake">
          Bildschirm bleibt an
        </Text>
      )}
      <View style={styles.stats}>
        <Stat label="Dauer" value={duration ?? '–'} testID="fitness-duration" />
        <Stat label="Volumen" value={volumeLabel(workout.volume)} testID="fitness-volume" />
        <Stat label="Sätze" value={`${workout.doneSets} von ${workout.plannedSets}`} testID="fitness-sets" />
      </View>

      {message !== null && (
        <Text style={styles.message} testID="fitness-message" accessibilityRole="alert">
          {message}
        </Text>
      )}

      {next !== null && values !== null && (
        <CurrentSet
          next={next}
          state={workout.exercises.find((entry) => entry.exercise.id === next.exerciseId)!}
          values={values}
          busy={busy}
          onChange={change}
          onComplete={completeSet}
        />
      )}

      {!closed && workout.planDone && (
        <View style={[styles.card, styles.summary]} testID="fitness-summary">
          <Text style={styles.cardTitle}>Alle Sätze geschafft</Text>
          <Text style={styles.body}>{summaryOf(workout, duration)}</Text>
          <Pressable role="button" testID="fitness-finish" disabled={busy} style={[styles.primary, styles.big]} onPress={finish}>
            <Text style={styles.primaryText}>Training abschließen</Text>
          </Pressable>
        </View>
      )}
      {closed && workout.doneSets > 0 && (
        <View style={[styles.card, styles.summary]} testID="fitness-summary">
          <Text style={styles.cardTitle}>Training abgeschlossen</Text>
          <Text style={styles.body}>{summaryOf(workout, duration)}</Text>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Übungen</Text>
        {plan.length === 0 && editing !== 'new' && (
          <Text style={styles.muted} testID="fitness-empty">
            Noch keine Übungen. Lege die erste mit Sätzen, Wiederholungen und Gewicht an.
          </Text>
        )}
        {workout.exercises.map((state, index) =>
          editing === state.exercise.id ? (
            <ExerciseForm
              key={state.exercise.id}
              initial={fieldsOf(state.exercise)}
              onCancel={() => setEditing(null)}
              onSave={async (draft) => {
                await updateExercise(client.writer, state.exercise.id, draft);
                setEditing(null);
              }}
            />
          ) : (
            <ExerciseCard
              key={state.exercise.id}
              index={index}
              state={state}
              next={next !== null && next.exerciseId === state.exercise.id ? next : null}
              currentValues={values}
              expanded={open === state.exercise.id}
              closed={closed}
              onToggle={() => setExpanded(open === state.exercise.id ? '' : state.exercise.id)}
              onPick={() => {
                setSelected(state.exercise.id);
                setExpanded(state.exercise.id);
              }}
              onEdit={() => setEditing(state.exercise.id)}
              onRemove={() => void run(async () => {
                await removeExercise(client.writer, state.exercise.id);
                if (selected === state.exercise.id) {
                  setSelected(null);
                }
                return `${state.exercise.name} ist nicht mehr im Plan. Absolvierte Sätze bleiben im Verlauf.`;
              })}
            />
          ),
        )}
        {editing === 'new' ? (
          <ExerciseForm
            initial={EMPTY_FIELDS}
            onCancel={() => setEditing(null)}
            onSave={async (draft) => {
              await addExercise(client.writer, quest.id, draft, plan.length);
              setEditing(null);
            }}
          />
        ) : (
          <Pressable role="button" testID="fitness-add" style={styles.secondary} onPress={() => setEditing('new')}>
            <Text style={styles.secondaryText}>Übung hinzufügen</Text>
          </Pressable>
        )}
      </View>

      <Compare workout={workout} />

      {/* Kampagnenziel zu einer Übung dieser Quest, wie im Prototyp (ADR 0038, Punkt 6). */}
      <FitnessCampaignGoals client={client} exercises={exerciseNames} sets={sets} />

      {!closed && workout.doneSets > 0 && !workout.planDone && (
        <Pressable role="button" testID="fitness-finish" disabled={busy} style={styles.secondary} onPress={finish}>
          <Text style={styles.secondaryText}>Training abschließen</Text>
        </Pressable>
      )}
    </View>
  );
}

function summaryOf(workout: WorkoutState, duration: string | null): string {
  const records = workout.records === 0 ? '' : `, ${workout.records} ${workout.records === 1 ? 'Bestleistung' : 'Bestleistungen'}`;
  return `${workout.doneSets} ${workout.doneSets === 1 ? 'Satz' : 'Sätze'}, ${volumeLabel(workout.volume)} Volumen${duration === null ? '' : ` in ${duration}`}${records}.`;
}

function Stat({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

function CurrentSet({
  next,
  state,
  values,
  busy,
  onChange,
  onComplete,
}: {
  next: NextSet;
  state: ExerciseState;
  values: SetValues;
  busy: boolean;
  onChange: (update: (current: SetValues) => SetValues) => void;
  onComplete: () => void;
}) {
  const record = isRecord(values, state.best);
  return (
    <View style={[styles.card, styles.current]} testID="fitness-current" accessibilityLabel="Aktueller Satz">
      <Text style={styles.cardTitle} testID="fitness-current-name">
        {state.exercise.name}
      </Text>
      <Text style={styles.muted} testID="fitness-current-number">
        {next.extra ? `Zusatzsatz ${next.number}` : `Satz ${next.number} von ${state.exercise.sets}`}
      </Text>
      {next.last !== null && (
        <Text style={styles.muted} testID="fitness-current-last">
          Letztes Mal: {setLabel(next.last)}
        </Text>
      )}
      <Stepper
        label="Gewicht"
        value={weightLabel(values.weightKg)}
        testID="fitness-weight"
        lessLabel="Gewicht verringern"
        moreLabel="Gewicht erhöhen"
        onLess={() => onChange((current) => ({ ...current, weightKg: stepWeight(current.weightKg, -1) }))}
        onMore={() => onChange((current) => ({ ...current, weightKg: stepWeight(current.weightKg, 1) }))}
      />
      <Stepper
        label="Wiederholungen"
        value={`${values.reps} Wdh.`}
        testID="fitness-reps"
        lessLabel="Wiederholungen verringern"
        moreLabel="Wiederholungen erhöhen"
        onLess={() => onChange((current) => ({ ...current, reps: stepReps(current.reps, -1) }))}
        onMore={() => onChange((current) => ({ ...current, reps: stepReps(current.reps, 1) }))}
      />
      {record && (
        <Text style={styles.record} testID="fitness-record-hint">
          Damit stellst du eine neue Bestleistung auf.
        </Text>
      )}
      <Pressable role="button" testID="fitness-log" disabled={busy} style={[styles.primary, styles.big, busy && styles.disabled]} onPress={onComplete}>
        <Text style={styles.primaryText}>Satz abschließen</Text>
      </Pressable>
    </View>
  );
}

function Stepper({
  label,
  value,
  testID,
  lessLabel,
  moreLabel,
  onLess,
  onMore,
}: {
  label: string;
  value: string;
  testID: string;
  lessLabel: string;
  moreLabel: string;
  onLess: () => void;
  onMore: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable role="button" accessibilityLabel={lessLabel} testID={`${testID}-down`} style={styles.stepButton} onPress={onLess}>
        <Text style={styles.stepSign}>−</Text>
      </Pressable>
      <View style={styles.stepValue}>
        <Text style={styles.statLabel}>{label}</Text>
        <Text style={styles.stepText} testID={testID}>
          {value}
        </Text>
      </View>
      <Pressable role="button" accessibilityLabel={moreLabel} testID={`${testID}-up`} style={styles.stepButton} onPress={onMore}>
        <Text style={styles.stepSign}>+</Text>
      </Pressable>
    </View>
  );
}

function ExerciseCard({
  index,
  state,
  next,
  currentValues,
  expanded,
  closed,
  onToggle,
  onPick,
  onEdit,
  onRemove,
}: {
  index: number;
  state: ExerciseState;
  next: NextSet | null;
  currentValues: SetValues | null;
  expanded: boolean;
  closed: boolean;
  onToggle: () => void;
  onPick: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const { exercise, done, last, best } = state;
  const rows = Math.max(exercise.sets, done.length);
  const finished = done.length >= exercise.sets;
  const id = `fitness-exercise-${index}`;
  return (
    <View style={[styles.card, next !== null && styles.cardCurrent]} testID={id}>
      <Pressable role="button" aria-expanded={expanded} testID={`${id}-toggle`} style={styles.cardHead} onPress={onToggle}>
        <View style={styles.cardText}>
          <Text style={styles.exerciseName}>{exercise.name}</Text>
          <Text style={styles.muted}>
            {exercise.sets} × {exercise.reps}, {weightLabel(exercise.weightKg)} · Pause {clockOf(restSecondsOf(exercise))}
          </Text>
        </View>
        <Text style={[styles.count, finished && { color: colors.fit }]} testID={`${id}-count`}>
          {done.length}/{exercise.sets}
        </Text>
      </Pressable>
      {expanded && (
        <View style={styles.setList}>
          {Array.from({ length: rows }, (_, setIndex) => {
            const logged = done[setIndex];
            const isNext = next !== null && next.number === setIndex + 1;
            const planned = isNext && currentValues !== null ? currentValues : { reps: exercise.reps, weightKg: exercise.weightKg };
            const before = last[setIndex];
            return (
              <Pressable
                key={setIndex}
                role="button"
                disabled={logged !== undefined || closed}
                testID={`${id}-set-${setIndex + 1}`}
                accessibilityState={{ checked: logged !== undefined }}
                style={[styles.setRow, isNext && styles.setRowNext]}
                onPress={onPick}
              >
                <Text style={styles.setNumber}>{setIndex + 1}</Text>
                <Text style={[styles.setText, isNext && styles.setTextNext, logged !== undefined && styles.setTextDone]}>
                  {setLabel(logged ?? planned)}
                </Text>
                <Text style={styles.setBefore}>{before === undefined ? '' : `vorher ${setLabel(before)}`}</Text>
                <View style={[styles.mark, logged !== undefined && styles.markDone, isNext && styles.markNext]} />
              </Pressable>
            );
          })}
          {best !== null && (
            <Text style={styles.muted} testID={`${id}-best`}>
              Bestleistung {setLabel(best)}
            </Text>
          )}
          <View style={styles.wrap}>
            {finished && !closed && next === null && (
              <Pressable role="button" testID={`${id}-extra`} style={styles.chip} onPress={onPick}>
                <Text style={styles.chipText}>Zusatzsatz</Text>
              </Pressable>
            )}
            <Pressable role="button" testID={`${id}-edit`} style={styles.chip} onPress={onEdit}>
              <Text style={styles.chipText}>Bearbeiten</Text>
            </Pressable>
            {confirm ? (
              <>
                <Pressable role="button" testID={`${id}-remove-confirm`} style={[styles.chip, styles.danger]} onPress={onRemove}>
                  <Text style={[styles.chipText, { color: colors.critical }]}>Aus dem Plan nehmen</Text>
                </Pressable>
                <Pressable role="button" testID={`${id}-remove-cancel`} style={styles.chip} onPress={() => setConfirm(false)}>
                  <Text style={styles.chipText}>Abbrechen</Text>
                </Pressable>
              </>
            ) : (
              <Pressable role="button" testID={`${id}-remove`} style={styles.chip} onPress={() => setConfirm(true)}>
                <Text style={[styles.chipText, { color: colors.critical }]}>Entfernen</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function ExerciseForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: ExerciseFields;
  onSave: (draft: ExerciseDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const update = (key: keyof ExerciseFields) => (text: string) => setFields((current) => ({ ...current, [key]: text }));
  const save = async () => {
    const parsed = parseExerciseFields(fields);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    try {
      await onSave(parsed.draft);
    } catch (thrown) {
      setError(`Das ging nicht: ${messageOf(thrown)}`);
    }
  };
  return (
    <View style={styles.card} testID="fitness-form">
      <Field label="Übung" value={fields.name} onChange={update('name')} testID="fitness-form-name" placeholder="z. B. Bankdrücken" />
      <View style={styles.formRow}>
        <Field label="Sätze" value={fields.sets} onChange={update('sets')} testID="fitness-form-sets" numeric />
        <Field label="Wdh." value={fields.reps} onChange={update('reps')} testID="fitness-form-reps" numeric />
      </View>
      <View style={styles.formRow}>
        <Field label="Gewicht in kg" value={fields.weight} onChange={update('weight')} testID="fitness-form-weight" numeric placeholder="leer: Körpergewicht" />
        <Field label="Pause in s" value={fields.rest} onChange={update('rest')} testID="fitness-form-rest" numeric placeholder="90" />
      </View>
      {error !== null && (
        <Text style={styles.error} testID="fitness-form-error">
          {error}
        </Text>
      )}
      <View style={styles.wrap}>
        <Pressable role="button" testID="fitness-form-save" style={styles.primary} onPress={() => void save()}>
          <Text style={styles.primaryText}>Speichern</Text>
        </Pressable>
        <Pressable role="button" testID="fitness-form-cancel" style={styles.secondary} onPress={onCancel}>
          <Text style={styles.secondaryText}>Abbrechen</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  testID,
  numeric = false,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  testID: string;
  numeric?: boolean;
  placeholder?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.statLabel}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

function Compare({ workout }: { workout: WorkoutState }) {
  if (workout.exercises.length === 0) {
    return null;
  }
  const scale = Math.max(workout.volume, workout.lastVolume) * 1.08;
  const share = (value: number) => (scale <= 0 ? 0 : Math.round((value / scale) * 100));
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Volumen im Vergleich</Text>
      <View style={styles.card}>
        <Text style={styles.body} testID="fitness-compare">
          {workout.lastVolume > 0
            ? `${Math.round((workout.volume / workout.lastVolume) * 100)} % der letzten Einheit`
            : 'Noch keine frühere Einheit mit diesen Übungen.'}
        </Text>
        <View style={styles.compareTrack}>
          <View style={[styles.compareFill, { width: `${share(workout.volume)}%` }]} />
          {workout.lastVolume > 0 && <View style={[styles.compareMark, { left: `${share(workout.lastVolume)}%` }]} />}
        </View>
        <View style={styles.compareLabels}>
          <Text style={styles.muted} testID="fitness-compare-today">
            Heute {volumeLabel(workout.volume)}
          </Text>
          <Text style={styles.muted} testID="fitness-compare-last">
            Letzte Einheit {volumeLabel(workout.lastVolume)}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lens: {
    gap: 16,
  },
  awake: {
    alignSelf: 'flex-start',
    // Text in Tinte auf der getönten Fläche: die Bereichsfarbe erreicht dort keine 4,5:1 (ADR 0042).
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: tint(colors.fit, 0.14),
  },
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    padding: 12,
    gap: 2,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  statLabel: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  statValue: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.fit, 0.16),
  },
  card: {
    gap: 10,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  current: {
    borderColor: tint(colors.fit, 0.55),
  },
  cardCurrent: {
    borderColor: tint(colors.fit, 0.4),
  },
  summary: {
    borderColor: tint(colors.fit, 0.55),
    backgroundColor: tint(colors.fit, 0.08),
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 20,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  record: {
    color: colors.fit,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  error: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepButton: {
    width: 64,
    height: 64,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepSign: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 32,
  },
  stepValue: {
    flex: 1,
    alignItems: 'center',
  },
  stepText: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 26,
    fontVariant: ['tabular-nums'],
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
  },
  cardText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  exerciseName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  count: {
    color: colors.muted,
    fontFamily: fonts.bold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  setList: {
    gap: 4,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  setRowNext: {
    backgroundColor: tint(colors.fit, 0.14),
  },
  setNumber: {
    width: 20,
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  setText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  setTextNext: {
    fontFamily: fonts.heavy,
  },
  setTextDone: {
    color: colors.muted,
  },
  setBefore: {
    flex: 1,
    textAlign: 'right',
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  mark: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.line,
  },
  markDone: {
    borderColor: colors.fit,
    backgroundColor: colors.fit,
  },
  markNext: {
    borderColor: colors.fit,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  chipText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  danger: {
    borderColor: colors.critical,
  },
  formRow: {
    flexDirection: 'row',
    gap: 10,
  },
  field: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  input: {
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  big: {
    minHeight: 60,
    borderRadius: 16,
    backgroundColor: colors.fit,
  },
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  secondary: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  disabled: {
    opacity: 0.5,
  },
  compareTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.surface2,
  },
  compareFill: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.fit,
  },
  compareMark: {
    position: 'absolute',
    top: -3,
    width: 2,
    height: 16,
    marginLeft: -1,
    backgroundColor: colors.ink,
  },
  compareLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
});
