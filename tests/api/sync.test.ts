import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const get = vi.fn();
  const all = vi.fn();
  const auth = vi.fn();
  return {
    get,
    all,
    auth,
    db: {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ get, all })),
        })),
      })),
      insert: vi.fn(() => ({
        values: vi.fn().mockResolvedValue(undefined),
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn().mockResolvedValue(undefined),
        })),
      })),
    },
  };
});

vi.mock('@/lib/server/db/client', () => ({
  db: mocks.db,
  isDbConfigured: true,
}));

vi.mock('@/lib/server/auth', () => ({
  auth: mocks.auth,
}));

import { GET, POST } from '@/app/api/sync/route';

function request(method: string, opts?: { url?: string; body?: string; json?: unknown }) {
  const headers = new Headers();
  let body: string | undefined;
  if (opts?.json !== undefined) {
    body = JSON.stringify(opts.json);
    headers.set('content-type', 'application/json');
  } else if (opts?.body !== undefined) {
    body = opts.body;
    headers.set('content-type', 'application/json');
  }
  return new NextRequest(opts?.url ?? 'http://localhost/api/sync', {
    method,
    headers,
    body,
    duplex: 'half',
  });
}

describe('GET /api/sync', () => {
  beforeEach(() => {
    mocks.auth.mockReset().mockResolvedValue({ user: { id: 'user-1' } });
    mocks.get.mockReset().mockResolvedValue(null);
    mocks.all.mockReset().mockResolvedValue([]);
  });

  it('sends Cache-Control: no-store when returning user state', async () => {
    const res = await GET(request('GET'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const payload = await res.json();
    expect(payload.profile).toBeNull();
    expect(payload.skills).toEqual([]);
    expect(payload.questEntries).toEqual([]);
    expect(typeof payload.serverTime).toBe('string');
  });

  it('filters quest entries by day log id with a Set lookup when since is set', async () => {
    mocks.all
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'log-a' }])
      .mockResolvedValueOnce([
        { id: 'e1', dayLogId: 'log-a' },
        { id: 'e2', dayLogId: 'log-b' },
      ]);

    const res = await GET(request('GET', { url: 'http://localhost/api/sync?since=2026-01-01' }));
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.questEntries).toEqual([{ id: 'e1', dayLogId: 'log-a' }]);
  });
});

describe('POST /api/sync', () => {
  beforeEach(() => {
    mocks.auth.mockReset().mockResolvedValue({ user: { id: 'user-1' } });
    mocks.get.mockReset().mockResolvedValue(null);
    mocks.all.mockReset().mockResolvedValue([]);
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await POST(request('POST', { body: '{not-json' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid JSON' });
  });

  it('rejects a non-plain-object body', async () => {
    const arrayRes = await POST(request('POST', { json: [] }));
    expect(arrayRes.status).toBe(400);
    expect(await arrayRes.json()).toEqual({ error: 'Invalid body' });

    const nullRes = await POST(request('POST', { body: 'null' }));
    expect(nullRes.status).toBe(400);
    expect(await nullRes.json()).toEqual({ error: 'Invalid body' });
  });

  it('accepts an empty plain object without changing the contract', async () => {
    const res = await POST(request('POST', { json: {} }));
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(typeof payload.serverTime).toBe('string');
  });
});
