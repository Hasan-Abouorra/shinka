import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { SyncConfig } from '../sync/config';
import { requestEmailCode, signInForTest, signInWithEmailCode, type Session } from '../sync/sync-client';
import { colors, formStyles } from './styles';
import { messageOf } from './text';

/**
 * Anmeldung ohne Passwort (E2, E7): mit einem Code per E-Mail über Supabase, in Entwicklung und CI
 * zusätzlich über den Test-Anmeldedienst. Die Anmeldeseite und die Sync-Testansicht zeigen dieselben
 * Formulare.
 */
export function SignInForms({
  config,
  notice,
  onSignedIn,
}: {
  config: SyncConfig;
  notice: string | null;
  onSignedIn: (session: Session) => void;
}) {
  return (
    <>
      {notice !== null && (
        <Text style={formStyles.critical} testID="sign-in-notice">
          {notice}
        </Text>
      )}
      {config.supabase !== null && <EmailSignIn config={config} onSignedIn={onSignedIn} />}
      {config.testLoginUrl !== null && <TestSignIn config={config} onSignedIn={onSignedIn} />}
      {config.supabase === null && config.testLoginUrl === null && (
        <Text style={formStyles.muted}>
          Keine Anmeldung eingerichtet. Es fehlen EXPO_PUBLIC_SUPABASE_URL und EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
        </Text>
      )}
    </>
  );
}

/** Anmeldung ohne Passwort mit einem Code per E-Mail über Supabase (E2, E7, ADR 0019). */
function EmailSignIn({ config, onSignedIn }: { config: SyncConfig; onSignedIn: (session: Session) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (thrown) {
      setError(messageOf(thrown));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      await requestEmailCode(config, email);
      setSentTo(email.trim().toLowerCase());
    });

  const verify = () =>
    run(async () => {
      if (sentTo !== null) {
        onSignedIn(await signInWithEmailCode(config, sentTo, code));
      }
    });

  return (
    <View style={formStyles.list}>
      <Text style={formStyles.sectionTitle}>Mit E-Mail-Code anmelden</Text>
      {sentTo === null ? (
        <View style={formStyles.formRow}>
          <TextInput
            testID="email-input"
            accessibilityLabel="E-Mail-Adresse"
            style={formStyles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="E-Mail-Adresse"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            onSubmitEditing={() => void send()}
          />
          <Pressable role="button" testID="email-send" style={formStyles.button} disabled={busy || email.trim() === ''} onPress={() => void send()}>
            <Text style={formStyles.buttonText}>Code senden</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Text style={formStyles.muted} testID="email-sent">
            Der Code ist an {sentTo} unterwegs.
          </Text>
          <View style={formStyles.formRow}>
            <TextInput
              testID="code-input"
              accessibilityLabel="Code aus der E-Mail"
              style={formStyles.input}
              value={code}
              onChangeText={setCode}
              placeholder="Code aus der E-Mail"
              placeholderTextColor={colors.muted}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              keyboardType="number-pad"
              onSubmitEditing={() => void verify()}
            />
            <Pressable role="button" testID="code-submit" style={formStyles.button} disabled={busy || code.trim() === ''} onPress={() => void verify()}>
              <Text style={formStyles.buttonText}>Anmelden</Text>
            </Pressable>
          </View>
          <Pressable
            role="button"
            testID="email-change"
            style={formStyles.chip}
            disabled={busy}
            onPress={() => {
              setSentTo(null);
              setCode('');
            }}
          >
            <Text style={formStyles.chipText}>Andere Adresse</Text>
          </Pressable>
        </>
      )}
      {error !== null && (
        <Text style={formStyles.critical} testID="email-error">
          {error}
        </Text>
      )}
    </View>
  );
}

/** Nur in Entwicklung und CI: Anmeldung über den Test-Anmeldedienst (ADR 0018). */
function TestSignIn({ config, onSignedIn }: { config: SyncConfig; onSignedIn: (session: Session) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await signInForTest(config, name.trim()));
    } catch (thrown) {
      setError(messageOf(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={formStyles.list}>
      <Text style={formStyles.muted}>Anmeldung über den Test-Anmeldedienst, nur für Entwicklung und Tests.</Text>
      <View style={formStyles.formRow}>
        <TextInput
          testID="login-name"
          accessibilityLabel="Name des Testkontos"
          style={formStyles.input}
          value={name}
          onChangeText={setName}
          placeholder="Name des Testkontos"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          onSubmitEditing={submit}
        />
        <Pressable testID="login-submit" style={formStyles.button} disabled={busy || name.trim() === ''} onPress={submit}>
          <Text style={formStyles.buttonText}>Anmelden</Text>
        </Pressable>
      </View>
      {error !== null && <Text style={formStyles.critical}>{error}</Text>}
    </View>
  );
}
