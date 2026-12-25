import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { countsPages, readingProgress, stepProgress } from '@shinka/lenses';
import { useShowsXp, useShowsXpInMessages } from '../../account/preferences';
import { messageOf } from '../../account/text';
import type { QuestRow } from '../../quests/rows';
import { useRows } from '../../sync/hooks';
import type { SyncClient } from '../../sync/sync-client';
import { colors } from '../../ui/theme';
import {
  addSource,
  addSubquestion,
  addTimelineEntry,
  captureInsight,
  editSubquestion,
  insightsOf,
  ITEMS_OF_QUEST,
  LINKS_OF_QUEST,
  linksOf,
  nextPosition,
  NOTES_OF_QUEST,
  readingNowOf,
  removeInsight,
  removeItemWithLinks,
  removeSource,
  researchQuestionOf,
  setAnswered,
  sourcesOf,
  subquestionsOf,
  timelineOf,
  updateInsight,
  updateResearchQuestion,
  updateSource,
  updateTimelineEntry,
  type KnowledgeItemRow,
  type LinkRow,
  type Links,
  type NoteRow,
  type Subquestion,
} from './data';
import { parseQuestionText } from './forms';
import { InsightsBox } from './insights';
import { countLabel, PAGE_STEP } from './labels';
import { SourcesBox } from './sources';
import { styles } from './styles';
import { TimelineBox } from './timeline';

type Tab = 'insights' | 'sources' | 'timeline';

/**
 * Ab dieser Breite stehen Erkenntnisse links und Quellen mit Zeitleiste rechts; darunter werden sie zu
 * Tabs. Eine dritte Spalte bräuchte mehr Platz, als der Detailbereich hat (höchstens 720 Pixel).
 */
const COLUMNS_FROM = 600;

/**
 * Lens „Wissen“ (Roadmap-Schritt 6, Teil 2, ADR 0025): eine Recherche. Oben die Forschungsfrage und die
 * Teilfragen; darunter Erkenntnisse, Quellen und eine Zeitleiste zum Thema. XP bringen nur Erkenntnisse,
 * jede einmal 15 KNW.
 */
export function KnowledgeLens({ client, quest, timeZone }: { client: SyncClient; quest: QuestRow; timeZone: string }) {
  const itemRows = useRows<KnowledgeItemRow>(client.database, ITEMS_OF_QUEST, [quest.id]);
  const showsXp = useShowsXp();
  const xpInMessages = useShowsXpInMessages();
  const noteRows = useRows<NoteRow>(client.database, NOTES_OF_QUEST, [quest.id]);
  const linkRows = useRows<LinkRow>(client.database, LINKS_OF_QUEST, [quest.id]);
  const sources = useMemo(() => sourcesOf(itemRows), [itemRows]);
  const subquestions = useMemo(() => subquestionsOf(itemRows), [itemRows]);
  const timeline = useMemo(() => timelineOf(itemRows), [itemRows]);
  const insights = useMemo(() => insightsOf(noteRows), [noteRows]);
  const links = useMemo(
    () =>
      linksOf(
        linkRows,
        new Set(insights.map((insight) => insight.id)),
        new Set([...subquestions, ...timeline].map((item) => item.id)),
      ),
    [linkRows, insights, subquestions, timeline],
  );
  const readingNow = readingNowOf(sources);
  const reading = readingProgress(sources.map((source) => source.payload));

  const [width, setWidth] = useState(0);
  const [tab, setTab] = useState<Tab>('insights');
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

  /** Führt eine Änderung aus und meldet, ob sie gelang; Formulare leeren sich nur dann. */
  const run = async (action: () => Promise<string | null>): Promise<boolean> => {
    if (busy) {
      return false;
    }
    setBusy(true);
    try {
      setMessage(await action());
      return true;
    } catch (thrown) {
      setMessage(`Das ging nicht: ${messageOf(thrown)}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const insightsBox = (
    <InsightsBox
      insights={insights}
      sources={sources}
      defaultSourceId={readingNow ?? sources[0]?.id ?? null}
      subquestions={subquestions}
      timeline={timeline}
      links={links}
      busy={busy}
      showsXp={showsXp}
      onCapture={(draft) =>
        run(async () => {
          const { xp } = await captureInsight(client, quest.id, draft, { now: new Date().toISOString(), timeZone });
          return xp && xpInMessages ? '+15 XP Knowledge' : 'Erkenntnis festgehalten.';
        })
      }
      onUpdate={(insight, draft) =>
        run(async () => {
          await updateInsight(client.writer, insight.id, draft, linkRows);
          return 'Erkenntnis geändert.';
        })
      }
      onRemove={(insight) =>
        void run(async () => {
          await removeInsight(client.writer, insight.id, linkRows);
          return xpInMessages ? 'Erkenntnis gelöscht; ihre XP bleiben.' : 'Erkenntnis gelöscht.';
        })
      }
    />
  );
  const sourcesBox = (
    <SourcesBox
      sources={sources}
      insights={insights}
      readingNow={readingNow}
      busy={busy}
      onAdd={(payload) =>
        run(async () => {
          await addSource(client.writer, quest.id, payload, nextPosition(sources));
          return `Quelle hinzugefügt: ${payload.title}`;
        })
      }
      onUpdate={(source, payload) =>
        run(async () => {
          await updateSource(client.writer, source.id, payload);
          return null;
        })
      }
      onStep={(source, direction) =>
        void run(async () => {
          const next = stepProgress(source.payload, countsPages(source.payload) ? direction * PAGE_STEP : direction);
          await updateSource(client.writer, source.id, next);
          return null;
        })
      }
      onRemove={(source) => void run(() => removeSource(client.writer, source, insights))}
    />
  );
  const timelineBox = (
    <TimelineBox
      timeline={timeline}
      links={links}
      busy={busy}
      onAdd={(payload) =>
        run(async () => {
          await addTimelineEntry(client.writer, quest.id, payload, nextPosition(timeline));
          return null;
        })
      }
      onUpdate={(entry, payload) =>
        run(async () => {
          await updateTimelineEntry(client.writer, entry.id, payload);
          return null;
        })
      }
      onRemove={(entry) =>
        void run(async () => {
          await removeItemWithLinks(client.writer, entry.id, linkRows);
          return `Eintrag entfernt: ${entry.payload.text}`;
        })
      }
    />
  );

  return (
    <View style={styles.lens} testID="knowledge-lens" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <ResearchQuestion question={researchQuestionOf(quest)} onSave={(text) => updateResearchQuestion(client.writer, quest.id, text)} />
      <Subquestions
        subquestions={subquestions}
        links={links}
        reading={reading}
        busy={busy}
        onAdd={(text) =>
          run(async () => {
            await addSubquestion(client.writer, quest.id, text, nextPosition(subquestions));
            return null;
          })
        }
        onToggle={(subquestion) =>
          void run(async () => {
            await setAnswered(client.writer, subquestion.id, !subquestion.answered);
            return null;
          })
        }
        onEdit={(subquestion, text) =>
          run(async () => {
            await editSubquestion(client.writer, subquestion.id, text);
            return null;
          })
        }
        onRemove={(subquestion) =>
          void run(async () => {
            await removeItemWithLinks(client.writer, subquestion.id, linkRows);
            return `Teilfrage entfernt: ${subquestion.text}`;
          })
        }
      />
      {message !== null && (
        <Text style={styles.message} testID="knowledge-message" accessibilityRole="alert">
          {message}
        </Text>
      )}
      {wide ? (
        <View style={styles.columns}>
          <View style={styles.column}>
            <Text style={styles.sectionTitle}>Erkenntnisse</Text>
            {insightsBox}
          </View>
          <View style={styles.column}>
            <Text style={styles.sectionTitle}>Quellen</Text>
            {sourcesBox}
            <Text style={styles.sectionTitle}>Zeitleiste</Text>
            {timelineBox}
          </View>
        </View>
      ) : (
        <>
          <View style={styles.tabs} role="tablist" accessibilityLabel="Bereiche der Recherche">
            {(
              [
                ['insights', `Erkenntnisse ${insights.length}`],
                ['sources', `Quellen ${sources.length}`],
                ['timeline', `Zeitleiste ${timeline.length}`],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                role="tab"
                aria-selected={tab === key}
                testID={`knowledge-tab-${key}`}
                style={[styles.tab, tab === key && styles.tabSelected]}
                onPress={() => setTab(key)}
              >
                <Text style={[styles.tabText, tab === key && styles.tabTextSelected]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {tab === 'insights' ? insightsBox : tab === 'sources' ? sourcesBox : timelineBox}
        </>
      )}
    </View>
  );
}

function ResearchQuestion({ question, onSave }: { question: string; onSave: (text: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const parsed = parseQuestionText(draft ?? '', 'Forschungsfrage');
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    try {
      await onSave(parsed.value);
      setError(null);
      setDraft(null);
    } catch (thrown) {
      setError(`Das ging nicht: ${messageOf(thrown)}`);
    }
  };
  return (
    <View style={styles.box}>
      <Text style={styles.label}>Forschungsfrage</Text>
      {draft === null ? (
        <Pressable role="button" testID="knowledge-question-edit" accessibilityLabel={`Forschungsfrage ändern: ${question}`} onPress={() => setDraft(question)}>
          <Text style={styles.question} testID="knowledge-question">
            {question}
          </Text>
        </Pressable>
      ) : (
        <>
          <TextInput
            testID="knowledge-question-input"
            accessibilityLabel="Forschungsfrage"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void save()}
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
          {error !== null && (
            <Text style={styles.error} testID="knowledge-question-error">
              {error}
            </Text>
          )}
          <View style={styles.chips}>
            <Pressable role="button" testID="knowledge-question-save" style={styles.primary} onPress={() => void save()}>
              <Text style={styles.primaryText}>Speichern</Text>
            </Pressable>
            <Pressable role="button" testID="knowledge-question-cancel" style={styles.secondary} onPress={() => setDraft(null)}>
              <Text style={styles.secondaryText}>Abbrechen</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function Subquestions({
  subquestions,
  links,
  reading,
  busy,
  onAdd,
  onToggle,
  onEdit,
  onRemove,
}: {
  subquestions: readonly Subquestion[];
  links: Links;
  reading: number | null;
  busy: boolean;
  onAdd: (text: string) => Promise<boolean>;
  onToggle: (subquestion: Subquestion) => void;
  onEdit: (subquestion: Subquestion, text: string) => Promise<boolean>;
  onRemove: (subquestion: Subquestion) => void;
}) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ readonly id: string; readonly text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answered = subquestions.filter((subquestion) => subquestion.answered).length;

  const add = async () => {
    if (text.trim() === '') {
      return;
    }
    const parsed = parseQuestionText(text, 'Teilfrage');
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    if (await onAdd(parsed.value)) {
      setText('');
    }
  };
  const saveEdit = async (subquestion: Subquestion) => {
    const parsed = parseQuestionText(editing?.text ?? '', 'Teilfrage');
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    if (await onEdit(subquestion, parsed.value)) {
      setEditing(null);
    }
  };

  return (
    <View style={styles.card} testID="knowledge-subquestions">
      <Text style={styles.sectionTitle}>Teilfragen</Text>
      <Text style={styles.muted} testID="knowledge-progress">
        {[
          subquestions.length === 0 ? 'Noch keine Teilfragen' : `${answered} von ${subquestions.length} beantwortet`,
          reading === null ? null : `${reading} % gelesen`,
        ]
          .filter((part) => part !== null)
          .join(' · ')}
      </Text>
      {subquestions.length > 0 && (
        <View style={styles.segments}>
          {subquestions.map((subquestion, index) => (
            <View key={subquestion.id} style={[styles.segment, index < answered && styles.segmentDone]} />
          ))}
        </View>
      )}
      {subquestions.map((subquestion, index) => {
        const support = links.notesOfItem.get(subquestion.id)?.size ?? 0;
        if (editing?.id === subquestion.id) {
          return (
            <View key={subquestion.id} style={styles.addRow}>
              <TextInput
                testID={`knowledge-sub-${index}-input`}
                accessibilityLabel="Teilfrage"
                value={editing.text}
                onChangeText={(value) => setEditing({ id: subquestion.id, text: value })}
                onSubmitEditing={() => void saveEdit(subquestion)}
                style={[styles.input, styles.grow]}
              />
              <Pressable role="button" testID={`knowledge-sub-${index}-save`} style={styles.secondary} onPress={() => void saveEdit(subquestion)}>
                <Text style={styles.secondaryText}>Speichern</Text>
              </Pressable>
            </View>
          );
        }
        return (
          <View key={subquestion.id} style={styles.itemRow}>
            <Pressable
              role="checkbox"
              aria-checked={subquestion.answered}
              disabled={busy}
              testID={`knowledge-sub-${index}`}
              accessibilityLabel={subquestion.text}
              style={styles.itemMain}
              onPress={() => onToggle(subquestion)}
            >
              <View style={[styles.box18, subquestion.answered && styles.box18Done]}>{subquestion.answered && <Text style={styles.check}>✓</Text>}</View>
              <View style={styles.itemTexts}>
                <Text style={[styles.itemText, subquestion.answered && styles.itemDone]}>{subquestion.text}</Text>
                <Text style={styles.muted} testID={`knowledge-sub-${index}-support`}>
                  {support === 0 ? 'Noch keine Erkenntnis stützt sie' : `${countLabel(support, 'Erkenntnis stützt', 'Erkenntnisse stützen')} sie`}
                </Text>
              </View>
            </Pressable>
            <Pressable
              role="button"
              testID={`knowledge-sub-${index}-edit`}
              accessibilityLabel={`Teilfrage ändern: ${subquestion.text}`}
              style={styles.icon}
              onPress={() => setEditing({ id: subquestion.id, text: subquestion.text })}
            >
              <Text style={styles.iconText}>✎</Text>
            </Pressable>
            <Pressable
              role="button"
              testID={`knowledge-sub-${index}-remove`}
              accessibilityLabel={`Teilfrage entfernen: ${subquestion.text}`}
              style={styles.icon}
              onPress={() => onRemove(subquestion)}
            >
              <Text style={styles.iconText}>×</Text>
            </Pressable>
          </View>
        );
      })}
      {error !== null && (
        <Text style={styles.error} testID="knowledge-sub-error">
          {error}
        </Text>
      )}
      <View style={styles.addRow}>
        <TextInput
          testID="knowledge-sub-input"
          accessibilityLabel="Neue Teilfrage"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void add()}
          placeholder="Teilfrage hinzufügen"
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.grow]}
        />
        <Pressable role="button" testID="knowledge-sub-add" style={styles.secondary} onPress={() => void add()}>
          <Text style={styles.secondaryText}>Hinzufügen</Text>
        </Pressable>
      </View>
    </View>
  );
}
