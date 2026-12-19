import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest } from 'expo/config-plugins';

/**
 * Ergänzt app.json nur für Testbauten: Der Emulator in der CI spricht die Dienste über
 * http://10.0.2.2 an, also ohne TLS. Nur mit SHINKA_TEST_BUILD=1 erlaubt die App unverschlüsselten
 * Verkehr; Bauten für die Stores bekommen das nie (ADR 0019).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig;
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
