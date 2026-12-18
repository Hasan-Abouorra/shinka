/**
 * Anmeldung über den Test-Anmeldedienst (infra/test-login). Er stellt Zugangstoken wie ein echter
 * Anbieter aus, für einen frei gewählten Namen. Nur für Entwicklung und automatische Tests; im Betrieb
 * meldet sich die App bei Supabase an (ADR 0002 und 0018).
 */
export async function testLogin(url: string, name: string): Promise<string> {
  const response = await fetch(`${url.replace(/\/+$/, '')}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subject: name }),
  });
  if (!response.ok) {
    throw new Error(`Test-Anmeldung abgelehnt (${response.status})`);
  }
  const body = (await response.json()) as { access_token?: unknown };
  if (typeof body.access_token !== 'string') {
    throw new Error('Test-Anmeldung ohne Zugangstoken');
  }
  return body.access_token;
}
