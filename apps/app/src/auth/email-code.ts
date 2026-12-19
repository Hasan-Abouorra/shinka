/**
 * Anmeldung per E-Mail-Code über Supabase (E2, E7, ADR 0019): Die App fordert einen Code an, die
 * Person tippt ihn ein, und die App bekommt ein Zugangstoken. Ohne Passwort.
 */

/** Was die App vom Anmeldedienst braucht; `@supabase/auth-js` liefert genau das. */
export interface OtpClient {
  signInWithOtp(credentials: {
    email: string;
    options?: { shouldCreateUser?: boolean };
  }): Promise<{ error: { code?: string; message: string } | null }>;
  verifyOtp(params: {
    email: string;
    token: string;
    type: 'email';
  }): Promise<{
    data: { session: { access_token: string } | null };
    error: { code?: string; message: string } | null;
  }>;
}

export class SignInError extends Error {
  override readonly name = 'SignInError';
}

/** Kleinbuchstaben, ohne Leerraum; `null`, wenn es keine E-Mail-Adresse sein kann. */
export function emailOf(text: string): string | null {
  const email = text.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

/** Nur Ziffern; Supabase verschickt 6 bis 10 Stellen, je nach Einstellung des Projekts. */
export function codeOf(text: string): string | null {
  const code = text.replace(/\s/g, '');
  return /^\d{6,10}$/.test(code) ? code : null;
}

const MESSAGES: Readonly<Record<string, string>> = {
  otp_expired: 'Der Code ist abgelaufen oder stimmt nicht. Fordere einen neuen an.',
  over_email_send_rate_limit: 'Zu viele Codes in kurzer Zeit. Warte einen Moment und versuche es dann erneut.',
  over_request_rate_limit: 'Zu viele Versuche in kurzer Zeit. Warte einen Moment und versuche es dann erneut.',
  email_address_invalid: 'Diese E-Mail-Adresse nimmt der Anmeldedienst nicht an.',
  signup_disabled: 'Neue Konten sind gerade nicht möglich.',
};

function failure(error: { code?: string; message: string }): SignInError {
  return new SignInError(MESSAGES[error.code ?? ''] ?? `Anmeldung fehlgeschlagen (${error.code ?? error.message}).`);
}

export interface EmailCodeAuth {
  requestCode(email: string): Promise<void>;
  /** Liefert das Zugangstoken des Anmeldedienstes; die Sitzung speichert der Client selbst. */
  verifyCode(email: string, code: string): Promise<string>;
}

export function emailCodeAuth(client: OtpClient): EmailCodeAuth {
  return {
    async requestCode(text) {
      const email = emailOf(text);
      if (email === null) {
        throw new SignInError('Das ist keine gültige E-Mail-Adresse.');
      }
      const { error } = await client.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error !== null) {
        throw failure(error);
      }
    },
    async verifyCode(text, codeText) {
      const email = emailOf(text);
      const code = codeOf(codeText);
      if (email === null || code === null) {
        throw new SignInError('Gib die E-Mail-Adresse und den Code aus der E-Mail ein.');
      }
      const { data, error } = await client.verifyOtp({ email, token: code, type: 'email' });
      if (error !== null) {
        throw failure(error);
      }
      if (data.session === null) {
        throw new SignInError('Der Anmeldedienst hat keine Sitzung geliefert.');
      }
      return data.session.access_token;
    },
  };
}
