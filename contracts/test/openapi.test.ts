import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { UPLOAD_OPERATIONS, UPLOAD_STATUSES } from '@shinka/core';
import { CONTRACTS_DIR } from '../src/paths';

type Json = Record<string, unknown>;

const spec = parse(readFileSync(join(CONTRACTS_DIR, 'openapi', 'shinka-api.yaml'), 'utf8')) as Json;
const schemas = (spec.components as Json).schemas as Record<string, Json>;

function property(schema: string, name: string): Json {
  return (schemas[schema]?.properties as Record<string, Json>)[name] as Json;
}

function collectRefs(node: unknown): string[] {
  if (Array.isArray(node)) {
    return node.flatMap(collectRefs);
  }
  if (typeof node !== 'object' || node === null) {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) =>
    key === '$ref' && typeof value === 'string' ? [value] : collectRefs(value),
  );
}

describe('OpenAPI-Vertrag', () => {
  it('ist OpenAPI 3.1', () => {
    expect(spec.openapi).toMatch(/^3\.1\.\d+$/);
  });

  it('nennt für jede Operation eine ID und Antworten', () => {
    for (const methods of Object.values(spec.paths as Record<string, Json>)) {
      for (const operation of Object.values(methods) as Json[]) {
        expect(operation.operationId).toEqual(expect.any(String));
        expect(Object.keys(operation.responses as Json).length).toBeGreaterThan(0);
      }
    }
  });

  it('verweist nur auf vorhandene Komponenten', () => {
    for (const ref of collectRefs(spec)) {
      const [, section, name] = /^#\/components\/(\w+)\/(\w+)$/.exec(ref) ?? [];
      expect((spec.components as Record<string, Json>)[section ?? '']?.[name ?? ''], ref).toBeDefined();
    }
  });

  it('nutzt dieselben Operationen und Ergebnisse wie der Domänenkern', () => {
    expect(property('UploadOperation', 'op').enum).toEqual([...UPLOAD_OPERATIONS]);
    expect(property('UploadResult', 'status').enum).toEqual([...UPLOAD_STATUSES]);
  });

  it('verlangt die Geräte-ID beim Upload, beim Wiederherstellen und beim Token', () => {
    expect(schemas.UploadRequest?.required).toContain('deviceId');
    expect(schemas.SyncTokenRequest?.required).toEqual(['deviceId', 'pendingUploads']);
    const paths = spec.paths as Record<string, Record<string, Json>>;
    for (const path of ['/v1/sync/upload', '/v1/sync/restore', '/v1/sync/token']) {
      expect(Object.keys(paths[path]?.post?.responses as Json), path).toContain('409');
    }
  });

  it('liefert die Serverzeit für die Uhrkorrektur der App', () => {
    expect(schemas.SyncToken?.required).toContain('serverTime');
  });

  it('verlangt außer für die öffentlichen Schlüssel überall eine Anmeldung', () => {
    const paths = spec.paths as Record<string, Record<string, Json>>;
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        const responses = Object.keys(operation.responses as Json);
        if (path === '/.well-known/jwks.json') {
          expect(operation.security, `${method} ${path}`).toEqual([]);
        } else {
          expect(operation.security, `${method} ${path}`).toBeUndefined();
          expect(responses, `${method} ${path}`).toContain('401');
        }
      }
    }
  });

  it('meldet gesperrte Konten überall dort, wo synchronisiert, exportiert oder verwaltet wird', () => {
    const paths = spec.paths as Record<string, Record<string, Json>>;
    const guarded = Object.entries(paths).flatMap(([path, methods]) =>
      Object.entries(methods)
        .filter(() => path.startsWith('/v1/sync/') || path.startsWith('/v1/devices') || path === '/v1/account/export')
        .map(([method, operation]) => [`${method} ${path}`, Object.keys(operation.responses as Json)] as const),
    );
    expect(guarded.length).toBeGreaterThan(0);
    for (const [name, responses] of guarded) {
      expect(responses, name).toContain('403');
      expect(responses, name).toContain('503');
    }
  });

  it('sagt bei 503 überall, wann die App es erneut versuchen kann', () => {
    const paths = spec.paths as Record<string, Record<string, Json>>;
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        const unavailable = (operation.responses as Record<string, Json>)['503'];
        if (unavailable) {
          expect(unavailable.$ref, `${method} ${path}`).toBe('#/components/responses/ServiceUnavailable');
        }
      }
    }
    const response = (spec.components as Record<string, Record<string, Json>>).responses?.ServiceUnavailable;
    expect(Object.keys(response?.headers as Json)).toEqual(['Retry-After']);
  });

  it('beschreibt den Export so, wie der Server ihn schreibt', () => {
    expect(schemas.AccountExport?.required).toEqual(['format', 'version', 'exportedAt', 'userId', 'tables']);
    expect(property('AccountExport', 'format').enum).toEqual(['shinka-export']);
  });
});
