import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const get = vi.fn();
  const all = vi.fn();
  const auth = vi.fn();
  const insertValues = vi.fn();
  const updateWhere = vi.fn();
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  return {
    get,
    all,
    auth,
    insertValues,
    updateWhere,
    updateSet,
    db: {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ get, all })),
        })),
      })),
      insert: vi.fn(() => ({
        values: insertValues,
      })),
      update: vi.fn(() => ({
        set: updateSet,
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

function resetDbWrites() {
  mocks.insertValues.mockReset().mockResolvedValue(undefined);
  mocks.updateWhere.mockReset().mockResolvedValue(undefined);
  mocks.updateSet.mockReset().mockImplementation(() => ({ where: mocks.updateWhere }));
  mocks.db.insert.mockClear();
  mocks.db.update.mockClear();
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

  it('rejects a since param that is not YYYY-MM-DD', async () => {
    const res = await GET(request('GET', { url: 'http://localhost/api/sync?since=yesterday' }));
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Invalid since' });
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.all).not.toHaveBeenCalled();
  });

  it('rejects a since param with a time component', async () => {
    const res = await GET(request('GET', { url: 'http://localhost/api/sync?since=2026-01-01T00:00:00Z' }));
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Invalid since' });
  });

  it('rejects an empty since param', async () => {
    const res = await GET(request('GET', { url: 'http://localhost/api/sync?since=' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid since' });
  });

  it('rejects a since param that matches YYYY-MM-DD but is not a real day', async () => {
    const leap = await GET(request('GET', { url: 'http://localhost/api/sync?since=2027-02-29' }));
    expect(leap.status).toBe(400);
    expect(leap.headers.get('cache-control')).toBe('no-store');
    expect(await leap.json()).toEqual({ error: 'Invalid since' });

    const overflow = await GET(request('GET', { url: 'http://localhost/api/sync?since=2026-13-40' }));
    expect(overflow.status).toBe(400);
    expect(await overflow.json()).toEqual({ error: 'Invalid since' });

    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.all).not.toHaveBeenCalled();
  });

  it('accepts a real calendar since date including a leap day', async () => {
    const res = await GET(request('GET', { url: 'http://localhost/api/sync?since=2024-02-29' }));
    expect(res.status).toBe(200);
    expect(mocks.get).toHaveBeenCalled();
  });
});

describe('POST /api/sync', () => {
  beforeEach(() => {
    mocks.auth.mockReset().mockResolvedValue({ user: { id: 'user-1' } });
    mocks.get.mockReset().mockResolvedValue(null);
    mocks.all.mockReset().mockResolvedValue([]);
    resetDbWrites();
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await POST(request('POST', { body: '{not-json' }));
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Invalid JSON' });
  });

  it('rejects a non-plain-object body', async () => {
    const arrayRes = await POST(request('POST', { json: [] }));
    expect(arrayRes.status).toBe(400);
    expect(arrayRes.headers.get('cache-control')).toBe('no-store');
    expect(await arrayRes.json()).toEqual({ error: 'Invalid body' });

    const nullRes = await POST(request('POST', { body: 'null' }));
    expect(nullRes.status).toBe(400);
    expect(nullRes.headers.get('cache-control')).toBe('no-store');
    expect(await nullRes.json()).toEqual({ error: 'Invalid body' });
  });

  it('accepts an empty plain object without changing the contract', async () => {
    const res = await POST(request('POST', { json: {} }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(typeof payload.serverTime).toBe('string');
  });

  it('rejects a non-object profile', async () => {
    const res = await POST(request('POST', { json: { profile: [] } }));
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Invalid profile' });
    expect(mocks.db.insert).not.toHaveBeenCalled();
    expect(mocks.db.update).not.toHaveBeenCalled();
  });

  it('rejects skills that are not an array of objects with ids', async () => {
    const notArray = await POST(request('POST', { json: { skills: { id: 's1' } } }));
    expect(notArray.status).toBe(400);
    expect(await notArray.json()).toEqual({ error: 'Invalid skills' });

    const missingId = await POST(request('POST', { json: { skills: [{ name: 'Push-ups' }] } }));
    expect(missingId.status).toBe(400);
    expect(await missingId.json()).toEqual({ error: 'Invalid skills' });

    const emptyId = await POST(request('POST', { json: { skills: [{ id: '' }] } }));
    expect(emptyId.status).toBe(400);
    expect(await emptyId.json()).toEqual({ error: 'Invalid skills' });

    const numericId = await POST(request('POST', { json: { skills: [{ id: 12 }] } }));
    expect(numericId.status).toBe(400);
    expect(await numericId.json()).toEqual({ error: 'Invalid skills' });
  });

  it('rejects questTemplates that are not an array of objects with ids', async () => {
    const res = await POST(request('POST', { json: { questTemplates: 'nope' } }));
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Invalid questTemplates' });
  });

  it('rejects dayLogs that are not an array of objects with ids', async () => {
    const res = await POST(request('POST', { json: { dayLogs: [{ date: '2026-01-01' }] } }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid dayLogs' });
  });

  it('rejects log.quests that are not an array of objects with ids', async () => {
    const notArray = await POST(request('POST', {
      json: { dayLogs: [{ id: 'log-1', quests: { id: 'e1' } }] },
    }));
    expect(notArray.status).toBe(400);
    expect(await notArray.json()).toEqual({ error: 'Invalid quests' });

    const missingId = await POST(request('POST', {
      json: { dayLogs: [{ id: 'log-1', quests: [{ label: 'Run' }] }] },
    }));
    expect(missingId.status).toBe(400);
    expect(await missingId.json()).toEqual({ error: 'Invalid quests' });
  });

  it('does not update or insert a skill owned by another user', async () => {
    mocks.get
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'skill-1', userId: 'user-2' });

    const res = await POST(request('POST', {
      json: { skills: [{ id: 'skill-1', name: 'Stolen' }] },
    }));
    expect(res.status).toBe(200);
    expect(mocks.db.update).not.toHaveBeenCalled();
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it('does not update or insert a quest template owned by another user', async () => {
    mocks.get
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'tmpl-1', userId: 'user-2' });

    const res = await POST(request('POST', {
      json: { questTemplates: [{ id: 'tmpl-1', label: 'Stolen' }] },
    }));
    expect(res.status).toBe(200);
    expect(mocks.db.update).not.toHaveBeenCalled();
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it('does not update or insert a day log owned by another user', async () => {
    mocks.get
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'log-1', userId: 'user-2' });

    const res = await POST(request('POST', {
      json: { dayLogs: [{ id: 'log-1', date: '2026-01-01', quests: [{ id: 'e1', label: 'Stolen' }] }] },
    }));
    expect(res.status).toBe(200);
    expect(mocks.db.update).not.toHaveBeenCalled();
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it('does not steal a quest entry owned by another user', async () => {
    mocks.get
      .mockResolvedValueOnce({ id: 'log-1', userId: 'user-1' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'e1', userId: 'user-2' });

    const res = await POST(request('POST', {
      json: { dayLogs: [{ id: 'log-1', date: '2026-01-01', quests: [{ id: 'e1', label: 'Stolen' }] }] },
    }));
    expect(res.status).toBe(200);
    expect(mocks.db.update).toHaveBeenCalledTimes(1);
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'log-1', userId: 'user-1' }));
    expect(mocks.insertValues).not.toHaveBeenCalled();
  });

  it('updates an owned skill without reassigning userId', async () => {
    mocks.get.mockResolvedValueOnce({ id: 'skill-1', userId: 'user-1' });

    const res = await POST(request('POST', {
      json: { skills: [{ id: 'skill-1', name: 'Push-ups', userId: 'user-2' }] },
    }));
    expect(res.status).toBe(200);
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({
      id: 'skill-1',
      name: 'Push-ups',
      userId: 'user-1',
    }));
    expect(mocks.db.insert).not.toHaveBeenCalled();
  });

  it('inserts a new skill for the authenticated user', async () => {
    mocks.get.mockResolvedValue(null);

    const res = await POST(request('POST', {
      json: { skills: [{ id: 'skill-1', name: 'Push-ups' }] },
    }));
    expect(res.status).toBe(200);
    expect(mocks.insertValues).toHaveBeenCalledWith(expect.objectContaining({
      id: 'skill-1',
      name: 'Push-ups',
      userId: 'user-1',
    }));
    expect(mocks.db.update).not.toHaveBeenCalled();
  });
});
