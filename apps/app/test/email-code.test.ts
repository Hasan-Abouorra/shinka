import { describe, expect, it } from 'vitest';
import { SignInError, codeOf, emailCodeAuth, emailOf, type OtpClient } from '../src/auth/email-code';

function client(overrides: Partial<OtpClient> = {}) {
  const calls: unknown[] = [];
  const otp: OtpClient = {
    signInWithOtp: async (credentials) => {
      calls.push(credentials);
      return { error: null };
    },
    verifyOtp: async (params) => {
      calls.push(params);
      return { data: { session: { access_token: 'zugang' } }, error: null };
    },
    ...overrides,
  };
  return { auth: emailCodeAuth(otp), calls };
}

describe('Anmeldung per E-Mail-Code', () => {
  it('prüft E-Mail-Adresse und Code und vereinheitlicht sie', () => {
    expect(emailOf('  Hasan@Example.org ')).toBe('hasan@example.org');
    expect(emailOf('hasan@example')).toBeNull();
    expect(emailOf('kein text')).toBeNull();
    expect(codeOf(' 123 456 ')).toBe('123456');
    expect(codeOf('12345')).toBeNull();
    expect(codeOf('12a456')).toBeNull();
  });

  it('fordert einen Code an, legt das Konto beim ersten Mal an und liefert nach dem Code das Zugangstoken', async () => {
    const { auth, calls } = client();
    await auth.requestCode('Hasan@Example.org');
    await expect(auth.verifyCode('hasan@example.org', '123 456')).resolves.toBe('zugang');
    expect(calls).toEqual([
      { email: 'hasan@example.org', options: { shouldCreateUser: true } },
      { email: 'hasan@example.org', token: '123456', type: 'email' },
    ]);
  });

  it('meldet Fehler des Anmeldedienstes verständlich und schickt Unsinn gar nicht erst ab', async () => {
    const expired = client({
      verifyOtp: async () => ({ data: { session: null }, error: { code: 'otp_expired', message: 'Token has expired' } }),
    });
    await expect(expired.auth.verifyCode('a@b.de', '123456')).rejects.toThrow('abgelaufen');
    const limited = client({ signInWithOtp: async () => ({ error: { code: 'over_email_send_rate_limit', message: '…' } }) });
    await expect(limited.auth.requestCode('a@b.de')).rejects.toThrow('Zu viele Codes');
    const unknown = client({ signInWithOtp: async () => ({ error: { code: 'unexpected', message: '…' } }) });
    await expect(unknown.auth.requestCode('a@b.de')).rejects.toThrow('(unexpected)');

    const { auth, calls } = client();
    await expect(auth.requestCode('kaputt')).rejects.toBeInstanceOf(SignInError);
    await expect(auth.verifyCode('a@b.de', '12')).rejects.toBeInstanceOf(SignInError);
    expect(calls).toEqual([]);
  });
});
