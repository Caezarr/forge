import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/lib/server/db/client';
import { appState } from '@/lib/server/db/schema';

const STATE_ID = process.env.FORGE_STATE_ID || 'gabriel';
const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

function disabled() {
  return NextResponse.json({ error: 'State sync disabled' }, { status: 503 });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAuthorized(req: NextRequest): boolean {
  const token = process.env.FORGE_SYNC_TOKEN;
  if (!token) return false;

  const auth = req.headers.get('authorization');
  const bearer = auth?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!bearer) return false;

  const provided = createHash('sha256').update(bearer).digest();
  const expected = createHash('sha256').update(token).digest();
  return timingSafeEqual(provided, expected);
}

async function ensureStateTable() {
  if (!db) return;
  await db.run(sql`
    create table if not exists app_state (
      id text primary key,
      data text not null,
      updated_at text not null
    )
  `);
}

export async function GET(req: NextRequest) {
  if (!db || !process.env.FORGE_SYNC_TOKEN) return disabled();
  if (!isAuthorized(req)) return unauthorized();

  await ensureStateTable();
  const row = await db.select().from(appState).where(eq(appState.id, STATE_ID)).get();

  if (!row) {
    return NextResponse.json({ profile: null, updatedAt: null }, NO_STORE);
  }

  return NextResponse.json({
    profile: JSON.parse(row.data),
    updatedAt: row.updatedAt,
  }, NO_STORE);
}

export async function PUT(req: NextRequest) {
  if (!db || !process.env.FORGE_SYNC_TOKEN) return disabled();
  if (!isAuthorized(req)) return unauthorized();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!isPlainObject(body) || !isPlainObject(body.profile)) {
    return NextResponse.json({ error: 'Missing profile' }, { status: 400 });
  }

  await ensureStateTable();

  const updatedAt = new Date().toISOString();
  const data = JSON.stringify(body.profile);

  await db
    .insert(appState)
    .values({ id: STATE_ID, data, updatedAt })
    .onConflictDoUpdate({
      target: appState.id,
      set: { data, updatedAt },
    });

  return NextResponse.json({ ok: true, updatedAt });
}
