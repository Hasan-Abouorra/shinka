import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { STATS } from '@shinka/core';
import { STAT_VIEWS } from '../home/widgets';
import { STAT_NAMES, STAT_SIGILS } from '../progress/progress';
import { colors, fonts, scale, sigilFont, tint } from '../ui/theme';
import {
  MAP,
  collectionLabel,
  daysLine,
  focusLine,
  readingLabel,
  starHitSizes,
  type Collection,
  type Link,
  type PathView,
  type ReadingItem,
  type StarMap,
  type Topic,
} from './explore';

export function openQuest(id: string): void {
  router.push({ pathname: '/quest/[id]', params: { id } });
}

export function openLanguage(id: string): void {
  router.push({ pathname: '/languages/[id]', params: { id } });
}

function Card({ title, testID, children }: { title: string; testID: string; children: ReactNode }) {
  return (
    <View style={[styles.card, styles.padded]} role="region" accessibilityLabel={title} testID={testID}>
      <Text style={styles.cardTitle} role="heading" aria-level={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Sterne brauchen eine Trefferfläche von mindestens 44 Punkten, auch wenn sie klein gezeichnet sind. */
const HIT = 44;

/**
 * Wissenskarte (ADR 0032, Punkte 5 bis 7): Sterne als tippbare Flächen über den Linien, damit jeder Stern
 * einen Namen für Screenreader hat. Die Karte skaliert die festen Maße auf ihre Breite.
 */
export function StarMapView({ map, selected, onSelect }: { map: StarMap; selected: string | null; onSelect: (id: string) => void }) {
  const [width, setWidth] = useState(0);
  const factor = width / MAP.width;
  const hits = starHitSizes(map.stars, factor, HIT);
  const height = MAP.height * factor;
  const at = new Map(map.stars.map((star) => [star.topic.id, star]));
  return (
    <View style={styles.mapFrame} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} testID="explore-map">
      {width > 0 && (
        <View style={{ width, height }}>
          <Svg width={width} height={height} viewBox={`0 0 ${MAP.width} ${MAP.height}`} style={StyleSheet.absoluteFill} pointerEvents="none">
            {/* Ein Kreis und die Siegel der fünf Bereiche zeigen, wo welcher Sektor liegt. */}
            <Circle cx={MAP.cx} cy={MAP.cy} r={MAP.radius * 1.04} stroke={colors.line} strokeWidth={1} fill="none" />
            {STATS.map((stat, sector) => {
              const angle = ((-90 + sector * (360 / STATS.length)) * Math.PI) / 180;
              return (
                <SvgText
                  key={stat}
                  x={MAP.cx + MAP.radius * 1.16 * Math.cos(angle)}
                  y={MAP.cy + MAP.radius * 1.16 * Math.sin(angle) + 4}
                  fontSize={12}
                  fontFamily={sigilFont}
                  fill={STAT_VIEWS[stat].color}
                  opacity={0.7}
                  textAnchor="middle"
                >
                  {STAT_SIGILS[stat]}
                </SvgText>
              );
            })}
            {map.links.map((link) => {
              const a = at.get(link.a)!;
              const b = at.get(link.b)!;
              return <Line key={`${link.a}:${link.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colors.muted} strokeOpacity={0.5} strokeWidth={1.2} />;
            })}
          </Svg>
          {map.stars.map((star, index) => {
            const size = star.r * 2 * factor;
            const hit = hits[index] ?? HIT;
            const color = STAT_VIEWS[star.topic.stat].color;
            const active = selected === star.topic.id;
            return (
              <Pressable
                key={star.topic.id}
                role="button"
                aria-pressed={active}
                accessibilityLabel={`${star.topic.title}, ${STAT_NAMES[star.topic.stat]}, ${star.topic.activeDays === 1 ? 'ein aktiver Tag' : `${star.topic.activeDays} aktive Tage`}`}
                testID={`explore-star-${star.topic.id}`}
                onPress={() => onSelect(star.topic.id)}
                style={[styles.hit, { left: star.x * factor - hit / 2, top: star.y * factor - hit / 2, width: hit, height: hit }]}
              >
                <View
                  style={[
                    { width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: star.brightness },
                    active && { borderWidth: 2, borderColor: colors.ink, opacity: 1 },
                  ]}
                />
              </Pressable>
            );
          })}
          {map.stars.map((star) => (
            <Text
              key={`label-${star.topic.id}`}
              pointerEvents="none"
              numberOfLines={1}
              style={[
                styles.starLabel,
                { left: star.x * factor - 50, top: star.y * factor + star.r * factor + 2 },
                selected === star.topic.id && styles.starLabelActive,
              ]}
            >
              {star.topic.title}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

/** Mit wem ein Thema einen Tag teilt, etwa „Verbunden mit Spanisch über „Verfassung““. */
function linkLine(topic: Topic, links: readonly Link[], titles: ReadonlyMap<string, string>): string | null {
  const own = links.filter((link) => link.a === topic.id || link.b === topic.id);
  if (own.length === 0) {
    return null;
  }
  const parts = own.map((link) => {
    const other = titles.get(link.a === topic.id ? link.b : link.a) ?? '';
    return `${other} über ${link.tags.map((tag) => `„${tag}“`).join(', ')}`;
  });
  return `Verbunden mit ${parts.join('; ')}.`;
}

/** Was ein Stern beim Antippen zeigt (ADR 0032, Punkt 8). */
export function TopicDetail({
  topic,
  today,
  links,
  titles,
}: {
  topic: Topic;
  today: string;
  links: readonly Link[];
  titles: ReadonlyMap<string, string>;
}) {
  const color = STAT_VIEWS[topic.stat].color;
  const focus = focusLine(topic.focusMinutes);
  const linked = linkLine(topic, links, titles);
  return (
    <View style={[styles.card, styles.padded, styles.detail]} testID="explore-topic" accessibilityLiveRegion="polite">
      <View style={styles.detailHead}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={styles.detailName} testID="explore-topic-name">
          {topic.title}
        </Text>
      </View>
      <Text style={[styles.area, { color }]}>
        {STAT_NAMES[topic.stat]}
        {topic.done ? ' · erledigt' : ''}
      </Text>
      <Text style={styles.line} testID="explore-topic-days">
        {daysLine(topic, today)}
        {focus === null ? '' : ` ${focus}.`}
      </Text>
      {linked !== null && (
        <Text style={styles.line} testID="explore-topic-links">
          {linked}
        </Text>
      )}
      {topic.next !== null && (
        <Text style={styles.line} testID="explore-topic-next">
          Als Nächstes: {topic.next}
        </Text>
      )}
      <Pressable
        role="button"
        testID="explore-topic-open"
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={() => openQuest(topic.id)}
      >
        <Text style={styles.buttonText}>Öffnen</Text>
      </Pressable>
    </View>
  );
}

/** Fortschritt als Segmente; bei mehr als zwölf Schritten als durchgehender Balken. */
function Segments({ done, total, color }: { done: number; total: number; color: string }) {
  if (total > 12) {
    return (
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round((done / total) * 100)}%`, backgroundColor: color }]} />
      </View>
    );
  }
  return (
    <View style={styles.segments}>
      {Array.from({ length: total }, (_, index) => (
        <View key={index} style={[styles.segment, { backgroundColor: index < done ? color : colors.surface2 }]} />
      ))}
    </View>
  );
}

export function PathsCard({ paths }: { paths: readonly PathView[] }) {
  return (
    <Card title="Lernpfade" testID="explore-paths">
      {paths.length === 0 ? (
        <Text style={styles.line} testID="explore-paths-empty">
          Noch keine Lernpfade. Teilfragen in der Wissens-Lens und Schritte in der Dev-Lens werden hier zu Pfaden.
        </Text>
      ) : (
        paths.map((path) => {
          const color = STAT_VIEWS[path.stat].color;
          return (
            <Pressable
              key={path.questId}
              role="button"
              testID={`explore-path-${path.questId}`}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              onPress={() => openQuest(path.questId)}
            >
              <Text style={[styles.area, { color }]}>{STAT_NAMES[path.stat]}</Text>
              <Text style={styles.rowTitle}>{path.title}</Text>
              <Segments done={path.done} total={path.total} color={color} />
              <Text style={styles.line} testID={`explore-path-next-${path.questId}`}>
                {path.done} von {path.total}
                {path.next === null ? '' : ` · Als Nächstes: ${path.next}`}
              </Text>
            </Pressable>
          );
        })
      )}
    </Card>
  );
}

export function ReadingCard({ items }: { items: readonly ReadingItem[] }) {
  return (
    <Card title="Leseliste" testID="explore-reading">
      {items.length === 0 ? (
        <Text style={styles.line} testID="explore-reading-empty">
          Noch keine Quellen. Bücher, Artikel und Videos legst du in der Wissens-Lens an.
        </Text>
      ) : (
        items.map((item) => (
          <Pressable
            key={item.id}
            role="button"
            testID={`explore-reading-${item.id}`}
            style={({ pressed }) => [styles.readingRow, pressed && styles.pressed]}
            onPress={() => openQuest(item.questId)}
          >
            <View style={styles.readingText}>
              <Text style={[styles.rowTitle, item.state === 'finished' && styles.finished]}>{item.title}</Text>
              {item.author !== null && <Text style={styles.line}>{item.author}</Text>}
            </View>
            <Text style={[styles.state, item.state === 'reading' && styles.stateActive]} testID={`explore-reading-state-${item.id}`}>
              {readingLabel(item)}
            </Text>
          </Pressable>
        ))
      )}
    </Card>
  );
}

export function CollectionsCard({ collections }: { collections: readonly Collection[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card title="Sammlungen" testID="explore-collections">
      {collections.length === 0 ? (
        <Text style={styles.line} testID="explore-collections-empty">
          Noch keine Sammlungen. Ein Tag an mindestens zwei Erkenntnissen oder Vokabeln wird hier zur Sammlung.
        </Text>
      ) : (
        collections.map((collection) => {
          const expanded = open === collection.key;
          return (
            <View key={collection.key} style={styles.collection}>
              <Pressable
                role="button"
                aria-expanded={expanded}
                testID={`explore-collection-${collection.key}`}
                style={({ pressed }) => [styles.collectionHead, pressed && styles.pressed]}
                onPress={() => setOpen(expanded ? null : collection.key)}
              >
                <Text style={styles.rowTitle}>{collectionLabel(collection)}</Text>
                <Text style={styles.chevron}>{expanded ? '−' : '+'}</Text>
              </Pressable>
              {expanded &&
                collection.items.map((item) => (
                  <Pressable
                    key={`${item.kind}-${item.id}`}
                    role="button"
                    testID={`explore-collection-item-${item.id}`}
                    style={({ pressed }) => [styles.collectionItem, pressed && styles.pressed]}
                    onPress={() => (item.kind === 'note' ? item.questId !== null && openQuest(item.questId) : item.languageId !== null && openLanguage(item.languageId))}
                  >
                    <Text style={styles.itemText}>{item.text === '' ? '(ohne Text)' : item.text}</Text>
                    <Text style={styles.line}>{item.context}</Text>
                  </Pressable>
                ))}
            </View>
          );
        })
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
  },
  padded: {
    padding: 16,
    gap: 12,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[2],
  },
  mapFrame: {
    width: '100%',
  },
  hit: {
    position: 'absolute',
    width: HIT,
    height: HIT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starLabel: {
    position: 'absolute',
    width: 100,
    textAlign: 'center',
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  starLabelActive: {
    color: colors.ink,
    fontFamily: fonts.heavy,
  },
  detail: {
    gap: 8,
  },
  detailHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  detailName: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[3],
  },
  area: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  line: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 20,
  },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: colors.button,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 4,
  },
  buttonText: {
    color: colors.buttonText,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  pressed: {
    opacity: 0.8,
  },
  row: {
    gap: 6,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  rowTitle: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: scale[2],
  },
  segments: {
    flexDirection: 'row',
    gap: 4,
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
  },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  readingText: {
    flex: 1,
    gap: 2,
  },
  finished: {
    color: colors.muted,
  },
  state: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    textAlign: 'right',
  },
  stateActive: {
    color: colors.system,
  },
  collection: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  collectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    justifyContent: 'space-between',
  },
  chevron: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: scale[3],
  },
  collectionItem: {
    gap: 2,
    paddingVertical: 8,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: tint(colors.system, 0.4),
    marginBottom: 6,
  },
  itemText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: scale[1],
  },
});
