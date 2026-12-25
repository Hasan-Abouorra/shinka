import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { messageOf } from '../account/text';
import { useToday } from '../quests/today';
import { useRows } from '../sync/hooks';
import type { SyncClient } from '../sync/sync-client';
import { colors, fonts, scale } from '../ui/theme';
import {
  basisLabel,
  groupAdaptations,
  isChallengeRule,
  statusLabel,
  whenLabel,
  type Adaptation,
  type AdaptationMode,
  type AdaptationRow,
} from './adapt';
import {
  ADAPTATIONS,
  ADAPTATIONS_OF_TARGET,
  applyAdaptation,
  declineAdaptation,
  pinAdaptation,
  resetAdaptations,
  undoAdaptation,
} from './store';

/** Stufen wie im Prototyp (ADR 0033, Punkt 2). */
export const ADAPTATION_MODE_VIEWS: Readonly<Record<AdaptationMode, { readonly label: string; readonly description: string }>> = {
  suggest: { label: 'Nur vorschlagen', description: 'Die App fragt vor jeder Änderung. Nichts passiert ohne dein Okay.' },
  hint: { label: 'Automatisch mit Hinweis', description: 'Änderungen greifen sofort, mit Markierung und Rückgängig.' },
  off: { label: 'Aus', description: 'Die App wertet nichts aus und schlägt nichts vor. Aktive Anpassungen bleiben, bis du sie zurücknimmst.' },
};

export function AdaptationModePicker({ chosen, busy, onPick }: { chosen: AdaptationMode; busy: boolean; onPick: (mode: AdaptationMode) => void }) {
  return (
    <View style={styles.modes} role="radiogroup" accessibilityLabel="Wie Anpassungen greifen">
      {(['suggest', 'hint', 'off'] as const).map((mode, index) => {
        const active = mode === chosen;
        return (
          <Pressable
            key={mode}
            role="radio"
            aria-checked={active}
            disabled={busy}
            onPress={() => onPick(mode)}
            style={({ pressed }) => [styles.mode, index > 0 && styles.modeDivider, pressed && styles.pressed]}
            testID={`profile-adapt-mode-${mode}`}
          >
            <View style={[styles.ring, active && styles.ringActive]}>{active && <View style={styles.ringDot} />}</View>
            <View style={styles.modeText}>
              <Text style={styles.modeLabel}>{ADAPTATION_MODE_VIEWS[mode].label}</Text>
              <Text style={styles.muted}>{ADAPTATION_MODE_VIEWS[mode].description}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

type Action = 'apply' | 'decline' | 'undo' | 'pin' | 'unpin' | 'reactivate';

/** Entscheidungen mit Rückmeldung; jede gilt für alle Einträge der Gruppe (ADR 0033, Punkt 5). */
function useDecide(client: SyncClient, onMessage: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  const decide = useCallback(
    async (action: Action, entry: Adaptation) => {
      setBusy(true);
      const now = new Date().toISOString();
      try {
        switch (action) {
          case 'apply':
          case 'reactivate': {
            const outcome = await applyAdaptation(client, entry, now);
            onMessage(outcome === 'missing' ? 'Das gibt es nicht mehr; nichts geändert.' : action === 'apply' ? 'Übernommen.' : 'Wieder aktiv.');
            break;
          }
          case 'decline':
            await declineAdaptation(client, entry, now);
            onMessage('Abgelehnt. Die App schlägt das 30 Tage nicht mehr vor.');
            break;
          case 'undo': {
            const outcome = await undoAdaptation(client, entry, now);
            onMessage(outcome === 'kept' ? 'Zurückgenommen. Was du selbst geändert hattest, bleibt.' : 'Zurückgenommen.');
            break;
          }
          case 'pin':
          case 'unpin':
            await pinAdaptation(client, entry, action === 'pin');
            onMessage(action === 'pin' ? 'Angeheftet. Keine Regel ändert das mehr.' : 'Nicht mehr angeheftet.');
            break;
        }
      } catch (thrown) {
        onMessage(`Das ging nicht: ${messageOf(thrown)}`);
      } finally {
        setBusy(false);
      }
    },
    [client, onMessage],
  );
  return { busy, decide };
}

/** Ein Eintrag mit Zeitpunkt, Status, Änderung, Grund, Datenbasis und den Knöpfen seines Status (Punkt 3). */
function AdaptationCard({
  entry,
  today,
  timeZone,
  busy,
  prefix,
  onDecide,
}: {
  entry: Adaptation;
  today: string;
  timeZone: string;
  busy: boolean;
  prefix: string;
  onDecide: (action: Action, entry: Adaptation) => void;
}) {
  const key = `${entry.rule}-${entry.target}`;
  const inactive = entry.status === 'declined' || entry.status === 'undone';
  const basis = basisLabel(entry);
  const when = whenLabel(entry.createdAt, today, timeZone);
  const buttons: { action: Action; label: string; primary?: boolean }[] =
    entry.status === 'suggested'
      ? [
          { action: 'apply', label: 'Übernehmen', primary: true },
          { action: 'decline', label: 'Ablehnen' },
        ]
      : entry.status === 'active'
        ? [
            { action: 'undo', label: 'Rückgängig' },
            entry.pinned ? { action: 'unpin', label: 'Angeheftet' } : { action: 'pin', label: 'Anheften' },
          ]
        : entry.status === 'undone'
          ? [{ action: 'reactivate', label: 'Wieder aktivieren' }]
          : [];
  return (
    <View style={[styles.card, inactive && styles.cardInactive]} testID={`${prefix}-entry-${key}`}>
      <View style={styles.cardHead}>
        <View style={styles.when}>
          <View style={styles.diamond} />
          <Text style={styles.small}>{when === '' ? 'Anpassung' : when}</Text>
        </View>
        <Text style={styles.small} testID={`${prefix}-status-${key}`}>
          {statusLabel(entry)}
        </Text>
      </View>
      <Text style={[styles.title, inactive && styles.struck]} testID={`${prefix}-title-${key}`}>
        {entry.title}
      </Text>
      <Text style={styles.muted} testID={`${prefix}-reason-${key}`}>
        Grund: {entry.reason}
      </Text>
      {basis !== null && (
        <Text style={styles.small} testID={`${prefix}-basis-${key}`}>
          {basis}
        </Text>
      )}
      {entry.status === 'undone' && entry.change?.kept === true && (
        <Text style={styles.small} testID={`${prefix}-kept-${key}`}>
          Was du selbst geändert hattest, ist geblieben.
        </Text>
      )}
      {entry.status === 'declined' && <Text style={styles.small}>Die App schlägt das frühestens 30 Tage nach dem Ablehnen wieder vor.</Text>}
      {buttons.length > 0 && (
        <View style={styles.buttons}>
          {buttons.map((button) => (
            <Pressable
              key={button.action}
              role="button"
              aria-pressed={button.action === 'pin' || button.action === 'unpin' ? entry.pinned : undefined}
              disabled={busy}
              onPress={() => onDecide(button.action, entry)}
              style={({ pressed }) => [
                styles.button,
                button.primary === true && styles.buttonPrimary,
                button.action === 'unpin' && styles.buttonPinned,
                busy && styles.disabled,
                pressed && styles.pressed,
              ]}
              testID={`${prefix}-${button.action === 'unpin' ? 'pin' : button.action}-${key}`}
            >
              <Text style={[styles.buttonText, button.primary === true && styles.buttonPrimaryText, button.action === 'unpin' && styles.buttonPinnedText]}>
                {button.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * Anpassungs-Log im Profil (ADR 0033, Punkt 3): die neuesten zuerst, mit Zahl der aktiven und „Alle
 * Anpassungen zurücksetzen“ samt Rückfrage.
 */
export function AdaptationLog({ client, today, timeZone, onMessage }: { client: SyncClient; today: string; timeZone: string; onMessage: (message: string) => void }) {
  const rows = useRows<AdaptationRow>(client.database, ADAPTATIONS);
  // Herausforderungen stehen in derselben Tabelle; sie gehören nach Explore, nicht ins Log (ADR 0034, Punkt 4).
  const entries = useMemo(() => groupAdaptations(rows).filter((entry) => !isChallengeRule(entry.rule)), [rows]);
  const { busy, decide } = useDecide(client, onMessage);
  const [confirm, setConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const active = entries.filter((entry) => entry.status === 'active').length;

  const reset = async () => {
    setResetting(true);
    try {
      const count = await resetAdaptations(client, entries, new Date().toISOString());
      onMessage(count === 1 ? 'Eine Anpassung zurückgenommen.' : `${count} Anpassungen zurückgenommen.`);
      setConfirm(false);
    } catch (thrown) {
      onMessage(`Das ging nicht: ${messageOf(thrown)}`);
    } finally {
      setResetting(false);
    }
  };

  return (
    <View style={styles.log} testID="profile-adapt-log">
      <Text style={styles.small} testID="profile-adapt-active">
        {active === 1 ? '1 aktiv' : `${active} aktiv`}
      </Text>
      {entries.length === 0 ? (
        <Text style={styles.muted} testID="profile-adapt-empty">
          Noch keine Anpassungen. Die App schlägt frühestens nach 14 Tagen mit Daten etwas vor, etwa eine Quest, die du jede Woche neu anlegst.
        </Text>
      ) : (
        entries.map((entry) => (
          <AdaptationCard
            key={entry.id}
            entry={entry}
            today={today}
            timeZone={timeZone}
            busy={busy || resetting}
            prefix="adapt"
            onDecide={(action, chosen) => void decide(action, chosen)}
          />
        ))
      )}
      {confirm ? (
        <View style={styles.confirm} role="alertdialog" accessibilityLabel="Zurücksetzen bestätigen" testID="profile-adapt-reset-panel">
          <Text style={styles.title}>Alle Anpassungen zurücksetzen?</Text>
          <Text style={styles.muted}>Jede aktive Anpassung wird zurückgenommen, auch angeheftete. Deine Quests und Notizen bleiben erhalten.</Text>
          <View style={styles.buttons}>
            <Pressable
              role="button"
              disabled={resetting}
              onPress={() => void reset()}
              style={({ pressed }) => [styles.danger, resetting && styles.disabled, pressed && styles.pressed]}
              testID="profile-adapt-reset-confirm"
            >
              <Text style={styles.dangerText}>Zurücksetzen</Text>
            </Pressable>
            <Pressable role="button" disabled={resetting} onPress={() => setConfirm(false)} style={styles.button} testID="profile-adapt-reset-cancel">
              <Text style={styles.buttonText}>Abbrechen</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        active > 0 && (
          <Pressable role="button" onPress={() => setConfirm(true)} style={({ pressed }) => [styles.reset, pressed && styles.pressed]} testID="profile-adapt-reset">
            <Text style={styles.resetText}>Alle Anpassungen zurücksetzen</Text>
          </Pressable>
        )
      )}
    </View>
  );
}

/**
 * „Warum sehe ich das?“ (ADR 0033, Punkt 11): am angepassten Element, für Vorschläge und aktive Anpassungen,
 * mit Grund, Datenbasis und den Knöpfen des Eintrags.
 */
export function AdaptationMarker({ client, target, timeZone }: { client: SyncClient; target: string; timeZone: string }) {
  const today = useToday(timeZone);
  const rows = useRows<AdaptationRow>(client.database, ADAPTATIONS_OF_TARGET, [target]);
  const entries = useMemo(
    () => groupAdaptations(rows).filter((entry) => !isChallengeRule(entry.rule) && (entry.status === 'suggested' || entry.status === 'active')),
    [rows],
  );
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { busy, decide } = useDecide(client, setMessage);
  if (entries.length === 0) {
    return message === null ? null : (
      <Text style={styles.small} role="status" testID={`why-message-${target}`}>
        {message}
      </Text>
    );
  }
  const suggested = entries.some((entry) => entry.status === 'suggested');
  return (
    <View style={styles.marker} testID={`why-${target}`}>
      <Pressable
        role="button"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.markerHead, pressed && styles.pressed]}
        testID={`why-toggle-${target}`}
      >
        <View style={styles.diamond} />
        <Text style={styles.markerLabel}>{suggested ? 'Vorschlag der App' : 'Von der App angepasst'}</Text>
        <Text style={styles.markerLink}>{open ? 'Schließen' : 'Warum sehe ich das?'}</Text>
      </Pressable>
      {open &&
        entries.map((entry) => (
          <AdaptationCard
            key={entry.id}
            entry={entry}
            today={today}
            timeZone={timeZone}
            busy={busy}
            prefix="why"
            onDecide={(action, chosen) => void decide(action, chosen)}
          />
        ))}
      {message !== null && (
        <Text style={styles.small} role="status" testID={`why-message-${target}`}>
          {message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  modes: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  mode: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  modeDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  ring: {
    marginTop: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringActive: {
    borderColor: colors.system,
  },
  ringDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.system,
  },
  modeText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modeLabel: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  small: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  log: {
    gap: 10,
  },
  card: {
    gap: 8,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  cardInactive: {
    opacity: 0.6,
  },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  when: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  diamond: {
    width: 7,
    height: 7,
    borderWidth: 1.5,
    borderColor: colors.system,
    transform: [{ rotate: '45deg' }],
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: scale[1],
    lineHeight: 20,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  button: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  buttonText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  buttonPrimary: {
    backgroundColor: colors.button,
    borderColor: colors.button,
  },
  buttonPrimaryText: {
    color: colors.buttonText,
  },
  buttonPinned: {
    borderColor: colors.system,
  },
  buttonPinnedText: {
    color: colors.system,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  confirm: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.critical,
  },
  danger: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    justifyContent: 'center',
    backgroundColor: colors.critical,
  },
  dangerText: {
    color: colors.bg,
    fontFamily: fonts.bold,
    fontSize: scale[1],
  },
  reset: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: scale[1],
  },
  marker: {
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface2,
  },
  markerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    minHeight: 32,
  },
  markerLabel: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  markerLink: {
    color: colors.system,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
});
