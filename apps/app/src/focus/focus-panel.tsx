import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FOCUS_MINUTES } from '@shinka/lenses';
import type { QuestRow } from '../quests/rows';
import { useToday } from '../quests/today';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { clockOf } from '../ui/clock';
import { useNow } from '../ui/now';
import { colors, fonts, tint } from '../ui/theme';
import { FOCUS_MINUTES_OF_DAY, recordFocus } from './data';
import { focusShare, remainingMs, type FocusSession } from './focus';
import { focusStore, useFocus } from './focus-store';

/** Startet eine Session für eine Quest; `false`, wenn schon eine läuft. Auch für die Taste F. */
export function startFocusFor(client: SyncClient, quest: Pick<QuestRow, 'id' | 'title'>, minutes: number, timeZone: string): boolean {
  return focusStore.start(quest.id, quest.title, minutes, (questId, done, endedAt) => recordFocus(client.writer, questId, done, endedAt, timeZone));
}

/**
 * Fokus-Aktion in den Details jeder Quest (ADR 0023, Punkt 2): 25 oder 50 Minuten, Pause und
 * Beenden. In der Dev-Lens steht sie oben, sonst weiter unten. Läuft die Session einer anderen
 * Quest, sagt der Bereich das, statt eine zweite zu starten.
 */
export function FocusPanel({ client, quest, timeZone, color }: { client: SyncClient; quest: QuestRow; timeZone: string; color: string }) {
  const focus = useFocus();
  const today = useToday(timeZone);
  const [minutesToday] = useRows<{ minutes: number }>(client.database, FOCUS_MINUTES_OF_DAY, [quest.id, today]);
  const mine = focus.session !== null && focus.session.questId === quest.id ? focus.session : null;
  const other = focus.session !== null && focus.session.questId !== quest.id ? focus.session : null;
  const finished = focus.finished !== null && focus.finished.questId === quest.id ? focus.finished : null;
  const total = minutesToday?.minutes ?? 0;

  return (
    <View style={styles.section} testID="focus-panel">
      <Text style={styles.sectionTitle}>Fokus</Text>
      {mine !== null ? (
        <RunningFocus session={mine} color={color} />
      ) : other !== null ? (
        <Text style={styles.muted} testID="focus-busy">
          Fokus läuft gerade bei „{other.title}“.
        </Text>
      ) : (
        <View style={styles.row}>
          {FOCUS_MINUTES.map((minutes) => (
            <Pressable
              key={minutes}
              role="button"
              testID={`focus-start-${minutes}`}
              accessibilityLabel={`Fokus-Session mit ${minutes} Minuten starten`}
              style={[styles.button, styles.start, { borderColor: tint(color, 0.6) }]}
              onPress={() => startFocusFor(client, quest, minutes, timeZone)}
            >
              <Text style={styles.buttonText}>{minutes} Min. Fokus</Text>
            </Pressable>
          ))}
        </View>
      )}
      {finished !== null && (
        <Text style={styles.message} testID="focus-finished" accessibilityRole="alert">
          {finished.minutes < 1
            ? 'Beendet nach weniger als einer Minute; nichts festgehalten.'
            : finished.complete
              ? `Session abgeschlossen: ${finished.minutes} Min. festgehalten.`
              : `Beendet nach ${finished.minutes} Min.; festgehalten.`}
        </Text>
      )}
      {total > 0 && (
        <Text style={styles.muted} testID="focus-today">
          Heute im Fokus: {total} Min.
        </Text>
      )}
    </View>
  );
}

function RunningFocus({ session, color }: { session: FocusSession; color: string }) {
  const now = useNow(session.endsAt !== null ? 250 : null);
  const seconds = Math.ceil(remainingMs(session, now) / 1000);
  return (
    <View style={[styles.card, { borderColor: tint(color, 0.5) }]}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(focusShare(session, now) * 100)}%`, backgroundColor: color }]} />
      </View>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.clock} testID="focus-clock" accessibilityLabel={`Noch ${seconds} Sekunden Fokus`}>
            {clockOf(seconds)}
          </Text>
          <Text style={styles.muted} testID="focus-state">
            {session.endsAt === null ? 'Pausiert' : `${Math.round(session.totalSeconds / 60)} Minuten Fokus`}
          </Text>
        </View>
        <Pressable
          role="button"
          testID="focus-toggle"
          style={styles.button}
          onPress={() => (session.endsAt === null ? focusStore.resume() : focusStore.pause())}
        >
          <Text style={styles.buttonText}>{session.endsAt === null ? 'Weiter' : 'Pause'}</Text>
        </Pressable>
        <Pressable role="button" testID="focus-end" style={styles.button} onPress={() => focusStore.end()}>
          <Text style={styles.buttonText}>Beenden</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  fill: {
    height: 4,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  text: {
    flex: 1,
    minWidth: 120,
  },
  clock: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 32,
    fontVariant: ['tabular-nums'],
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  start: {
    backgroundColor: colors.surface,
  },
  buttonText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surface2,
  },
});
