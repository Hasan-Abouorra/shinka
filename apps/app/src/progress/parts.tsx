import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StatId } from '@shinka/core';
import type { Emblem } from '../campaigns/rewards';
import { STAT_VIEWS } from '../home/widgets';
import { Icon } from '../ui/icons';
import { colors, fonts, scale, sigilFont, tint } from '../ui/theme';
import { STAT_NAMES, STAT_SIGILS, type Achievement, type AchievementId, type ActivityLine, type RadarView, type StatLine, type WeekBar } from './progress';
import { Radar } from './radar';

const de = (value: number) => value.toLocaleString('de-DE');

/**
 * Statusfenster (Prototyp): Name, Klasse und Titel, Gesamtstufe und das Radar mit Legende. Bei der Intensität
 * „Aus“ ohne Gesamtstufe und Radar, denn beide zeigen Stufen (ADR 0030).
 */
export function StatusWindow({ name, identity, overall, radar, showsLevels }: { name: string; identity: string; overall: number; radar: RadarView; showsLevels: boolean }) {
  return (
    <View style={styles.window} role="region" accessibilityLabel="Statusfenster" testID="progress-status">
      <View style={styles.windowHead}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{name.slice(0, 1).toLocaleUpperCase('de-DE')}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1} testID="progress-name">
            {name}
          </Text>
          <Text style={styles.smallMuted} testID="progress-identity">
            {identity}
          </Text>
        </View>
        {showsLevels && (
          <View style={styles.overall}>
            <Text style={styles.smallMuted}>Gesamtstufe</Text>
            <Text style={styles.overallValue} testID="progress-overall">
              {overall}
            </Text>
          </View>
        )}
      </View>
      {showsLevels && <Radar radar={radar} />}
      {showsLevels && (
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { borderTopColor: colors.system, borderTopWidth: 2 }]} />
            <Text style={styles.legendText}>Jetzt</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { borderTopColor: colors.muted, borderTopWidth: 1.5, borderStyle: 'dashed' }]} />
            <Text style={styles.legendText}>Vor vier Wochen</Text>
          </View>
        </View>
      )}
    </View>
  );
}

function daysLabel(days: number): string {
  return days === 1 ? '1 aktiver Tag' : `${days} aktive Tage`;
}

/** Bei der Intensität „Aus“: aktive Tage dieser Woche je Bereich, im Vergleich zum stärksten (Prototyp, ADR 0030). */
export function ActivityList({ lines, selected, onSelect }: { lines: readonly ActivityLine[]; selected: StatId; onSelect: (stat: StatId) => void }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel} role="heading" aria-level={2}>
        Bereiche, zum Vergleichen antippen
      </Text>
      <View style={[styles.card, styles.list]}>
        {lines.map((line, index) => {
          const color = STAT_VIEWS[line.stat].color;
          const chosen = line.stat === selected;
          return (
            <Pressable
              key={line.stat}
              role="button"
              aria-pressed={chosen}
              accessibilityLabel={`${STAT_NAMES[line.stat]}, ${daysLabel(line.days)} diese Woche`}
              onPress={() => onSelect(line.stat)}
              style={({ pressed }) => [styles.statRow, index > 0 && styles.rowBorder, chosen && styles.rowChosen, pressed && styles.pressed]}
              testID={`progress-stat-${line.stat}`}
            >
              <View style={[styles.sigilBox, { backgroundColor: tint(color, 0.18) }]}>
                <Text style={[styles.sigil, { color }]}>{STAT_SIGILS[line.stat]}</Text>
              </View>
              <View style={styles.statText}>
                <View style={styles.statTop}>
                  <Text style={styles.statName}>{STAT_NAMES[line.stat]}</Text>
                  <Text style={styles.smallMuted} testID={`progress-days-${line.stat}`}>
                    {daysLabel(line.days)}
                  </Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(line.share * 100)}%`, backgroundColor: color }]} />
                </View>
                <Text style={styles.tinyMuted}>Diese Woche</Text>
              </View>
              <View style={{ opacity: chosen ? 1 : 0.35 }}>
                <Icon name="chevron" color={colors.muted} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Die fünf Stats; ein Tippen wählt den Bereich für den Verlauf. */
export function StatsList({ lines, selected, onSelect }: { lines: readonly StatLine[]; selected: StatId; onSelect: (stat: StatId) => void }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel} role="heading" aria-level={2}>
        Stats, zum Vergleichen antippen
      </Text>
      <View style={[styles.card, styles.list]}>
        {lines.map((line, index) => {
          const color = STAT_VIEWS[line.stat].color;
          const chosen = line.stat === selected;
          const share = line.xpForNext === 0 ? 0 : line.xpIntoLevel / line.xpForNext;
          return (
            <Pressable
              key={line.stat}
              role="button"
              aria-pressed={chosen}
              accessibilityLabel={`${STAT_NAMES[line.stat]}, Stufe ${line.level}`}
              onPress={() => onSelect(line.stat)}
              style={({ pressed }) => [styles.statRow, index > 0 && styles.rowBorder, chosen && styles.rowChosen, pressed && styles.pressed]}
              testID={`progress-stat-${line.stat}`}
            >
              <View style={[styles.sigilBox, { backgroundColor: tint(color, 0.18) }]}>
                <Text style={[styles.sigil, { color }]}>{STAT_SIGILS[line.stat]}</Text>
              </View>
              <View style={styles.statText}>
                <View style={styles.statTop}>
                  <Text style={styles.statName}>{STAT_NAMES[line.stat]}</Text>
                  <Text style={styles.smallMuted} testID={`progress-level-${line.stat}`}>
                    Stufe {line.level}
                  </Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(share * 100)}%`, backgroundColor: color }]} />
                </View>
                <Text style={styles.tinyMuted} testID={`progress-xp-${line.stat}`}>
                  {de(line.xpIntoLevel)} von {de(line.xpForNext)} XP, +{de(line.week)} diese Woche
                </Text>
              </View>
              <View style={{ opacity: chosen ? 1 : 0.35 }}>
                <Icon name="chevron" color={colors.muted} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const BAR_HEIGHT = 104;

/**
 * XP pro Woche für den gewählten Bereich, diese Woche hervorgehoben (Prototyp: zwölf Säulen); bei der
 * Intensität „Aus“ aktive Tage pro Woche.
 */
export function HistoryCard({ stat, bars, finding, unit }: { stat: StatId; bars: readonly WeekBar[]; finding: string; unit: 'xp' | 'days' }) {
  const measure = unit === 'xp' ? 'XP' : 'aktive Tage';
  const color = STAT_VIEWS[stat].color;
  const max = Math.max(0, ...bars.map((bar) => bar.xp));
  const last = bars.length - 1;
  return (
    <View style={[styles.card, styles.padded]} role="region" accessibilityLabel="Verlauf" testID="progress-history">
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} role="heading" aria-level={2} testID="progress-history-title">
          {STAT_NAMES[stat]}: {measure} pro Woche
        </Text>
        <Text style={styles.smallMuted}>{bars.length} Wochen</Text>
      </View>
      <Text style={styles.smallMuted} testID="progress-history-finding">
        {finding}
      </Text>
      <View
        style={styles.chart}
        role="img"
        accessibilityLabel={`${STAT_NAMES[stat]}, ${measure} pro Woche: ${bars.map((bar) => bar.xp).join(', ')}`}
        testID="progress-history-chart"
      >
        {bars.map((bar, index) => {
          // Eine Woche ohne XP bleibt leer; jede andere ist mindestens 4 Punkte hoch, damit sie zu sehen ist.
          const height = bar.xp === 0 ? 0 : Math.max(4, Math.round((bar.xp / max) * BAR_HEIGHT));
          const labelled = bar.xp > 0 && (index === last || bar.xp === max);
          return (
            <View key={bar.monday} style={styles.barSlot}>
              {labelled && <Text style={styles.barValue}>{de(bar.xp)}</Text>}
              <View style={[styles.bar, { height, backgroundColor: color, opacity: index === last ? 1 : 0.45 }]} />
            </View>
          );
        })}
      </View>
      <View style={styles.axis}>
        <Text style={styles.tinyMuted}>vor {last} Wochen</Text>
        <Text style={styles.tinyMuted}>diese Woche</Text>
      </View>
    </View>
  );
}

/** Erfolge als Rauten; ein Tippen zeigt, wofür es sie gibt, ein zweites blendet das wieder aus. */
export function Achievements({
  achievements,
  selected,
  onSelect,
  columns,
}: {
  achievements: readonly Achievement[];
  selected: AchievementId | null;
  onSelect: (id: AchievementId | null) => void;
  columns: number;
}) {
  const chosen = achievements.find((achievement) => achievement.id === selected) ?? null;
  const got = achievements.filter((achievement) => achievement.got).length;
  return (
    <View style={styles.section} role="region" accessibilityLabel="Erfolge">
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} role="heading" aria-level={2}>
          Erfolge
        </Text>
        <Text style={styles.smallMuted} testID="progress-achievements-count">
          {got} von {achievements.length}
        </Text>
      </View>
      <View style={styles.gems}>
        {achievements.map((achievement) => {
          const color = STAT_VIEWS[achievement.stat].color;
          const active = achievement.id === selected;
          return (
            <Pressable
              key={achievement.id}
              role="button"
              aria-pressed={active}
              accessibilityLabel={`${achievement.name}, ${achievement.got ? 'freigeschaltet' : 'noch offen'}`}
              onPress={() => onSelect(active ? null : achievement.id)}
              style={({ pressed }) => [
                styles.gem,
                { width: `${100 / columns}%` },
                pressed && styles.pressed,
              ]}
              testID={`progress-achievement-${achievement.id}`}
            >
              <View
                style={[
                  styles.gemInner,
                  { borderColor: active ? colors.ink : achievement.got ? tint(color, 0.45) : colors.line, opacity: achievement.got ? 1 : 0.7 },
                ]}
              >
                <View style={[styles.gemShape, { backgroundColor: achievement.got ? color : colors.surface2 }]}>
                  <Text style={[styles.gemSigil, { color: achievement.got ? colors.bg : colors.muted }]}>{achievement.sigil}</Text>
                </View>
                <Text style={styles.gemName}>{achievement.name}</Text>
                <Text style={styles.gemState} testID={`progress-achievement-state-${achievement.id}`}>
                  {achievement.state}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {chosen !== null && (
        <Text style={styles.detail} testID="progress-achievement-detail" accessibilityLiveRegion="polite">
          {chosen.detail}
        </Text>
      )}
    </View>
  );
}

/**
 * Embleme (ADR 0040, Punkt 2): eines je abgeschlossener Kampagne, mit dem Siegel ihres Bereichs; ohne Abschluss sagt
 * der Abschnitt, wie man eines bekommt.
 */
export function Emblems({ emblems }: { emblems: readonly Emblem[] }) {
  return (
    <View style={styles.section} role="region" accessibilityLabel="Embleme" testID="progress-emblems">
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} role="heading" aria-level={2}>
          Embleme
        </Text>
        <Text style={styles.smallMuted} testID="progress-emblems-count">
          {emblems.length}
        </Text>
      </View>
      {emblems.length === 0 ? (
        <Text style={styles.smallMuted} testID="progress-emblems-empty">
          Schließ eine Kampagne ab; ihr Emblem erscheint hier, dazu ein Titel und ein Lichtmotiv im Profil.
        </Text>
      ) : (
        <View style={styles.gems}>
          {emblems.map((emblem) => {
            const color = emblem.stat === null ? colors.ink : STAT_VIEWS[emblem.stat].color;
            return (
              <View key={emblem.campaignId} style={[styles.gem, { width: '33.333%' }]} testID={`progress-emblem-${emblem.campaignId}`}>
                <View style={[styles.gemInner, { borderColor: tint(color, 0.45) }]}>
                  <View style={[styles.gemShape, { backgroundColor: color }]}>
                    <Text style={[styles.gemSigil, { color: colors.bg }]}>{emblem.stat === null ? '◇' : STAT_SIGILS[emblem.stat]}</Text>
                  </View>
                  <Text style={styles.gemName} numberOfLines={2} testID={`progress-emblem-name-${emblem.campaignId}`}>
                    {emblem.title}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function RestNote({ text }: { text: string }) {
  return (
    <Text style={styles.note} testID="progress-rest">
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  window: {
    borderWidth: 1,
    borderColor: tint(colors.system, 0.45),
    borderRadius: 6,
    borderTopLeftRadius: 18,
    borderBottomRightRadius: 18,
    padding: 16,
    paddingTop: 18,
    gap: 10,
    backgroundColor: colors.bg,
  },
  windowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tint(colors.system, 0.3),
  },
  avatarText: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 24,
  },
  who: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 20,
  },
  overall: {
    alignItems: 'flex-end',
  },
  overallValue: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: 44,
    lineHeight: 48,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendLine: {
    width: 16,
    height: 0,
  },
  legendText: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
  },
  list: {
    overflow: 'hidden',
  },
  padded: {
    padding: 16,
    gap: 10,
  },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.heavy,
    fontSize: scale[2],
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 64,
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  rowChosen: {
    backgroundColor: colors.surface2,
  },
  sigilBox: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sigil: {
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 20,
  },
  statText: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  statTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  statName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  track: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    height: BAR_HEIGHT + 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  barSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  bar: {
    alignSelf: 'stretch',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  barValue: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 11,
    marginBottom: 2,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  gem: {
    padding: 4,
  },
  gemInner: {
    minHeight: 104,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
  },
  gemShape: {
    width: 30,
    height: 30,
    marginVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
    borderRadius: 4,
  },
  gemSigil: {
    fontFamily: sigilFont,
    fontWeight: '800',
    fontSize: 16,
    transform: [{ rotate: '-45deg' }],
  },
  gemName: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
  },
  gemState: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    textAlign: 'center',
  },
  detail: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.surface2,
  },
  note: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    padding: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
  },
  smallMuted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  tinyMuted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.8,
  },
});
