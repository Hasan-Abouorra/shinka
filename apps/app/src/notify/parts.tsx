import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { lockTimersAvailable } from '../lock/notification';
import { useNow } from '../ui/now';
import { colors, fonts, scale } from '../ui/theme';
import { nextReminder, notificationsAvailable, permission, type Permission } from './notifier';
import { nextReminderLine, type NotifySettings } from './plan';
import { saveNotifySettings, useNotifySettings } from './settings';

function Row({
  label,
  description,
  value,
  disabled = false,
  onChange,
  testID,
}: {
  label: string;
  description: string;
  value: boolean;
  disabled?: boolean;
  onChange?: (value: boolean) => void;
  testID: string;
}) {
  return (
    <View style={[styles.row, disabled && styles.disabled]}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.muted}>{description}</Text>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ false: colors.surface2, true: colors.positive }}
        testID={testID}
      />
    </View>
  );
}

/**
 * „Benachrichtigungen“ im Profil (ADR 0035, Punkt 5): Schalter je Gerät, auf Android auch für den Timer auf dem
 * Sperrbildschirm (Punkt 9), die Ruhezeit, „Warnungen vor Verlust“, die es bewusst nicht gibt, und die nächste
 * Erinnerung, wie das System sie hält. Im Browser nur ein Hinweis.
 */
export function NotificationSection({ timeZone }: { timeZone: string }) {
  const settings = useNotifySettings();
  const focused = useIsFocused();
  const now = useNow(focused && notificationsAvailable ? 5_000 : null);
  const [next, setNext] = useState<{ readonly title: string; readonly at: string } | null>(null);
  const [allowed, setAllowed] = useState<Permission | null>(null);

  useEffect(() => {
    if (!notificationsAvailable || !focused) {
      return undefined;
    }
    let cancelled = false;
    void Promise.all([nextReminder(), permission(false)])
      .then(([scheduled, state]) => {
        if (!cancelled) {
          setNext(scheduled);
          setAllowed(state);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [focused, now, settings]);

  if (!notificationsAvailable) {
    return (
      <Text style={styles.muted} testID="profile-notify-web">
        Benachrichtigungen gibt es in der App für iOS und Android. Im Browser schickt SHINKA keine.
      </Text>
    );
  }
  const change = (patch: Partial<NotifySettings>) => saveNotifySettings({ ...settings, ...patch });
  return (
    <View style={styles.stack}>
      <View style={styles.list}>
        <Row
          label="Erinnerungen an Quests"
          description="Zur Uhrzeit einer Quest, nie in der Ruhezeit von 22 bis 7 Uhr."
          value={settings.reminders}
          onChange={(reminders) => change({ reminders })}
          testID="profile-notify-reminders"
        />
        <Row
          label="Wochenreview am Sonntag"
          description="Eine Nachricht um 18 Uhr."
          value={settings.weekly}
          onChange={(weekly) => change({ weekly })}
          testID="profile-notify-weekly"
        />
        {lockTimersAvailable && (
          <Row
            label="Timer auf dem Sperrbildschirm"
            description="Pause zwischen Sätzen und Fokus-Session mit Restzeit, ohne Titel."
            value={settings.timer}
            onChange={(timer) => change({ timer })}
            testID="profile-notify-timer"
          />
        )}
        <Row label="Warnungen vor Verlust" description="Gibt es in SHINKA bewusst nicht." value={false} disabled testID="profile-notify-loss" />
      </View>
      {allowed === 'denied' ? (
        <Text style={styles.muted} testID="profile-notify-denied">
          Benachrichtigungen sind in den Einstellungen des Geräts für SHINKA aus. Dort lassen sie sich erlauben.
        </Text>
      ) : (
        <Text style={styles.muted} testID="profile-notify-next">
          {nextReminderLine(settings.reminders ? next : null, new Date(now), timeZone)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 10,
  },
  list: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  disabled: {
    opacity: 0.55,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  label: {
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
});
