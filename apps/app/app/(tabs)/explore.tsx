import { useIsFocused } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { useAccount } from '../../src/account/account';
import { useProfile } from '../../src/account/profile';
import { groupAdaptations, isChallengeRule, type AdaptationRow } from '../../src/adapt/adapt';
import { ADAPTATIONS } from '../../src/adapt/store';
import { useWeeklyArc } from '../../src/campaigns/hooks';
import { ArcCard } from '../../src/explore/arc-parts';
import { ChallengesCard } from '../../src/explore/challenge-parts';
import { dailyChallenges } from '../../src/explore/challenges';
import {
  collectionsOf,
  pathsOf,
  readingListOf,
  starMapOf,
  stepsByQuest,
  tagsOf,
  topicsOf,
  type ExploreEntry,
  type ExploreItem,
  type ExploreNote,
  type ExploreQuest,
} from '../../src/explore/explore';
import { CollectionsCard, PathsCard, ReadingCard, StarMapView, TopicDetail } from '../../src/explore/parts';
import { useEvents } from '../../src/home/event-data';
import { useToday } from '../../src/quests/today';
import { useRowsWhile } from '../../src/sync/hooks';
import type { SyncClient } from '../../src/sync/sync-client';
import { colors, fonts, scale, sigilFont } from '../../src/ui/theme';

// Nach ID, also nach Anlegen: So gilt auf jedem Gerät dieselbe erste Schreibweise eines Tags.
const QUESTS = 'SELECT id, title, lens, status, tags FROM quests ORDER BY id';
const ITEMS = "SELECT id, quest_id, kind, position, done, payload, updated_at FROM quest_items WHERE kind IN ('source', 'subquestion', 'step')";
const NOTES = 'SELECT id, quest_id, body, tags FROM notes ORDER BY id';
const ENTRIES = `SELECT e.id, e.language_id, l.name AS language_name, l.daily_quest_id, e.payload, e.tags
FROM vocab_entries e JOIN languages l ON l.id = e.language_id ORDER BY e.id`;
/** Karte → tägliche Quest ihrer Sprache, damit Bewertungen dem Thema der Sprache zufallen (ADR 0032, Punkt 5). */
const CARDS = `SELECT c.id, l.daily_quest_id FROM cards c JOIN vocab_entries e ON e.id = c.entry_id
JOIN languages l ON l.id = e.language_id WHERE l.daily_quest_id IS NOT NULL`;

/** Ab dieser Breite steht die Karte links, Lernpfade, Leseliste und Sammlungen rechts. */
const TWO_COLUMNS_FROM = 880;
const MAX_WIDTH = 1120;
const PADDING = 20;
const GAP = 18;

/**
 * Explore (Roadmap-Schritt 8, Teil 4; ADR 0032): Was will ich als Nächstes lernen? Wissenskarte, Lernpfade,
 * Leseliste und Sammlungen aus vorhandenen Daten; seit Teil 6 (ADR 0034) dazu die Herausforderungen des Tages und seit
 * Schritt 9, Teil 4 (ADR 0039) bei „Voll“ der Arc der Woche.
 * Die Abfragen laufen nur, solange Explore vorn ist.
 */
export default function ExploreScreen() {
  const account = useAccount();
  return <Explore client={account.client!} />;
}

function Explore({ client }: { client: SyncClient }) {
  const focused = useIsFocused();
  const profile = useProfile(client);
  const today = useToday(profile.timeZone);
  const events = useEvents();
  const quests = useRowsWhile<ExploreQuest>(focused, client.database, QUESTS);
  const items = useRowsWhile<ExploreItem>(focused, client.database, ITEMS);
  const notes = useRowsWhile<ExploreNote>(focused, client.database, NOTES);
  const entries = useRowsWhile<ExploreEntry>(focused, client.database, ENTRIES);
  const cards = useRowsWhile<{ id: string; daily_quest_id: string }>(focused, client.database, CARDS);
  const decisionRows = useRowsWhile<AdaptationRow>(focused, client.database, ADAPTATIONS);
  const [chosen, setChosen] = useState<string | null>(null);
  const [width, setWidth] = useState(0);

  const steps = useMemo(() => stepsByQuest(quests, items), [quests, items]);
  const questOfCard = useMemo(() => new Map(cards.map((card) => [card.id, card.daily_quest_id])), [cards]);
  const topics = useMemo(() => {
    const tagsOfQuest = new Map<string, string[]>();
    const add = (questId: string | null, tags: readonly string[]) => {
      if (questId !== null && tags.length > 0) {
        tagsOfQuest.set(questId, [...(tagsOfQuest.get(questId) ?? []), ...tags]);
      }
    };
    for (const note of notes) {
      add(note.quest_id, tagsOf(note.tags));
    }
    for (const entry of entries) {
      add(entry.daily_quest_id, tagsOf(entry.tags));
    }
    return topicsOf({ quests, events, questOfCard, tagsOfQuest, steps });
  }, [quests, notes, entries, questOfCard, events, steps]);
  const map = useMemo(() => starMapOf(topics), [topics]);
  const paths = useMemo(() => pathsOf(quests, steps, topics), [quests, steps, topics]);
  const reading = useMemo(() => readingListOf(items), [items]);
  const titles = useMemo(() => new Map(quests.map((quest) => [quest.id, quest.title])), [quests]);
  const collections = useMemo(() => collectionsOf(notes, entries, titles), [notes, entries, titles]);
  const off = profile.adaptationMode === 'off';
  const challenges = useMemo(
    () =>
      off
        ? []
        : dailyChallenges({
            today,
            timeZone: profile.timeZone,
            topics,
            events,
            questOfCard,
            decisions: groupAdaptations(decisionRows).filter((entry) => isChallengeRule(entry.rule)),
          }),
    [off, today, profile.timeZone, topics, events, questOfCard, decisionRows],
  );
  const questStatus = useMemo(() => new Map(quests.map((quest) => [quest.id, quest.status])), [quests]);
  // Der Arc der Woche steht nur bei „Voll“ über den Herausforderungen (ADR 0039, Punkt 4).
  const arc = useWeeklyArc(client, events, today, focused);

  // Ohne Auswahl ist das aktivste Thema gewählt; verschwindet die Auswahl, gilt wieder das aktivste.
  const selected = map.stars.find((star) => star.topic.id === chosen)?.topic ?? topics[0] ?? null;

  const onLayout = useCallback((event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width), []);
  const two = width >= TWO_COLUMNS_FROM;

  const left = (
    <>
      <View style={styles.mapCard} testID="explore-knowledge-map">
        <Text style={styles.mapTitle} role="heading" aria-level={2}>
          Wissenskarte
        </Text>
        {map.stars.length === 0 ? (
          <Text style={styles.muted} testID="explore-map-empty">
            Noch keine Themen. Lege eine Quest mit Lens an, etwa ein Buch, eine Sprache, ein Projekt oder einen Trainingsplan; dann
            erscheint hier ihr Stern.
          </Text>
        ) : (
          <>
            <Text style={styles.muted}>Je heller ein Stern, desto mehr Tage steckst du hinein.</Text>
            <StarMapView map={map} selected={selected?.id ?? null} onSelect={setChosen} />
            {map.hidden > 0 && (
              <Text style={styles.muted} testID="explore-map-hidden">
                {map.hidden === 1 ? '1 weiteres Thema' : `${map.hidden} weitere Themen`} passen nicht mehr auf die Karte.
              </Text>
            )}
          </>
        )}
      </View>
      {selected !== null && <TopicDetail topic={selected} today={today} links={map.links} titles={titles} />}
    </>
  );
  const right = (
    <>
      <PathsCard paths={paths} />
      <ArcCard result={arc} />
      <ChallengesCard client={client} challenges={challenges} questStatus={questStatus} off={off} today={today} />
      <ReadingCard items={reading} />
      <CollectionsCard collections={collections} />
    </>
  );

  return (
    // Im Browser per Tastatur erreichbar, auch wenn noch nichts darin fokussierbar ist (ADR 0042).
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.page, { maxWidth: MAX_WIDTH }]}
      onLayout={onLayout}
      focusable={Platform.OS === 'web'}
      testID="explore"
    >
      <View style={styles.title}>
        <Text style={styles.heading} role="heading" aria-level={1}>
          Explore
        </Text>
        <Text style={styles.kanji} aria-hidden>
          探索
        </Text>
      </View>
      {two ? (
        <View style={styles.columns}>
          <View style={styles.column}>{left}</View>
          <View style={styles.column}>{right}</View>
        </View>
      ) : (
        <View style={styles.stack}>
          {left}
          {right}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    padding: PADDING,
    paddingTop: 56,
    paddingBottom: 104,
    width: '100%',
    alignSelf: 'center',
    gap: GAP,
  },
  title: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  heading: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 32,
    lineHeight: 36,
  },
  kanji: {
    color: colors.muted,
    fontFamily: sigilFont,
    fontWeight: '600',
    fontSize: scale[2],
  },
  columns: {
    flexDirection: 'row',
    gap: GAP,
    alignItems: 'flex-start',
  },
  column: {
    flex: 1,
    gap: GAP,
  },
  stack: {
    gap: GAP,
  },
  mapCard: {
    gap: 10,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  mapTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[2],
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: scale[1],
    lineHeight: 20,
  },
});
