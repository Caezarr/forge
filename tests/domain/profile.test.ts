import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProfile, getTodayLog, migrateProfile, parseProfileBackup, removeSkill, saveMorningRitual, toggleQuest } from '@/lib/domain/profile';
import { completeRitual, defaultMorningRitual } from '@/lib/domain/morning';
import { getWeeklyStats } from '@/lib/domain/stats';
import { onboarding } from '../fixtures';

describe('profile lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-10T08:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('creates templates from skills, poisons and domains', () => {
    const profile = createProfile(onboarding());
    const labels = profile.questTemplates.map(t => t.label);

    expect(labels).toEqual(expect.arrayContaining(['Read 20 pages', 'Room reset', '8k steps', 'No Alcohol', 'No TikTok', 'No Phone in Bed', '2L Water']));
    expect(profile.questTemplates.find(t => t.skillId === 'pushups')?.type).toBe('main');
    expect(Object.keys(profile.logs)).toEqual(['2026-03-10']);
    expect(profile.currentStreak).toBe(1);
  });

  it('falls back to a deep-work main quest when no skills are configured', () => {
    const profile = createProfile(onboarding({ skills: [], poisons: [] }));
    expect(profile.questTemplates.filter(t => t.type === 'main').map(t => t.label)).toEqual(['Deep work 60 min']);
  });

  it('toggling quests updates XP, level and streak', () => {
    let profile = createProfile(onboarding());
    // yesterday was a good day -> streak should chain
    profile.logs['2026-03-09'] = { ...getTodayLog(profile), id: 'y', date: '2026-03-09', monkScore: 70, xpEarned: 600 };

    const today = getTodayLog(profile);
    for (const q of today.quests) profile = toggleQuest(profile, q.id);

    const log = profile.logs['2026-03-10'];
    expect(log.monkScore).toBe(100);
    expect(profile.totalXp).toBe(600 + log.xpEarned);
    expect(profile.overallLevel).toBe(Math.floor(profile.totalXp / 500) + 1);
    expect(profile.currentStreak).toBe(2);
    expect(profile.bestStreak).toBe(2);
  });

  it('ignores unknown quest ids', () => {
    const profile = createProfile(onboarding());
    expect(toggleQuest(profile, 'missing')).toBe(profile);
  });

  it('does not reset a live streak when today is still below 50', () => {
    let profile = createProfile(onboarding());
    const template = { ...getTodayLog(profile), quests: [] };
    profile.logs['2026-03-07'] = { ...template, id: 'a', date: '2026-03-07', monkScore: 70, xpEarned: 100 };
    profile.logs['2026-03-08'] = { ...template, id: 'b', date: '2026-03-08', monkScore: 80, xpEarned: 100 };
    profile.logs['2026-03-09'] = { ...template, id: 'c', date: '2026-03-09', monkScore: 60, xpEarned: 100 };

    const today = getTodayLog(profile);
    const side = today.quests.find(q => q.type === 'side');
    expect(side).toBeTruthy();
    profile = toggleQuest(profile, side!.id);

    expect(profile.logs['2026-03-10'].monkScore).toBeLessThan(50);
    expect(profile.currentStreak).toBe(3);
    expect(profile.bestStreak).toBe(3);
  });

  it('adds a single morning-ritual main quest once the ritual is completed', () => {
    const profile = createProfile(onboarding());
    const ritual = completeRitual(defaultMorningRitual(profile));

    const once = saveMorningRitual(profile, ritual);
    const twice = saveMorningRitual(once, ritual);
    const ritualQuests = getTodayLog(twice).quests.filter(q => q.templateId === 'morning-ritual');

    expect(ritualQuests).toHaveLength(1);
    expect(ritualQuests[0]).toMatchObject({ done: true, xp: 100, type: 'main' });
  });

  it('credits a completed ritual to the ritual date, not always today', () => {
    const profile = createProfile(onboarding());
    const yesterday = '2026-03-09';
    const todayLog = getTodayLog(profile);
    profile.logs[yesterday] = { ...todayLog, id: 'y', date: yesterday, quests: todayLog.quests.map(q => ({ ...q })), xpEarned: 0 };

    const ritual = { ...completeRitual(defaultMorningRitual(profile)), date: yesterday };
    const updated = saveMorningRitual(profile, ritual);

    expect(updated.logs[yesterday].quests.filter(q => q.templateId === 'morning-ritual')).toHaveLength(1);
    expect(updated.logs['2026-03-10'].quests.filter(q => q.templateId === 'morning-ritual')).toHaveLength(0);
  });

  it('archives a skill and deactivates its templates instead of deleting', () => {
    const profile = removeSkill(createProfile(onboarding()), 'pushups');
    expect(profile.onboarding.skills[0].archived).toBe(true);
    expect(profile.questTemplates.find(t => t.skillId === 'pushups')?.active).toBe(false);
  });

  it('migrates a legacy stored profile (no templates, no ids, sparse skills)', () => {
    const legacy = {
      onboarding: { ...onboarding({ poisons: [] }), skills: [{ id: 'pushups', currentLevel: 5, goal: 20 }] },
      logs: { '2026-03-01': { date: '2026-03-01', quests: [], monkScore: 0, xpEarned: 0 } },
    };
    const profile = migrateProfile(legacy as unknown as Record<string, unknown>);

    expect(profile.onboarding.skills[0]).toMatchObject({ id: 'pushups', name: 'Push-ups', type: 'reps', sortOrder: 0, archived: false });
    expect(profile.questTemplates.length).toBeGreaterThan(0);
    expect(profile.morningLogs).toEqual({});
    expect(profile.logs['2026-03-01'].id).toBeTruthy();
  });

  it('does not crash when a backup is missing logs, templates or morningLogs', () => {
    const profile = migrateProfile({
      onboarding: onboarding({ poisons: [] }),
    } as unknown as Record<string, unknown>);

    expect(profile.logs).toEqual({});
    expect(profile.morningLogs).toEqual({});
    expect(profile.questTemplates.length).toBeGreaterThan(0);
    expect(profile.attributes.length).toBeGreaterThan(0);
  });

  it('parses a profile backup and rejects garbage JSON', () => {
    const valid = parseProfileBackup(JSON.stringify({
      onboarding: onboarding({ poisons: [] }),
      logs: {},
    }));
    expect(valid?.onboarding.name).toBe('Test');
    expect(valid?.logs).toEqual({});

    expect(parseProfileBackup('not json')).toBeNull();
    expect(parseProfileBackup('[]')).toBeNull();
    expect(parseProfileBackup('null')).toBeNull();
    expect(parseProfileBackup(JSON.stringify({ foo: 1 }))).toBeNull();
  });

  it('coerces string scores and drops garbage logs so XP stays numeric', () => {
    const profile = migrateProfile({
      onboarding: onboarding({ poisons: [] }),
      logs: {
        '2026-03-09': {
          date: '2026-03-09',
          monkScore: '70',
          xpEarned: '100',
          quests: [{ id: 'q1', label: 'Run', type: 'main', xp: '80', done: true }],
        },
        'nope': null,
        '2026-13-40': { date: '2026-13-40', quests: [], monkScore: 0, xpEarned: 0 },
        '2026-03-08': 'broken',
      },
    } as unknown as Record<string, unknown>);

    expect(profile.logs['nope']).toBeUndefined();
    expect(profile.logs['2026-03-08']).toBeUndefined();
    expect(profile.logs['2026-13-40']).toBeUndefined();
    expect(profile.logs['2026-03-09'].xpEarned).toBe(100);
    expect(profile.logs['2026-03-09'].monkScore).toBe(70);
    expect(profile.logs['2026-03-09'].quests[0].xp).toBe(80);

    const today = getTodayLog(profile);
    const updated = toggleQuest(profile, today.quests[0].id);
    expect(typeof updated.totalXp).toBe('number');
    expect(Number.isFinite(updated.totalXp)).toBe(true);
    expect(updated.totalXp).toBeGreaterThanOrEqual(100);
  });

  it('does not crash when a backup day log has no quests array', () => {
    const profile = migrateProfile({
      onboarding: onboarding({ poisons: [] }),
      logs: { '2026-03-10': { date: '2026-03-10', monkScore: 0, xpEarned: 0 } },
    } as unknown as Record<string, unknown>);

    expect(profile.logs['2026-03-10'].quests).toEqual([]);
    expect(() => toggleQuest(profile, 'missing')).not.toThrow();
  });

  it('rewrites imported log dates onto their map keys so 2026/2027 cannot swap', () => {
    const profile = migrateProfile({
      onboarding: onboarding({ poisons: [] }),
      logs: {
        '2027-01-01': {
          date: '2026-12-31',
          quests: [],
          monkScore: 80,
          xpEarned: 10,
        },
      },
      morningLogs: {
        '2027-01-01': { date: '2026-12-31', quality: 90, blocks: [] },
      },
    } as unknown as Record<string, unknown>);

    expect(profile.logs['2027-01-01'].date).toBe('2027-01-01');
    expect(profile.morningLogs['2027-01-01'].date).toBe('2027-01-01');
  });

  it('computes weekly stats over the last 7 days', () => {
    const profile = createProfile(onboarding());
    profile.logs['2026-03-10'].monkScore = 80;
    profile.logs['2026-03-01'] = { ...profile.logs['2026-03-10'], date: '2026-03-01', monkScore: 10 }; // outside window
    expect(getWeeklyStats(profile).monkScore).toBe(80);
  });
});
