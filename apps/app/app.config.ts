import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest } from 'expo/config-plugins';
import withAndroidWidgets from 'expo-widgets/plugin/build/android/withAndroidWidgets';

/**
 * Widget „Heute“ für Android (ADR 0035, Punkt 8). Nur der Android-Teil des Plugins von expo-widgets: Das ganze Plugin
 * legte auch für iOS ein Widget-Ziel samt App Group an, und iOS-Widgets warten auf ein Konto bei Apple. Der Name
 * muss zu `createWidget` in `src/widget/today-widget.tsx` passen; `initialLayout` zeigt das Widget schon vor dem
 * ersten Start der App.
 */
const TODAY_WIDGET = {
  name: 'Heute',
  displayName: 'Heute',
  description: 'Fortschritt des Tages und die Hauptquest',
  ios: null,
  android: { minWidth: 180, minHeight: 110, targetCellWidth: 3, targetCellHeight: 2, initialLayout: 'src/widget/today-widget.tsx' },
};

/**
 * Ergänzt app.json: das Widget für Android und nur für Testbauten unverschlüsselten Verkehr. Der Emulator in der CI
 * spricht die Dienste über http://10.0.2.2 an, also ohne TLS. Nur mit SHINKA_TEST_BUILD=1 erlaubt die App das;
 * Bauten für die Stores bekommen es nie (ADR 0019).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const base = withAndroidWidgets(config as ExpoConfig, { widgets: [TODAY_WIDGET] });
  if (process.env.SHINKA_TEST_BUILD !== '1') {
    return base;
  }
  return withAndroidManifest(base, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application !== undefined) {
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return mod;
  });
};
