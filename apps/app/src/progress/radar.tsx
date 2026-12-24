import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { STATS, type StatId } from '@shinka/core';
import { STAT_VIEWS } from '../home/widgets';
import { colors, fonts } from '../ui/theme';
import { RADAR_GEOMETRY, RADAR_NAMES, radarLabel, radarPoint, radarPolygon, type RadarView } from './progress';

/** Wo die Beschriftung einer Achse steht, wie im Prototyp. */
const LABELS: readonly { readonly x: number; readonly y: number; readonly anchor: 'middle' | 'start' | 'end' }[] = [
  { x: 160, y: 30, anchor: 'middle' },
  { x: 272, y: 106, anchor: 'start' },
  { x: 228, y: 262, anchor: 'start' },
  { x: 92, y: 262, anchor: 'end' },
  { x: 48, y: 106, anchor: 'end' },
];

function uniform(value: number): Record<StatId, number> {
  return { DEV: value, FIT: value, LNG: value, KNW: value, GRW: value };
}

/** Der Prototyp lässt die Beschriftungen über das Netz hinausragen; hier bekommt das Bild links und rechts Platz. */
const VIEW_BOX = '-30 0 380 300';

/**
 * Stufen der fünf Stats als Netz (Prototyp „Progress“): durchgezogen jetzt, gestrichelt vor vier Wochen.
 * Für Screenreader steht beides als Text im Label; das Bild selbst ist ausgeblendet.
 */
export function Radar({ radar }: { radar: RadarView }) {
  const rings = [0.25, 0.5, 0.75, 1].map((share) => radarPolygon(uniform(share * radar.max), radar.max));
  const axes = STATS.map((_, index) => {
    const [x, y] = radarPoint(index, 1);
    return `M${RADAR_GEOMETRY.cx} ${RADAR_GEOMETRY.cy}L${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join('');
  return (
    <View role="img" accessibilityLabel={radarLabel(radar)} testID="progress-radar" style={styles.frame}>
      <Svg viewBox={VIEW_BOX} width="100%" height="100%" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {rings.map((points) => (
          <Polygon key={points} points={points} fill="none" stroke={colors.line} strokeWidth={1} />
        ))}
        <Path d={axes} fill="none" stroke={colors.line} strokeWidth={1} />
        <Polygon points={radarPolygon(radar.before, radar.max)} fill="none" stroke={colors.muted} strokeWidth={1.5} strokeDasharray="4 4" />
        <Polygon
          points={radarPolygon(radar.now, radar.max)}
          fill={colors.system}
          fillOpacity={0.16}
          stroke={colors.system}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {STATS.map((stat, index) => {
          const [x, y] = radarPoint(index, radar.now[stat] / radar.max);
          return <Circle key={stat} cx={x} cy={y} r={5} fill={STAT_VIEWS[stat].color} stroke={colors.bg} strokeWidth={2} />;
        })}
        {STATS.map((stat, index) => {
          const label = LABELS[index]!;
          return (
            <SvgText key={stat} x={label.x} y={label.y} fill={colors.ink} fontSize={13} fontFamily={fonts.bold} fontWeight="700" textAnchor={label.anchor}>
              {`${RADAR_NAMES[stat]} ${Math.floor(radar.now[stat])}`}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    maxWidth: 380,
    aspectRatio: 380 / 300,
    alignSelf: 'center',
  },
});
