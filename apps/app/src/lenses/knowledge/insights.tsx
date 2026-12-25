import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { timelineWhen } from '@shinka/lenses';
import type { Insight, InsightDraft, Links, Source, Subquestion, TimelineEntry } from './data';
import { parseInsightFields, type InsightFields } from './forms';
import { countLabel, shortText, sourceShortLabel } from './labels';
import { Chip, Field } from './parts';
import { styles } from './styles';

interface FormStart {
  readonly fields: InsightFields;
  /** Gewählte Quelle, `null` für eine eigene These; ohne Angabe folgt das Formular dem Vorschlag. */
  readonly sourceId?: string | null;
  readonly itemIds: readonly string[];
  readonly noteIds: readonly string[];
}

/** Erkenntnis festhalten oder ändern: Text, Quelle oder eigene These, Stelle, Tags und Verknüpfungen. */
function InsightForm({
  start,
  suggestedSourceId = null,
  sources,
  subquestions,
  timeline,
  others,
  busy,
  prefix,
  onSave,
  onCancel,
}: {
  start: FormStart;
  /** Vorschlag für neue Erkenntnisse: die Quelle, die du gerade liest. */
  suggestedSourceId?: string | null;
  sources: readonly Source[];
  subquestions: readonly Subquestion[];
  timeline: readonly TimelineEntry[];
  others: readonly Insight[];
  busy: boolean;
  prefix: string;
  onSave: (draft: InsightDraft) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState(start.fields);
  // Solange niemand eine Quelle wählt, gilt der Vorschlag; er wandert mit, wenn du weiterliest.
  const [picked, setPicked] = useState<{ readonly id: string | null } | null>(start.sourceId === undefined ? null : { id: start.sourceId });
  const sourceId = picked === null ? suggestedSourceId : picked.id;
  const [itemIds, setItemIds] = useState<ReadonlySet<string>>(new Set(start.itemIds));
  const [noteIds, setNoteIds] = useState<ReadonlySet<string>>(new Set(start.noteIds));
  const [error, setError] = useState<string | null>(null);
  // Eine gewählte Quelle, die es nicht mehr gibt, gilt als eigene These.
  const chosen = sources.some((source) => source.id === sourceId) ? sourceId : null;

  const toggle = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
    const next = new Set(set);
    if (!next.delete(id)) {
      next.add(id);
    }
    return next;
  };

  const save = async () => {
    const parsed = parseInsightFields(fields);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    const existing = new Set([...subquestions, ...timeline].map((item) => item.id));
    const known = new Set(others.map((other) => other.id));
    const saved = await onSave({
      ...parsed.value,
      sourceId: chosen,
      itemIds: [...itemIds].filter((id) => existing.has(id)),
      noteIds: [...noteIds].filter((id) => known.has(id)),
    });
    if (saved && onCancel === undefined) {
      setFields((current) => ({ ...current, body: '', place: '', tags: '' }));
      setItemIds(new Set());
      setNoteIds(new Set());
    }
  };

  return (
    <View style={styles.card} testID={`${prefix}-form`}>
      <Text style={styles.sectionTitle}>{onCancel === undefined ? 'Erkenntnis festhalten' : 'Erkenntnis ändern'}</Text>
      <Field
        label="Erkenntnis"
        value={fields.body}
        testID={`${prefix}-body`}
        placeholder="Was hast du verstanden?"
        multiline
        onChange={(body) => setFields((current) => ({ ...current, body }))}
      />
      <Text style={styles.label}>Quelle</Text>
      <View style={styles.chips} role="radiogroup" accessibilityLabel="Quelle">
        {sources.map((source, index) => (
          <Chip
            key={source.id}
            radio
            label={sourceShortLabel(source)}
            selected={chosen === source.id}
            testID={`${prefix}-source-${index}`}
            onPress={() => setPicked({ id: source.id })}
          />
        ))}
        <Chip radio label="Eigene These" selected={chosen === null} testID={`${prefix}-source-none`} onPress={() => setPicked({ id: null })} />
      </View>
      {chosen !== null && (
        <Field
          label="Stelle"
          value={fields.place}
          testID={`${prefix}-place`}
          placeholder="S. 112 oder Art. 48"
          onChange={(place) => setFields((current) => ({ ...current, place }))}
        />
      )}
      <Field
        label="Tags, mit Komma getrennt"
        value={fields.tags}
        testID={`${prefix}-tags`}
        placeholder="optional"
        onChange={(tags) => setFields((current) => ({ ...current, tags }))}
      />
      {subquestions.length > 0 && (
        <>
          <Text style={styles.label}>Stützt die Teilfragen</Text>
          <View style={styles.chips}>
            {subquestions.map((subquestion, index) => (
              <Chip
                key={subquestion.id}
                label={shortText(subquestion.text)}
                selected={itemIds.has(subquestion.id)}
                testID={`${prefix}-sub-${index}`}
                onPress={() => setItemIds((current) => toggle(current, subquestion.id))}
              />
            ))}
          </View>
        </>
      )}
      {others.length > 0 && (
        <>
          <Text style={styles.label}>Verknüpft mit den Erkenntnissen</Text>
          <View style={styles.chips}>
            {others.map((other, index) => (
              <Chip
                key={other.id}
                label={shortText(other.body)}
                selected={noteIds.has(other.id)}
                testID={`${prefix}-note-${index}`}
                onPress={() => setNoteIds((current) => toggle(current, other.id))}
              />
            ))}
          </View>
        </>
      )}
      {timeline.length > 0 && (
        <>
          <Text style={styles.label}>Gehört in der Zeitleiste zu</Text>
          <View style={styles.chips}>
            {timeline.map((entry, index) => (
              <Chip
                key={entry.id}
                label={`${timelineWhen(entry.payload)}: ${shortText(entry.payload.text, 32)}`}
                selected={itemIds.has(entry.id)}
                testID={`${prefix}-time-${index}`}
                onPress={() => setItemIds((current) => toggle(current, entry.id))}
              />
            ))}
          </View>
        </>
      )}
      {error !== null && (
        <Text style={styles.error} testID={`${prefix}-error`}>
          {error}
        </Text>
      )}
      <View style={styles.chips}>
        <Pressable role="button" testID={`${prefix}-save`} disabled={busy} style={styles.primary} onPress={() => void save()}>
          <Text style={styles.primaryText}>{onCancel === undefined ? 'Festhalten' : 'Speichern'}</Text>
        </Pressable>
        {onCancel !== undefined && (
          <Pressable role="button" testID={`${prefix}-cancel`} style={styles.secondary} onPress={onCancel}>
            <Text style={styles.secondaryText}>Abbrechen</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function InsightsBox({
  insights,
  sources,
  defaultSourceId,
  subquestions,
  timeline,
  links,
  busy,
  showsXp,
  onCapture,
  onUpdate,
  onRemove,
}: {
  insights: readonly Insight[];
  sources: readonly Source[];
  defaultSourceId: string | null;
  subquestions: readonly Subquestion[];
  timeline: readonly TimelineEntry[];
  links: Links;
  busy: boolean;
  showsXp: boolean;
  onCapture: (draft: InsightDraft) => Promise<boolean>;
  onUpdate: (insight: Insight, draft: InsightDraft) => Promise<boolean>;
  onRemove: (insight: Insight) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const subquestionById = new Map(subquestions.map((subquestion) => [subquestion.id, subquestion]));
  const entryById = new Map(timeline.map((entry) => [entry.id, entry]));
  const insightById = new Map(insights.map((insight) => [insight.id, insight]));

  return (
    <View style={styles.box} testID="knowledge-insights">
      <InsightForm
        start={{ fields: { body: '', place: '', tags: '' }, itemIds: [], noteIds: [] }}
        suggestedSourceId={defaultSourceId}
        sources={sources}
        subquestions={subquestions}
        timeline={timeline}
        others={insights}
        busy={busy}
        prefix="knowledge-insight"
        onSave={onCapture}
      />
      {insights.length === 0 && (
        <Text style={styles.muted}>{showsXp ? 'Halte fest, was du beim Lesen verstehst; jede Erkenntnis bringt einmal 15 XP.' : 'Halte fest, was du beim Lesen verstehst.'}</Text>
      )}
      {insights.map((insight, index) => {
        const itemIds = [...(links.itemsOfNote.get(insight.id) ?? [])];
        const noteIds = [...(links.notesOfNote.get(insight.id) ?? [])];
        if (editing === insight.id) {
          return (
            <InsightForm
              key={insight.id}
              start={{
                fields: { body: insight.body, place: insight.place ?? '', tags: insight.tags.join(', ') },
                sourceId: insight.sourceId,
                itemIds,
                noteIds,
              }}
              sources={sources}
              subquestions={subquestions}
              timeline={timeline}
              others={insights.filter((other) => other.id !== insight.id)}
              busy={busy}
              prefix="knowledge-edit"
              onSave={async (draft) => {
                const saved = await onUpdate(insight, draft);
                if (saved) {
                  setEditing(null);
                }
                return saved;
              }}
              onCancel={() => setEditing(null)}
            />
          );
        }
        const source = insight.sourceId === null ? undefined : sourceById.get(insight.sourceId);
        const supports = itemIds.flatMap((id) => {
          const subquestion = subquestionById.get(id);
          return subquestion === undefined ? [] : [shortText(subquestion.text, 80)];
        });
        const moments = itemIds.flatMap((id) => {
          const entry = entryById.get(id);
          return entry === undefined ? [] : [`${timelineWhen(entry.payload)}: ${shortText(entry.payload.text, 60)}`];
        });
        const related = noteIds.flatMap((id) => {
          const other = insightById.get(id);
          return other === undefined ? [] : [other];
        });
        const expanded = open.has(insight.id);
        return (
          <View key={insight.id} style={styles.card} testID={`knowledge-insight-${index}`}>
            <Text style={styles.insight} testID={`knowledge-insight-${index}-body`}>
              {insight.body}
            </Text>
            <Text style={styles.muted} testID={`knowledge-insight-${index}-source`}>
              {source === undefined
                ? insight.sourceId === null
                  ? 'Eigene These'
                  : 'Quelle nicht mehr da'
                : [sourceShortLabel(source), insight.place].filter((part) => part !== null).join(' · ')}
            </Text>
            {insight.tags.length > 0 && (
              <View style={styles.chips} testID={`knowledge-insight-${index}-tags`}>
                {insight.tags.map((tag) => (
                  <Text key={tag} style={styles.tag}>
                    {tag}
                  </Text>
                ))}
              </View>
            )}
            {supports.length > 0 && (
              <Text style={styles.muted} testID={`knowledge-insight-${index}-supports`}>
                Stützt: {supports.join(' · ')}
              </Text>
            )}
            {moments.length > 0 && (
              <Text style={styles.muted} testID={`knowledge-insight-${index}-timeline`}>
                Zeitleiste: {moments.join(' · ')}
              </Text>
            )}
            {related.length > 0 && (
              <Pressable
                role="button"
                aria-expanded={expanded}
                testID={`knowledge-insight-${index}-links`}
                style={styles.chipButton}
                onPress={() =>
                  setOpen((current) => {
                    const next = new Set(current);
                    if (!next.delete(insight.id)) {
                      next.add(insight.id);
                    }
                    return next;
                  })
                }
              >
                <Text style={styles.chipText}>
                  {expanded ? 'Verknüpfungen ausblenden' : countLabel(related.length, 'Verknüpfung', 'Verknüpfungen')}
                </Text>
              </Pressable>
            )}
            {expanded &&
              related.map((other) => (
                <Text key={other.id} style={styles.muted} testID={`knowledge-insight-${index}-linked`}>
                  ↔ {shortText(other.body, 90)}
                </Text>
              ))}
            <View style={styles.chips}>
              <Pressable role="button" testID={`knowledge-insight-${index}-edit`} style={styles.secondary} onPress={() => setEditing(insight.id)}>
                <Text style={styles.secondaryText}>Bearbeiten</Text>
              </Pressable>
              {confirming === insight.id ? (
                <Pressable
                  role="button"
                  testID={`knowledge-insight-${index}-confirm`}
                  style={[styles.secondary, styles.danger]}
                  onPress={() => {
                    setConfirming(null);
                    onRemove(insight);
                  }}
                >
                  <Text style={[styles.secondaryText, styles.dangerText]}>Wirklich löschen</Text>
                </Pressable>
              ) : (
                <Pressable role="button" testID={`knowledge-insight-${index}-remove`} style={styles.secondary} onPress={() => setConfirming(insight.id)}>
                  <Text style={styles.secondaryText}>Löschen</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}
