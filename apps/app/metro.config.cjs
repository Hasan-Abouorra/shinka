// Metro für Expo. Im Web braucht das Web-SDK von PowerSync die Bedingung `react-native-web`, weil Expo
// dort die Bedingung `react-native` entfernt; dann lädt Metro dessen Bündel ohne `import.meta` (ADR 0018).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const conditions = config.resolver.unstable_conditionsByPlatform ?? {};
config.resolver.unstable_conditionsByPlatform = {
  ...conditions,
  web: [...(conditions.web ?? ['browser']), 'react-native-web'],
};

module.exports = config;
