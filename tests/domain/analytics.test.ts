import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectPatterns, getWeekComparison } from '@/lib/domain/analytics';
import { dateKey } from '@/lib/domain/dates';
import { createProfile } from '@/lib/domain/profile';
import { getWeeklyStats } from '@/lib/domain/stats';
import type { DayLog, UserProfile } from '@/lib/domain/types';
import { onboarding } from '../fixtures';

function dayLog(date: string, overrides: Partial<DayLog> = {}): DayLog {
  return {
    id: date,
    date,
    quests: [],
    monkScore: 50,
    xpEarned: 0,
    cleanMultiplier: 1,
    bodyIntegrity: 100,
    focusIntegrity: 100,
    recoveryScore: 100,
    ...overrides,
  };
}

function profileWithLogs(logs: Record<string, DayLog>): UserProfile {
  const profile = createProfile(onboarding());
  profile.logs = logs;
  return profile;
}

function keyDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return dateKey(d);
}

describe('analytics windows', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('compares seven local days against the previous seven, excluding the 8th day', () => {
    const profile = profileWithLogs({
      '2026-03-03': dayLog('2026-03-03', { xpEarned: 999, monkScore: 10 }),
      '2026-03-04': dayLog('2026-03-04', { xpEarned: 100, monkScore: 80 }),
      '2026-03-10': dayLog('2026-03-10', { xpEarned: 50, monkScore: 80 }),
    });

    const xp = getWeekComparison(profile).find(m => m.label === 'XP Earned');
    expect(xp).toMatchObject({ thisWeek: 150, lastWeek: 999 });
    expect(getWeeklyStats(profile).xpEarned).toBe(150);
  });

  it('scores 30-day consistency over 30 calendar days, not 31', () => {
    const logs: Record<string, DayLog> = {};
    for (let i = 0; i < 13; i++) {
      const key = keyDaysAgo(i);
      logs[key] = dayLog(key, { monkScore: i < 4 ? 60 : 0 });
    }
    const extra = keyDaysAgo(30);
    logs[extra] = dayLog(extra, { monkScore: 60 });

    const insights = detectPatterns(profileWithLogs(logs));
    const gap = insights.find(i => i.type === 'consistency_gap');
    expect(gap?.label).toMatch(/13%/);
    expect(gap?.label).not.toMatch(/17%/);
  });
});
