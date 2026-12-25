import { Column, LinearProgressIndicator, Text } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, height, padding } from '@expo/ui/jetpack-compose/modifiers';
import { createCustomNotification } from 'expo-widgets';

/** Was die Benachrichtigung zeigt; Texte aus `timer.ts`, ohne Titel von Quests. */
export interface LockTimerProps {
  readonly title: string;
  readonly line: string;
  readonly share: number;
}

/**
 * Timer auf dem Sperrbildschirm für Android (ADR 0035, Punkt 9). Wie beim Widget wird die Funktion beim Bauen zu
 * Text und läuft im System: keine Hooks und keine Werte von außerhalb. Die Farben folgen dem hellen oder dunklen
 * Modus des Geräts, weil der Hintergrund der Benachrichtigung vom System kommt.
 */
function LockTimerNotification(props: LockTimerProps, environment: { readonly colorScheme: 'light' | 'dark' }) {
  'widget';
  const dark = environment.colorScheme === 'dark';
  return {
    collapsed: (
      <Column modifiers={[fillMaxWidth(), padding(0, 2, 0, 2)]}>
        <Text color={dark ? '#EEF0F7' : '#0F1B3D'} style={{ fontSize: 14, fontWeight: 'bold' }} maxLines={1}>
          {props.title}
        </Text>
        <Text color={dark ? '#A3ACCD' : '#56607F'} style={{ fontSize: 13 }} maxLines={1}>
          {props.line}
        </Text>
        <LinearProgressIndicator
          progress={props.share}
          color={dark ? '#5CD39A' : '#17803D'}
          trackColor={dark ? '#1C2852' : '#E6EAF4'}
          modifiers={[fillMaxWidth(), height(4)]}
        />
      </Column>
    ),
  };
}

/** Der Name ordnet Benachrichtigungen dieser Art zu, auch nach einem Neustart der App. */
export const lockTimerNotification = createCustomNotification<LockTimerProps>('Timer', LockTimerNotification);
