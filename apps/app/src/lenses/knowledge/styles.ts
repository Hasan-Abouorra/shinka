import { Platform, StyleSheet } from 'react-native';
import { colors, fonts, tint } from '../../ui/theme';

/**
 * Forschungsfrage und Erkenntnisse stehen in einer Serifenschrift, wie im Prototyp. Statt Shippori Mincho
 * nimmt die App eine Serifenschrift des Systems (ADR 0025).
 */
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });

export const styles = StyleSheet.create({
  lens: {
    gap: 16,
  },
  card: {
    gap: 8,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  box: {
    gap: 10,
  },
  columns: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  column: {
    flex: 1,
    minWidth: 0,
    gap: 16,
  },
  label: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  question: {
    color: colors.ink,
    fontFamily: serif,
    fontSize: 20,
    lineHeight: 28,
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  body: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
  },
  insight: {
    color: colors.ink,
    fontFamily: serif,
    fontSize: 16,
    lineHeight: 24,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
  },
  message: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tint(colors.knw, 0.16),
  },
  error: {
    color: colors.critical,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  segments: {
    flexDirection: 'row',
    gap: 3,
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surface2,
  },
  segmentDone: {
    backgroundColor: colors.knw,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.knw,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  itemMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  itemTexts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  box18: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box18Done: {
    borderColor: colors.knw,
    backgroundColor: colors.knw,
  },
  check: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  itemText: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  itemDone: {
    color: colors.muted,
  },
  icon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    color: colors.muted,
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  multiline: {
    minHeight: 88,
    paddingVertical: 10,
    textAlignVertical: 'top',
  },
  field: {
    gap: 4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: tint(colors.knw, 0.2),
    // Tinte auf der getönten Fläche: die Bereichsfarbe erreicht dort keine 4,5:1 (ADR 0042).
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  chipButton: {
    minHeight: 40,
    maxWidth: '100%',
    flexShrink: 1,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  chipSelected: {
    borderColor: colors.knw,
    backgroundColor: tint(colors.knw, 0.16),
  },
  chipText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.knw,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: colors.buttonText,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  danger: {
    borderColor: colors.critical,
  },
  dangerText: {
    color: colors.critical,
  },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabSelected: {
    borderBottomColor: colors.knw,
  },
  tabText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  tabTextSelected: {
    color: colors.ink,
    fontFamily: fonts.bold,
  },
  timelineRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  year: {
    width: 92,
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  dot: {
    width: 10,
    height: 10,
    marginTop: 5,
    borderRadius: 5,
    backgroundColor: colors.muted,
  },
  dotLinked: {
    backgroundColor: colors.knw,
  },
});
