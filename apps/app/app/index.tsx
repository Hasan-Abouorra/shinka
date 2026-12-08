import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { STATS, emptyStatTotals, levelFromXp, overallLevel } from '@shinka/core';
import { LENSES } from '@shinka/lenses';
import { COLORS, TYPOGRAPHY } from '@shinka/ui';
import { LENS_VIEWS } from '../src/lens-views';

const colors = COLORS.yoru;
const scale = TYPOGRAPHY.scale;

/**
 * Platzhalter für den Heute-Screen. Er zeigt nur, dass Kern, Lenses und Designsystem
 * in der App zusammenlaufen; die Screens aus dem Prototyp folgen im MVP-Schritt UI.
 */
export default function TodayScreen() {
  const totals = emptyStatTotals();

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>SHINKA</Text>
      <Text style={styles.muted}>Gesamtstufe {overallLevel(totals)}</Text>

      <View style={styles.section}>
        {STATS.map((stat) => (
          <View key={stat} style={styles.row}>
            <Text style={styles.body}>{stat}</Text>
            <Text style={styles.muted}>Stufe {levelFromXp(totals[stat]).level}</Text>
          </View>
        ))}
      </View>

      <View style={styles.section}>
        {Object.values(LENSES).map((lens) => {
          const view = LENS_VIEWS[lens.id];
          return (
            <View key={lens.id} style={styles.row}>
              <View style={[styles.marker, { backgroundColor: colors[view.color] }]} />
              <Text style={styles.body}>{view.label}</Text>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    padding: 24,
    gap: 24,
  },
  title: {
    color: colors.ink,
    fontSize: scale[6],
    fontWeight: '700',
  },
  section: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  marker: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  body: {
    color: colors.ink,
    fontSize: scale[2],
    flexGrow: 1,
  },
  muted: {
    color: colors.muted,
    fontSize: scale[1],
  },
});
