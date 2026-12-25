import { Column, LinearProgressIndicator, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';
import { SIGNED_OUT_WIDGET, type TodayWidgetProps } from './props';

/**
 * Widget „Heute“ für Android (ADR 0035, Punkt 8). Die Funktion läuft nicht in der App, sondern im Widget: Wegen der
 * Anweisung 'widget' wird sie beim Bauen zu Text. Darum keine Hooks und keine Werte von außerhalb; alles, was sie
 * zeigt, kommt fertig aus `today.ts`. Antippen öffnet die App. Nur Bausteine, die Android-Widgets kennen.
 */
function TodayWidget(props: TodayWidgetProps) {
  'widget';
  return (
    <Column modifiers={[fillMaxSize(), background(props.bg), cornerRadius(20), paddingAll(14), openURL('shinka://')]}>
      <Text color={props.muted} style={{ fontSize: 12 }} maxLines={1}>
        {props.day}
      </Text>
      <Text color={props.ink} style={{ fontSize: 16, fontWeight: 'bold' }} maxLines={1}>
        {props.progress}
      </Text>
      <Spacer modifiers={[height(6)]} />
      <LinearProgressIndicator progress={props.share} color={props.bar} trackColor={props.track} modifiers={[fillMaxWidth(), height(6)]} />
      <Spacer modifiers={[height(10)]} />
      <Text color={props.muted} style={{ fontSize: 12 }} maxLines={1}>
        {props.label}
      </Text>
      <Text color={props.ink} style={{ fontSize: 15, fontWeight: 'bold' }} maxLines={2}>
        {props.main}
      </Text>
    </Column>
  );
}

/** Der Name steht auch in app.json; Android nennt den Empfänger danach `HeuteProvider`. */
export const todayWidget = createWidget<TodayWidgetProps>('Heute', TodayWidget, SIGNED_OUT_WIDGET);
