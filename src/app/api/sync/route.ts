import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/server/auth';
import { db } from '@/lib/server/db/client';
import { userProfiles, skills, questTemplates, dayLogs, questEntries } from '@/lib/server/db/schema';
import { eq, and, gte } from 'drizzle-orm';

export async function GET(req: NextRequest) {
  if (!db) {
    return NextResponse.json({ error: 'Sync backend disabled' }, { status: 503 });
  }

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const userId = session.user.id;
  const since = req.nextUrl.searchParams.get('since');

  const profile = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).get();
  const userSkills = await db.select().from(skills).where(eq(skills.userId, userId)).all();
  const templates = await db.select().from(questTemplates).where(eq(questTemplates.userId, userId)).all();

  let logs;
  if (since) {
    logs = await db.select().from(dayLogs)
      .where(and(eq(dayLogs.userId, userId), gte(dayLogs.date, since)))
      .all();
  } else {
    logs = await db.select().from(dayLogs).where(eq(dayLogs.userId, userId)).all();
  }

  const logIds = new Set(logs.map(l => l.id));
  let entries: (typeof questEntries.$inferSelect)[] = [];
  if (logIds.size > 0) {
    entries = await db.select().from(questEntries)
      .where(eq(questEntries.userId, userId))
      .all();
    if (since) {
      entries = entries.filter(e => logIds.has(e.dayLogId));
    }
  }

  return NextResponse.json({
    profile,
    skills: userSkills,
    questTemplates: templates,
    dayLogs: logs,
    questEntries: entries,
    serverTime: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  if (!db) {
    return NextResponse.json({ error: 'Sync backend disabled' }, { status: 503 });
  }

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const userId = session.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  // Same loosely-typed payload `req.json()` used to return; fields are persisted as-is.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = body as Record<string, any>;

  if (data.profile) {
    const existing = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).get();
    const profileData = {
      ...data.profile,
      userId,
      poisons: JSON.stringify(data.profile.poisons || []),
      unlockedApps: JSON.stringify(data.profile.unlockedApps || []),
      attributes: JSON.stringify(data.profile.attributes || []),
      morningLogs: JSON.stringify(data.profile.morningLogs || {}),
      updatedAt: new Date(),
    };
    if (existing) {
      await db.update(userProfiles).set(profileData).where(eq(userProfiles.userId, userId));
    } else {
      await db.insert(userProfiles).values(profileData);
    }
  }

  if (data.skills?.length) {
    for (const skill of data.skills) {
      const owned = await db.select().from(skills)
        .where(and(eq(skills.id, skill.id), eq(skills.userId, userId)))
        .get();
      const skillData = { ...skill, userId, updatedAt: new Date() };
      if (owned) {
        await db.update(skills).set(skillData)
          .where(and(eq(skills.id, skill.id), eq(skills.userId, userId)));
      } else {
        const collision = await db.select().from(skills).where(eq(skills.id, skill.id)).get();
        if (collision) continue;
        await db.insert(skills).values(skillData);
      }
    }
  }

  if (data.questTemplates?.length) {
    for (const tmpl of data.questTemplates) {
      const owned = await db.select().from(questTemplates)
        .where(and(eq(questTemplates.id, tmpl.id), eq(questTemplates.userId, userId)))
        .get();
      const tmplData = { ...tmpl, userId };
      if (owned) {
        await db.update(questTemplates).set(tmplData)
          .where(and(eq(questTemplates.id, tmpl.id), eq(questTemplates.userId, userId)));
      } else {
        const collision = await db.select().from(questTemplates).where(eq(questTemplates.id, tmpl.id)).get();
        if (collision) continue;
        await db.insert(questTemplates).values(tmplData);
      }
    }
  }

  if (data.dayLogs?.length) {
    for (const log of data.dayLogs) {
      const owned = await db.select().from(dayLogs)
        .where(and(eq(dayLogs.id, log.id), eq(dayLogs.userId, userId)))
        .get();
      const logData = { ...log, userId, updatedAt: new Date() };
      delete logData.quests;
      if (owned) {
        await db.update(dayLogs).set(logData)
          .where(and(eq(dayLogs.id, log.id), eq(dayLogs.userId, userId)));
      } else {
        const collision = await db.select().from(dayLogs).where(eq(dayLogs.id, log.id)).get();
        if (collision) continue;
        await db.insert(dayLogs).values(logData);
      }

      if (log.quests?.length) {
        for (const entry of log.quests) {
          const ownedEntry = await db.select().from(questEntries)
            .where(and(eq(questEntries.id, entry.id), eq(questEntries.userId, userId)))
            .get();
          const entryData = { ...entry, dayLogId: log.id, userId };
          if (ownedEntry) {
            await db.update(questEntries).set(entryData)
              .where(and(eq(questEntries.id, entry.id), eq(questEntries.userId, userId)));
          } else {
            const collision = await db.select().from(questEntries).where(eq(questEntries.id, entry.id)).get();
            if (collision) continue;
            await db.insert(questEntries).values(entryData);
          }
        }
      }
    }
  }

  return NextResponse.json({ ok: true, serverTime: new Date().toISOString() });
}
