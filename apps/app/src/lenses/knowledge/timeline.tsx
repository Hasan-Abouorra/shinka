import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { timelineWhen, type TimelineEntryPayload } from '@shinka/lenses';
import type { Links, TimelineEntry } from './data';
import { EMPTY_TIMELINE, fieldsOfTimelineEntry, parseTimelineFields, type TimelineFields } from './forms';
import { countLabel } from './labels';
import { Field } from './parts';
import { styles } from './styles';

function TimelineForm({
  start,
  busy,
  prefix,
  onSave,
  onCancel,
}: {
  start: TimelineFields;
  busy: boolean;
  prefix: string;
  onSave: (payload: TimelineEntryPayload) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const parsed = parseTimelineFields(fields);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    if ((await onSave(parsed.value)) && onCancel === undefined) {
      setFields(EMPTY_TIMELINE);
    }
  };
  return (
    <View style={styles.card} testID={`${prefix}-form`}>
      <Text style={styles.sectionTitle}>{onCancel === undefined ? 'Eintrag hinzufügen' : 'Eintrag ändern'}</Text>
      <View style={styles.addRow}>
        <View style={styles.grow}>
          <Field label="Jahr" value={fields.year} testID={`${prefix}-year`} placeholder="1919" onChange={(year) => setFields((current) => ({ ...current, year }))} />
        </View>
        <View style={styles.grow}>
          <Field
            label="Genaues Datum, optional"
            value={fields.dateLabel}
            testID={`${prefix}-date`}
            placeholder="24. März 1933"
            onChange={(dateLabel) => setFields((current) => ({ ...current, dateLabel }))}
          />
        </View>
      </View>
      <Field label="Was geschah" value={fields.text} testID={`${prefix}-text`} onChange={(text) => setFields((current) => ({ ...current, text }))} />
      {error !== null && (
        <Text style={styles.error} testID={`${prefix}-error`}>
          {error}
        </Text>
      )}
      <View style={styles.chips}>
        <Pressable role="button" testID={`${prefix}-save`} disabled={busy} style={styles.primary} onPress={() => void save()}>
          <Text style={styles.primaryText}>{onCancel === undefined ? 'Hinzufügen' : 'Speichern'}</Text>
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

/** Eigene Einträge zum Thema, nach Jahr (ADR 0025); Erkenntnisse lassen sich ihnen zuordnen. */
export function TimelineBox({
  timeline,
  links,
  busy,
  onAdd,
  onUpdate,
  onRemove,
}: {
  timeline: readonly TimelineEntry[];
  links: Links;
  busy: boolean;
  onAdd: (payload: TimelineEntryPayload) => Promise<boolean>;
  onUpdate: (entry: TimelineEntry, payload: TimelineEntryPayload) => Promise<boolean>;
  onRemove: (entry: TimelineEntry) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <View style={styles.box} testID="knowledge-timeline">
      {timeline.length === 0 && <Text style={styles.muted}>Was wann geschah, in deinen Worten; Erkenntnisse lassen sich den Einträgen zuordnen.</Text>}
      {timeline.map((entry, index) => {
        if (editing === entry.id) {
          return (
            <TimelineForm
              key={entry.id}
              start={fieldsOfTimelineEntry(entry.payload)}
              busy={busy}
              prefix="knowledge-time-edit"
              onSave={async (payload) => {
                const saved = await onUpdate(entry, payload);
                if (saved) {
                  setEditing(null);
                }
                return saved;
              }}
              onCancel={() => setEditing(null)}
            />
          );
        }
        const count = links.notesOfItem.get(entry.id)?.size ?? 0;
        return (
          <View key={entry.id} style={styles.timelineRow} testID={`knowledge-time-${index}`}>
            <View style={[styles.dot, count > 0 && styles.dotLinked]} />
            <Text style={styles.year} testID={`knowledge-time-${index}-when`}>
              {timelineWhen(entry.payload)}
            </Text>
            <View style={styles.itemTexts}>
              <Text style={styles.body} testID={`knowledge-time-${index}-text`}>
                {entry.payload.text}
              </Text>
              {count > 0 && (
                <Text style={styles.muted} testID={`knowledge-time-${index}-count`}>
                  {countLabel(count, 'Erkenntnis', 'Erkenntnisse')}
                </Text>
              )}
              <View style={styles.chips}>
                <Pressable role="button" testID={`knowledge-time-${index}-edit`} style={styles.chipButton} onPress={() => setEditing(entry.id)}>
                  <Text style={styles.chipText}>Bearbeiten</Text>
                </Pressable>
                <Pressable role="button" testID={`knowledge-time-${index}-remove`} style={styles.chipButton} onPress={() => onRemove(entry)}>
                  <Text style={styles.chipText}>Entfernen</Text>
                </Pressable>
              </View>
            </View>
          </View>
        );
      })}
      <TimelineForm start={EMPTY_TIMELINE} busy={busy} prefix="knowledge-time-new" onSave={onAdd} />
    </View>
  );
}
