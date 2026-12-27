import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const TOKEN = 'test-sync-token';

const mocks = vi.hoisted(() => {
  const get = vi.fn();
  const run = vi.fn();
  const onConflictDoUpdate = vi.fn();
  const timingSafeEqual = vi.fn();
  return {
    get,
    run,
    onConflictDoUpdate,
    timingSafeEqual,
    db: {
      run,
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ get })),
        })),
      })),
      insert: vi.fn(() => ({
        values: vi.fn(() => ({
          onConflictDoUpdate,
        })),
      })),
    },
  };
});

vi.mock('@/lib/server/db/client', () => ({
  db: mocks.db,
  isDbConfigured: true,
}));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  mocks.timingSafeEqual.mockImplementation(((a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView) =>
    actual.timingSafeEqual(a, b)) as typeof actual.timingSafeEqual);
  return {
    ...actual,
    timingSafeEqual: mocks.timingSafeEqual,
  };
});

import { GET, PUT } from '@/app/api/state/route';

function request(method: string, opts?: { token?: string | null; body?: string; json?: unknown }) {
  const headers = new Headers();
  if (opts?.token) headers.set('authorization', `Bearer ${opts.token}`);
  let body: string | undefined;
  if (opts?.json !== undefined) {
    body = JSON.stringify(opts.json);
    headers.set('content-type', 'application/json');
  } else if (opts?.body !== undefined) {
    body = opts.body;
    headers.set('content-type', 'application/json');
  }
  return new NextRequest('http://localhost/api/state', {
    method,
    headers,
    body,
    duplex: 'half',
  });
}

describe('GET /api/state', () => {
  beforeEach(() => {
    process.env.FORGE_SYNC_TOKEN = TOKEN;
    mocks.get.mockReset();
    mocks.run.mockReset().mockResolvedValue(undefined);
    mocks.timingSafeEqual.mockClear();
  });

  afterEach(() => {
    delete process.env.FORGE_SYNC_TOKEN;
  });

  it('compares bearer tokens with timingSafeEqual over equal-length digests', async () => {
    mocks.get.mockResolvedValue(null);

    const res = await GET(request('GET', { token: TOKEN }));
    expect(res.status).toBe(200);
    expect(mocks.timingSafeEqual).toHaveBeenCalled();

    const [provided, expected] = mocks.timingSafeEqual.mock.calls[0];
    expect(provided).toBeInstanceOf(Uint8Array);
    expect(expected).toBeInstanceOf(Uint8Array);
    expect(provided.length).toBe(expected.length);
    expect(provided.length).toBe(32);
  });

  it('rejects a different-length token without throwing', async () => {
    mocks.get.mockResolvedValue(null);

    const res = await GET(request('GET', { token: 'nope' }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mocks.timingSafeEqual).toHaveBeenCalled();
  });

  it('rejects a missing bearer token', async () => {
    const res = await GET(request('GET'));
    expect(res.status).toBe(401);
    expect(mocks.timingSafeEqual).not.toHaveBeenCalled();
  });

  it('sends Cache-Control: no-store when returning empty user state', async () => {
    mocks.get.mockResolvedValue(null);

    const res = await GET(request('GET', { token: TOKEN }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ profile: null, updatedAt: null });
  });

  it('sends Cache-Control: no-store when returning stored user state', async () => {
    mocks.get.mockResolvedValue({
      id: 'gabriel',
      data: JSON.stringify({ name: 'gabriel' }),
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const res = await GET(request('GET', { token: TOKEN }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      profile: { name: 'gabriel' },
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('returns 500 JSON when stored state is not valid JSON', async () => {
    mocks.get.mockResolvedValue({
      id: 'gabriel',
      data: '{not-json',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const res = await GET(request('GET', { token: TOKEN }));
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Corrupted stored state' });
  });
});

describe('PUT /api/state', () => {
  beforeEach(() => {
    process.env.FORGE_SYNC_TOKEN = TOKEN;
    mocks.get.mockReset();
    mocks.run.mockReset().mockResolvedValue(undefined);
    mocks.onConflictDoUpdate.mockReset().mockResolvedValue(undefined);
    mocks.timingSafeEqual.mockClear();
  });

  afterEach(() => {
    delete process.env.FORGE_SYNC_TOKEN;
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await PUT(request('PUT', { token: TOKEN, body: '{not-json' }));
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Invalid JSON' });
    expect(mocks.onConflictDoUpdate).not.toHaveBeenCalled();
  });

  it('rejects an array profile', async () => {
    const res = await PUT(request('PUT', { token: TOKEN, json: { profile: [{ id: 1 }] } }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Missing profile' });
    expect(mocks.onConflictDoUpdate).not.toHaveBeenCalled();
  });

  it('rejects a missing profile', async () => {
    const res = await PUT(request('PUT', { token: TOKEN, json: {} }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Missing profile' });
  });

  it('accepts a plain object profile', async () => {
    const res = await PUT(request('PUT', { token: TOKEN, json: { profile: { name: 'gabriel' } } }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(typeof payload.updatedAt).toBe('string');
    expect(mocks.onConflictDoUpdate).toHaveBeenCalled();
  });

  it('returns 413 when the serialized profile exceeds 1 MB', async () => {
    const res = await PUT(request('PUT', {
      token: TOKEN,
      json: { profile: { blob: 'x'.repeat(1024 * 1024) } },
    }));
    expect(res.status).toBe(413);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Payload too large' });
    expect(mocks.onConflictDoUpdate).not.toHaveBeenCalled();
  });
});
