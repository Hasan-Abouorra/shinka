import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { HEATMAP_WEEKS, heatmapOf, heatmapStart, storyPointsOfWeek, weekStartOf } from '@shinka/lenses';
import { messageOf } from '../../account/text';
import type { QuestRow } from '../../quests/rows';
import { useToday } from '../../quests/today';
import { useRows } from '../../sync/hooks';
import { useShowsXp, useShowsXpInMessages } from '../../account/preferences';
import type { SyncClient } from '../../sync/sync-client';
import { colors, fonts, tint } from '../../ui/theme';
import {
  addStep,
  bugPayloadOf,
  bugsOf,
  completedDevQuestsOf,
  DEV_ACTIVITY,
  DEV_COMPLETIONS,
  devMetaOf,
  ITEMS_OF_QUEST,
  removeItem,
  reportBug,
  setBugFixed,
  setStepDone,
  stepsOf,
  updateDevMeta,
  type Bug,
  type DevItemRow,
  type DevMeta,
  type Step,
} from './data';
import { ENVIRONMENTS, environmentLabel, fieldsOfMeta, parseMetaFields, pullRequestLabel, type MetaFields } from './meta';

type Tab = 'steps' | 'bugs' | 'activity';

/** Ab dieser Breite stehen Schritte und Bugs nebeneinander; darunter werden sie zu Tabs (Konzept). */
const COLUMNS_FROM = 600;

const SEVERITY_COLOR = { P1: colors.critical, P2: colors.knw, P3: colors.muted } as const;

/**
 * Lens „Dev“ (Roadmap-Schritt 5, Teil 2, ADR 0023): der Kontrollraum einer Entwicklungsaufgabe. Oben
 * Branch, PR, Umgebung und Story Points; dann Schritte, Bugs und die Aktivität der letzten 16 Wochen.
 * Auf dem Smartphone werden die Spalten zu Tabs. Die Statuspipeline und die Fokus-Aktion stehen
 * darüber in den gemeinsamen Details.
 */
export function DevLens({ client, quest, timeZone }: { client: SyncClient; quest: QuestRow; timeZone: string }) {
  const rows = useRows<DevItemRow>(client.database, ITEMS_OF_QUEST, [quest.id]);
  const steps = useMemo(() => stepsOf(rows), [rows]);
  const bugs = useMemo(() => bugsOf(rows), [rows]);
  const today = useToday(timeZone);
  const meta = devMetaOf(quest);
  const showsXp = useShowsXp();
  const xpInMessages = useShowsXpInMessages();

  const [width, setWidth] = useState(0);
  const [tab, setTab] = useState<Tab>('steps');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wide = width >= COLUMNS_FROM;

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
  const context = () => ({ now: new Date().toISOString(), timeZone });

  const toggleStep = (step: Step) =>
    void run(async () => {
      const xp = await setStepDone(client, quest.id, step, !step.done, context());
      if (step.done) {
        return 'Schritt wieder offen.';
      }
      // XP nennt die Meldung nur bei „Voll“ oder mit „XP in Meldungen“ (ADR 0036); die Details zeigen sie trotzdem.
      if (!xpInMessages) {
        return 'Schritt erledigt.';
      }
      return xp ? '+20 XP Development' : 'Schritt erledigt; seine XP gab es schon.';
    });

  const doneSteps = steps.filter((step) => step.done).length;
  const openBugs = bugs.filter((bug) => !bug.fixed).length;

  const stepsBox = (
    <StepsBox
      steps={steps}
      busy={busy}
      showsXp={showsXp}
      onToggle={toggleStep}
      onAdd={(title) => run(async () => {
        await addStep(client.writer, quest.id, title, nextPosition(steps));
        return null;
      })}
      onRemove={(step) => void run(async () => {
        await removeItem(client.writer, step.id);
        return `Schritt entfernt: ${step.title}`;
      })}
    />
  );
  const bugsBox = (
    <BugsBox
      bugs={bugs}
      busy={busy}
      onReport={(payload) => run(async () => {
        await reportBug(client.writer, quest.id, payload, nextPosition(bugs));
        return `Bug gemeldet: ${payload.title}`;
      })}
      onToggle={(bug) => void run(async () => {
        await setBugFixed(client.writer, bug.id, !bug.fixed);
        return bug.fixed ? `Wieder offen: ${bug.title}` : `Behoben: ${bug.title}`;
      })}
      onRemove={(bug) => void run(async () => {
        await removeItem(client.writer, bug.id);
        return `Bug entfernt: ${bug.title}`;
      })}
    />
  );
  const activity = <Activity client={client} today={today} />;

  return (
    <View style={styles.lens} testID="dev-lens" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <MetaBox meta={meta} onSave={(next) => updateDevMeta(client.writer, quest, next)} />
      <Progress client={client} today={today} done={doneSteps} total={steps.length} />
      {message !== null && (
        <Text style={styles.message} testID="dev-message" accessibilityRole="alert">
          {message}
        </Text>
      )}
      {wide ? (
        <>
          <View style={styles.columns}>
            <View style={styles.column}>{stepsBox}</View>
            <View style={styles.column}>{bugsBox}</View>
          </View>
          {activity}
        </>
      ) : (
        <>
          <View style={styles.tabs} role="tablist" accessibilityLabel="Bereiche der Quest">
            {(
              [
                ['steps', `Schritte ${doneSteps}/${steps.length}`],
                ['bugs', openBugs > 0 ? `Bugs ${openBugs}` : 'Bugs'],
                ['activity', 'Aktivität'],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                role="tab"
                aria-selected={tab === key}
                testID={`dev-tab-${key}`}
                style={[styles.tab, tab === key && styles.tabSelected]}
                onPress={() => setTab(key)}
              >
                <Text style={[styles.tabText, tab === key && styles.tabTextSelected]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {tab === 'steps' ? stepsBox : tab === 'bugs' ? bugsBox : activity}
        </>
      )}
    </View>
  );
}

function nextPosition(items: readonly { position: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.position + 1), 0);
}

function Progress({ client, today, done, total }: { client: SyncClient; today: string; done: number; total: number }) {
  const completionRows = useRows<{ dedup_key: string | null; local_day: string; quest_payload: string | null }>(client.database, DEV_COMPLETIONS, [weekStartOf(today)]);
  const week = useMemo(() => storyPointsOfWeek(completedDevQuestsOf(completionRows), today), [completionRows, today]);
  return (
    <View style={styles.card}>
      <Text style={styles.body} testID="dev-progress">
        {total === 0 ? 'Noch keine Schritte' : `${done} von ${total} Schritten`}
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${total === 0 ? 0 : Math.round((done / total) * 100)}%` }]} />
      </View>
      <Text style={styles.muted} testID="dev-week-sp">
        Diese Woche erledigt: {week} Story {week === 1 ? 'Point' : 'Points'}
      </Text>
    </View>
  );
}

function MetaBox({ meta, onSave }: { meta: DevMeta; onSave: (meta: DevMeta) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return <MetaForm initial={fieldsOfMeta(meta)} onCancel={() => setEditing(false)} onSave={async (next) => {
      await onSave(next);
      setEditing(false);
    }} />;
  }
  const environment = environmentLabel(meta.environment);
  return (
    <View style={styles.chips} testID="dev-meta">
      {meta.branch !== null && (
        <Text style={[styles.chip, styles.mono]} testID="dev-meta-branch" numberOfLines={1}>
          {meta.branch}
        </Text>
      )}
      {meta.pullRequestUrl !== null && (
        <Pressable role="link" testID="dev-meta-pr" accessibilityLabel={`Pull Request öffnen: ${meta.pullRequestUrl}`} onPress={() => void Linking.openURL(meta.pullRequestUrl!)}>
          <Text style={[styles.chip, styles.link]}>{pullRequestLabel(meta.pullRequestUrl)}</Text>
        </Pressable>
      )}
      {environment !== null && (
        <Text style={styles.chip} testID="dev-meta-env">
          {environment}
        </Text>
      )}
      {meta.storyPoints !== null && (
        <Text style={styles.chip} testID="dev-meta-sp">
          {meta.storyPoints} SP
        </Text>
      )}
      <Pressable role="button" testID="dev-meta-edit" style={styles.chipButton} onPress={() => setEditing(true)}>
        <Text style={styles.chipButtonText}>
          {meta.branch === null && meta.pullRequestUrl === null && meta.environment === null && meta.storyPoints === null ? 'Branch, PR und Story Points angeben' : 'Bearbeiten'}
        </Text>
      </Pressable>
    </View>
  );
}

function MetaForm({ initial, onSave, onCancel }: { initial: MetaFields; onSave: (meta: DevMeta) => Promise<void>; onCancel: () => void }) {
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const parsed = parseMetaFields(fields);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    try {
      await onSave(parsed.meta);
    } catch (thrown) {
      setError(`Das ging nicht: ${messageOf(thrown)}`);
    }
  };
  return (
    <View style={styles.card} testID="dev-meta-form">
      <Field label="Branch" value={fields.branch} testID="dev-meta-branch-input" placeholder="feat/…" onChange={(branch) => setFields((current) => ({ ...current, branch }))} />
      <Field label="PR-Link" value={fields.pullRequestUrl} testID="dev-meta-pr-input" placeholder="https://github.com/…/pull/1" onChange={(pullRequestUrl) => setFields((current) => ({ ...current, pullRequestUrl }))} />
      <Text style={styles.label}>Umgebung</Text>
      <View style={styles.chips}>
        {ENVIRONMENTS.map(([value, label]) => (
          <Pressable
            key={value}
            role="radio"
            aria-checked={fields.environment === value}
            testID={`dev-meta-env-${value}`}
            style={[styles.chipButton, fields.environment === value && styles.chipSelected]}
            onPress={() => setFields((current) => ({ ...current, environment: current.environment === value ? null : value }))}
          >
            <Text style={styles.chipButtonText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Story Points" value={fields.storyPoints} testID="dev-meta-sp-input" placeholder="0 bis 100" numeric onChange={(storyPoints) => setFields((current) => ({ ...current, storyPoints }))} />
      {error !== null && (
        <Text style={styles.error} testID="dev-meta-error">
          {error}
        </Text>
      )}
      <View style={styles.chips}>
        <Pressable role="button" testID="dev-meta-save" style={styles.primary} onPress={() => void save()}>
          <Text style={styles.primaryText}>Speichern</Text>
        </Pressable>
        <Pressable role="button" testID="dev-meta-cancel" style={styles.secondary} onPress={onCancel}>
          <Text style={styles.secondaryText}>Abbrechen</Text>
        </Pressable>
      </View>
    </View>
  );
}

function StepsBox({
  steps,
  busy,
  showsXp,
  onToggle,
  onAdd,
  onRemove,
}: {
  steps: readonly Step[];
  busy: boolean;
  showsXp: boolean;
  onToggle: (step: Step) => void;
  onAdd: (title: string) => Promise<void>;
  onRemove: (step: Step) => void;
}) {
  const [title, setTitle] = useState('');
  const add = async () => {
    const trimmed = Array.from(title.trim().replace(/\s+/gu, ' ')).slice(0, 200).join('');
    if (trimmed === '') {
      return;
    }
    setTitle('');
    await onAdd(trimmed);
  };
  return (
    <View style={styles.box} testID="dev-steps">
      <Text style={styles.sectionTitle}>Schritte</Text>
      {steps.length === 0 && (
        <Text style={styles.muted}>{showsXp ? 'Zerleg die Aufgabe in Schritte; jeder bringt beim ersten Abhaken 20 XP.' : 'Zerleg die Aufgabe in Schritte.'}</Text>
      )}
      {steps.map((step, index) => (
        <View key={step.id} style={styles.itemRow}>
          <Pressable
            role="checkbox"
            aria-checked={step.done}
            disabled={busy}
            testID={`dev-step-${index}`}
            accessibilityLabel={step.title}
            style={styles.itemMain}
            onPress={() => onToggle(step)}
          >
            <View style={[styles.box18, step.done && styles.box18Done]}>{step.done && <Text style={styles.check}>✓</Text>}</View>
            <Text style={[styles.itemText, step.done && styles.itemDone]}>{step.title}</Text>
          </Pressable>
          <Pressable role="button" testID={`dev-step-${index}-remove`} accessibilityLabel={`Schritt entfernen: ${step.title}`} style={styles.remove} onPress={() => onRemove(step)}>
            <Text style={styles.removeText}>×</Text>
          </Pressable>
        </View>
      ))}
      <View style={styles.addRow}>
        <TextInput
          testID="dev-step-input"
          accessibilityLabel="Neuer Schritt"
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={() => void add()}
          placeholder="Schritt hinzufügen"
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.grow]}
        />
        <Pressable role="button" testID="dev-step-add" style={styles.secondary} onPress={() => void add()}>
          <Text style={styles.secondaryText}>Hinzufügen</Text>
        </Pressable>
      </View>
    </View>
  );
}

function BugsBox({
  bugs,
  busy,
  onReport,
  onToggle,
  onRemove,
}: {
  bugs: readonly Bug[];
  busy: boolean;
  onReport: (payload: Extract<ReturnType<typeof bugPayloadOf>, { ok: true }>['payload']) => Promise<void>;
  onToggle: (bug: Bug) => void;
  onRemove: (bug: Bug) => void;
}) {
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<Bug['severity']>('P2');
  const [repro, setRepro] = useState('');
  const [error, setError] = useState<string | null>(null);
  const report = async () => {
    const parsed = bugPayloadOf({ title, severity, reproSteps: repro });
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    setTitle('');
    setRepro('');
    await onReport(parsed.payload);
  };
  return (
    <View style={styles.box} testID="dev-bugs">
      <Text style={styles.sectionTitle}>Bug melden</Text>
      <TextInput
        testID="dev-bug-title"
        accessibilityLabel="Titel des Bugs"
        value={title}
        onChangeText={setTitle}
        placeholder="Was ist passiert?"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <View style={styles.chips} role="radiogroup" accessibilityLabel="Schweregrad">
        {(['P1', 'P2', 'P3'] as const).map((value) => (
          <Pressable
            key={value}
            role="radio"
            aria-checked={severity === value}
            testID={`dev-bug-severity-${value}`}
            style={[styles.chipButton, severity === value && { borderColor: SEVERITY_COLOR[value], backgroundColor: tint(SEVERITY_COLOR[value], 0.16) }]}
            onPress={() => setSeverity(value)}
          >
            <Text style={styles.chipButtonText}>{value}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        testID="dev-bug-repro"
        accessibilityLabel="Schritte zum Nachstellen"
        value={repro}
        onChangeText={setRepro}
        placeholder="Schritte zum Nachstellen (optional)"
        placeholderTextColor={colors.muted}
        multiline
        style={[styles.input, styles.multiline]}
      />
      {error !== null && (
        <Text style={styles.error} testID="dev-bug-error">
          {error}
        </Text>
      )}
      <Pressable role="button" testID="dev-bug-report" disabled={busy} style={styles.primary} onPress={() => void report()}>
        <Text style={styles.primaryText}>Bug anlegen</Text>
      </Pressable>
      {bugs.map((bug, index) => (
        <View key={bug.id} style={styles.bug} testID={`dev-bug-${index}`}>
          <View style={[styles.itemRow, styles.stretch]}>
            <Text style={[styles.severity, { color: bug.fixed ? colors.muted : SEVERITY_COLOR[bug.severity], borderColor: bug.fixed ? colors.line : SEVERITY_COLOR[bug.severity] }]}>
              {bug.severity}
            </Text>
            <Text style={[styles.itemText, styles.grow, bug.fixed && styles.itemDone]}>{bug.title}</Text>
            <Pressable role="button" testID={`dev-bug-${index}-remove`} accessibilityLabel={`Bug entfernen: ${bug.title}`} style={styles.remove} onPress={() => onRemove(bug)}>
              <Text style={styles.removeText}>×</Text>
            </Pressable>
          </View>
          {bug.reproSteps !== null && (
            <Text style={styles.muted} testID={`dev-bug-${index}-repro`} numberOfLines={4}>
              {bug.reproSteps}
            </Text>
          )}
          <Pressable role="button" disabled={busy} testID={`dev-bug-${index}-toggle`} style={styles.chipButton} onPress={() => onToggle(bug)}>
            <Text style={styles.chipButtonText}>{bug.fixed ? 'Wieder öffnen' : 'Behoben'}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const HEAT_COLORS = [colors.surface2, tint(colors.dev, 0.45), tint(colors.dev, 0.65), tint(colors.dev, 0.85), colors.dev] as const;

function Activity({ client, today }: { client: SyncClient; today: string }) {
  const rows = useRows<{ day: string; count: number }>(client.database, DEV_ACTIVITY, [heatmapStart(today)]);
  const counts = useMemo(() => new Map(rows.map((row) => [row.day, Number(row.count)])), [rows]);
  const grid = useMemo(() => heatmapOf(counts, today), [counts, today]);
  const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
  return (
    <View style={styles.box} testID="dev-activity">
      <Text style={styles.sectionTitle}>Aktivität</Text>
      <Text style={styles.muted} testID="dev-activity-total">
        {total} {total === 1 ? 'Aktivität' : 'Aktivitäten'} in {HEATMAP_WEEKS} Wochen, heute {counts.get(today) ?? 0}
      </Text>
      <View
        style={styles.heat}
        role="img"
        accessibilityLabel={`Heatmap deiner DEV-Aktivität: ${total} in den letzten ${HEATMAP_WEEKS} Wochen`}
      >
        {grid.map((week) => (
          <View key={week[0]!.day} style={styles.heatWeek}>
            {week.map((cell) => (
              <View
                key={cell.day}
                style={[styles.heatCell, { backgroundColor: cell.level === null ? 'transparent' : HEAT_COLORS[cell.level] }]}
              />
            ))}
          </View>
        ))}
      </View>
      <Text style={styles.muted}>Abgehakte Schritte und Dev-Quests sowie Fokus-Sessions an Dev-Quests, je Tag.</Text>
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
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  lens: {
    gap: 16,
  },
  card: {
    gap: 8,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  fill: {
    height: 6,
    backgroundColor: colors.dev,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.dev, 0.16),
  },
  columns: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  column: {
    flex: 1,
    minWidth: 0,
  },
  tabs: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSelected: {
    backgroundColor: colors.surface2,
  },
  tabText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  tabTextSelected: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  box: {
    gap: 10,
  },
  sectionTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  box18: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box18Done: {
    borderColor: colors.dev,
    backgroundColor: colors.dev,
  },
  check: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
  },
  itemText: {
    flexShrink: 1,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  itemDone: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  remove: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: {
    color: colors.muted,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  stretch: {
    alignSelf: 'stretch',
  },
  input: {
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
  multiline: {
    minHeight: 72,
    paddingVertical: 10,
    textAlignVertical: 'top',
  },
  error: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  bug: {
    gap: 6,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'flex-start',
  },
  severity: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  chip: {
    maxWidth: 260,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  mono: {
    fontFamily: 'monospace',
  },
  link: {
    color: colors.dev,
    textDecorationLine: 'underline',
  },
  chipButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  chipSelected: {
    borderColor: colors.dev,
    backgroundColor: tint(colors.dev, 0.16),
  },
  chipButtonText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  label: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  field: {
    gap: 4,
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.dev,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  heat: {
    flexDirection: 'row',
    gap: 3,
  },
  heatWeek: {
    gap: 3,
  },
  heatCell: {
    width: 13,
    height: 13,
    borderRadius: 3,
  },
});
