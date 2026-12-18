import type { CommonPowerSyncDatabase, CrudBatch, CrudEntry } from '@powersync/common';
import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiProblem, createUploader, toUploadOperation, type UploadOperation, type UploadResult } from '../src';

const ID = '0193a5b0-7c00-7000-8000-0000000000b1';
const STAMP = '001796749200000-00000-0193a5b0-7c00-7000-8000-00000000d001';

function entry(op: 'PUT' | 'PATCH' | 'DELETE', table: string, opData?: Record<string, unknown>) {
  return { op, table, id: ID, opData } as unknown as CrudEntry;
}

describe('Übersetzung lokaler Änderungen für den Upload', () => {
  it('sendet bei PUT alle Spalten ohne null, JSON als Objekt und Wahrheitswerte als true oder false', () => {
    const operation = toUploadOperation(
      entry('PUT', 'quest_items', {
        quest_id: ID,
        kind: 'step',
        done: 1,
        payload: '{"v":1}',
        position: 0,
        field_versions: `{"*":"${STAMP}"}`,
        updated_at: null,
      }),
      null,
    );
    expect(operation).toEqual({
      op: 'PUT',
      table: 'quest_items',
      id: ID,
      data: { quest_id: ID, kind: 'step', done: true, payload: { v: 1 }, position: 0, field_versions: { '*': STAMP } },
    });
  });

  it('ergänzt bei PATCH jede berührte Feldgruppe aus der lokalen Zeile und behält gesetzte null-Werte', () => {
    const local = { due_on: '2026-12-24', due_at: null, due_tz: 'Europe/Berlin', lens: 'general', payload: '{"v":1}', title: 'X' };
    const operation = toUploadOperation(entry('PATCH', 'quests', { due_on: null, field_versions: `{"due":"${STAMP}"}` }), local);
    expect(operation.data).toEqual({ due_on: null, due_at: null, due_tz: 'Europe/Berlin', field_versions: { due: STAMP } });

    const payload = toUploadOperation(entry('PATCH', 'quests', { payload: '{"v":2}' }), { ...local, field_versions: `{"*":"${STAMP}"}` });
    expect(payload.data).toEqual({ payload: { v: 2 }, lens: 'general', field_versions: { '*': STAMP } });
  });

  it('sendet bei DELETE nur Tabelle und ID und kennt keine fremden Tabellen', () => {
    expect(toUploadOperation(entry('DELETE', 'notes'), null)).toEqual({ op: 'DELETE', table: 'notes', id: ID });
    expect(() => toUploadOperation(entry('PUT', 'tombstones', {}), null)).toThrow(TypeError);
  });
});

function fakeDatabase(batches: { crud: CrudEntry[]; haveMore: boolean }[], localRows: Record<string, Record<string, unknown>> = {}) {
  const completed: number[] = [];
  let index = 0;
  const database = {
    async getCrudBatch() {
      const batch = batches[index];
      if (batch === undefined) {
        return null;
      }
      const number = index++;
      return {
        crud: batch.crud,
        haveMore: batch.haveMore,
        complete: async () => {
          completed.push(number);
        },
      } as unknown as CrudBatch;
    },
    async getOptional(_sql: string, parameters: unknown[]) {
      return localRows[String(parameters[0])] ?? null;
    },
  } as unknown as CommonPowerSyncDatabase;
  return { database, completed, reset: () => (index = completed.length) };
}

function fakeApi(handler: (operations: readonly UploadOperation[]) => readonly UploadResult[] | Promise<never>) {
  const sent: (readonly UploadOperation[])[] = [];
  const api = Object.assign(Object.create(ApiClient.prototype) as ApiClient, {
    async upload(request: { operations: readonly UploadOperation[] }) {
      sent.push(request.operations);
      return handler(request.operations);
    },
  });
  return { api, sent };
}

describe('Uploader', () => {
  it('lädt Stapel hoch, bis die Queue leer ist, und meldet abgelehnte Operationen', async () => {
    const { database, completed } = fakeDatabase([
      { crud: [entry('PUT', 'notes', { body: 'a' })], haveMore: true },
      { crud: [entry('DELETE', 'notes')], haveMore: false },
    ]);
    const { api, sent } = fakeApi((operations) =>
      operations.map((operation, index) => ({ id: operation.id, status: index === 0 && operation.op === 'DELETE' ? 'REJECTED' : 'APPLIED' })),
    );
    const onRejected = vi.fn();
    await createUploader({ api, deviceId: () => 'gerät', onRejected })({ database });
    expect(sent).toHaveLength(2);
    expect(completed).toEqual([0, 1]);
    expect(onRejected).toHaveBeenCalledWith([{ id: ID, status: 'REJECTED' }]);
  });

  it('lässt den Stapel bei einem Fehler in der Queue und meldet ein abgemeldetes Gerät', async () => {
    const { database, completed } = fakeDatabase([{ crud: [entry('PUT', 'notes', { body: 'a' })], haveMore: false }]);
    const { api } = fakeApi(() => Promise.reject(new ApiProblem(409, '/probleme/geraet-abgemeldet')));
    const onProblem = vi.fn();
    await expect(createUploader({ api, deviceId: () => 'gerät', onProblem })({ database })).rejects.toThrow(ApiProblem);
    expect(completed).toEqual([]);
    expect(onProblem).toHaveBeenCalledWith(expect.objectContaining({ kind: 'device-revoked' }));
  });

  it('meldet bei einem vorübergehenden Fehler nichts und versucht es später erneut', async () => {
    const { database, completed } = fakeDatabase([{ crud: [entry('PUT', 'notes', { body: 'a' })], haveMore: false }]);
    const { api } = fakeApi(() => Promise.reject(new ApiProblem(503, null)));
    const onProblem = vi.fn();
    await expect(createUploader({ api, deviceId: () => 'gerät', onProblem })({ database })).rejects.toThrow(ApiProblem);
    expect(onProblem).not.toHaveBeenCalled();
    expect(completed).toEqual([]);
  });

  it('liest für PATCH die lokale Zeile, um Feldgruppen zu ergänzen', async () => {
    const local = { [ID]: { lens: 'fitness', payload: '{"v":1}', field_versions: `{"payload":"${STAMP}"}` } };
    const { database } = fakeDatabase([{ crud: [entry('PATCH', 'quests', { payload: '{"v":2}' })], haveMore: false }], local);
    const { api, sent } = fakeApi((operations) => operations.map((operation) => ({ id: operation.id, status: 'APPLIED' })));
    await createUploader({ api, deviceId: () => 'gerät' })({ database });
    expect(sent[0]?.[0]?.data).toEqual({ payload: { v: 2 }, lens: 'fitness', field_versions: { payload: STAMP } });
  });
});
