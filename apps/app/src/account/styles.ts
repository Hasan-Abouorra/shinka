import { StyleSheet } from 'react-native';
import { TYPOGRAPHY } from '@shinka/ui';
import { colors } from '../ui/theme';

/**
 * Stile der Formulare für Anmeldung, Abmelden und Rettungspaket. Sie stammen aus der
 * Sync-Testansicht; seit Schritt 4 nutzen auch die Anmeldeseite und Home diese Formulare.
 */
/** Farben der Welt dieser Sitzung (ADR 0030). */
export { colors };
const scale = TYPOGRAPHY.scale;

export const formStyles = StyleSheet.create({
  page: {
    padding: 24,
    gap: 16,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    color: colors.ink,
    fontSize: scale[5],
    fontWeight: '700',
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: scale[3],
    fontWeight: '600',
  },
  muted: {
    color: colors.muted,
    fontSize: scale[2],
  },
  critical: {
    color: colors.critical,
    fontSize: scale[2],
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    color: colors.ink,
    fontSize: scale[1],
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  formRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    // Ohne minWidth: 0 schiebt das Feld im Browser den Knopf daneben über den Rand.
    minWidth: 0,
    color: colors.ink,
    backgroundColor: colors.surface2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: scale[2],
  },
  button: {
    backgroundColor: colors.button,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttonText: {
    color: colors.buttonText,
    fontSize: scale[2],
    fontWeight: '600',
  },
  secondaryButton: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },
  secondaryButtonText: {
    color: colors.muted,
    fontSize: scale[1],
  },
  list: {
    gap: 10,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  questTitle: {
    color: colors.ink,
    fontSize: scale[3],
  },
  done: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
});
