import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { countsPages, SOURCE_TYPE_LABELS, SOURCE_TYPES, sourcePercent, type SourcePayload } from '@shinka/lenses';
import type { Insight, Source } from './data';
import { EMPTY_SOURCE, fieldsOfSource, parseSourceFields, type SourceFields } from './forms';
import { countLabel, PAGE_STEP, progressText } from './labels';
import { Chip, Field } from './parts';
import { styles } from './styles';

function SourceForm({
  start,
  busy,
  prefix,
  onSave,
  onCancel,
}: {
  start: SourceFields;
  busy: boolean;
  prefix: string;
  onSave: (payload: SourcePayload) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const pages = fields.pagesTotal.trim() !== '';
  const save = async () => {
    const parsed = parseSourceFields(fields);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    if ((await onSave(parsed.value)) && onCancel === undefined) {
      setFields((current) => ({ ...EMPTY_SOURCE, sourceType: current.sourceType }));
    }
  };
  return (
    <View style={styles.card} testID={`${prefix}-form`}>
      <Text style={styles.sectionTitle}>{onCancel === undefined ? 'Quelle hinzufügen' : 'Quelle ändern'}</Text>
      <View style={styles.chips} role="radiogroup" accessibilityLabel="Art der Quelle">
        {SOURCE_TYPES.map((type) => (
          <Chip
            key={type}
            radio
            label={SOURCE_TYPE_LABELS[type]}
            selected={fields.sourceType === type}
            testID={`${prefix}-type-${type}`}
            onPress={() => setFields((current) => ({ ...current, sourceType: type }))}
          />
        ))}
      </View>
      <Field label="Titel" value={fields.title} testID={`${prefix}-title`} onChange={(title) => setFields((current) => ({ ...current, title }))} />
      <Field
        label="Autorin oder Autor"
        value={fields.author}
        testID={`${prefix}-author`}
        placeholder="optional"
        onChange={(author) => setFields((current) => ({ ...current, author }))}
      />
      <Field
        label="Seitenzahl, ohne zählt der Fortschritt in Prozent"
        value={fields.pagesTotal}
        testID={`${prefix}-pages`}
        placeholder="optional"
        numeric
        onChange={(pagesTotal) => setFields((current) => ({ ...current, pagesTotal }))}
      />
      <Field
        label={pages ? 'Gelesene Seiten' : 'Gelesen in Prozent'}
        value={fields.progress}
        testID={`${prefix}-progress`}
        placeholder="0"
        numeric
        onChange={(progress) => setFields((current) => ({ ...current, progress }))}
      />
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

export function SourcesBox({
  sources,
  insights,
  readingNow,
  busy,
  onAdd,
  onUpdate,
  onStep,
  onRemove,
}: {
  sources: readonly Source[];
  insights: readonly Insight[];
  readingNow: string | null;
  busy: boolean;
  onAdd: (payload: SourcePayload) => Promise<boolean>;
  onUpdate: (source: Source, payload: SourcePayload) => Promise<boolean>;
  onStep: (source: Source, direction: 1 | -1) => void;
  onRemove: (source: Source) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <View style={styles.box} testID="knowledge-sources">
      {sources.length === 0 && <Text style={styles.muted}>Bücher, Artikel, Videos und Primärquellen, aus denen deine Erkenntnisse stammen.</Text>}
      {sources.map((source, index) => {
        if (editing === source.id) {
          return (
            <SourceForm
              key={source.id}
              start={fieldsOfSource(source.payload)}
              busy={busy}
              prefix="knowledge-source-edit"
              onSave={async (payload) => {
                const saved = await onUpdate(source, payload);
                if (saved) {
                  setEditing(null);
                }
                return saved;
              }}
              onCancel={() => setEditing(null)}
            />
          );
        }
        const percent = sourcePercent(source.payload);
        const count = insights.filter((insight) => insight.sourceId === source.id).length;
        return (
          <View key={source.id} style={styles.card} testID={`knowledge-source-${index}`}>
            <View style={styles.chips}>
              <Text style={styles.label}>{SOURCE_TYPE_LABELS[source.payload.sourceType]}</Text>
              {readingNow === source.id && (
                <Text style={styles.badge} testID={`knowledge-source-${index}-now`}>
                  liest du gerade
                </Text>
              )}
            </View>
            {source.payload.author !== undefined && <Text style={styles.muted}>{source.payload.author}</Text>}
            <Text style={styles.body} testID={`knowledge-source-${index}-title`}>
              {source.payload.title}
            </Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${percent}%` }]} />
            </View>
            <View style={styles.itemRow}>
              <Text style={[styles.muted, styles.grow]} testID={`knowledge-source-${index}-progress`}>
                {progressText(source.payload)}
              </Text>
              <Pressable
                role="button"
                disabled={busy}
                testID={`knowledge-source-${index}-less`}
                accessibilityLabel={countsPages(source.payload) ? `${PAGE_STEP} Seiten zurück` : '5 Prozent zurück'}
                style={styles.icon}
                onPress={() => onStep(source, -1)}
              >
                <Text style={styles.iconText}>−</Text>
              </Pressable>
              <Pressable
                role="button"
                disabled={busy}
                testID={`knowledge-source-${index}-more`}
                accessibilityLabel={countsPages(source.payload) ? `${PAGE_STEP} Seiten weiter` : '5 Prozent weiter'}
                style={styles.icon}
                onPress={() => onStep(source, 1)}
              >
                <Text style={styles.iconText}>+</Text>
              </Pressable>
            </View>
            <Text style={styles.muted} testID={`knowledge-source-${index}-count`}>
              {count === 0 ? 'Noch keine Erkenntnis' : countLabel(count, 'Erkenntnis', 'Erkenntnisse')}
            </Text>
            <View style={styles.chips}>
              <Pressable role="button" testID={`knowledge-source-${index}-edit`} style={styles.secondary} onPress={() => setEditing(source.id)}>
                <Text style={styles.secondaryText}>Bearbeiten</Text>
              </Pressable>
              <Pressable role="button" testID={`knowledge-source-${index}-remove`} style={styles.secondary} onPress={() => onRemove(source)}>
                <Text style={styles.secondaryText}>Entfernen</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
      <SourceForm start={EMPTY_SOURCE} busy={busy} prefix="knowledge-source-new" onSave={onAdd} />
    </View>
  );
}
