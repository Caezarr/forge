import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getConsistencyData, getYearlyConsistency, getWeeklyStats } from '@/lib/domain/stats';
import { createProfile } from '@/lib/domain/profile';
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

describe('yearly consistency', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 2, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('covers the current calendar year through today, not a 366-day lookback into last year', () => {
    const profile = profileWithLogs({
      '2026-01-02': dayLog('2026-01-02', { monkScore: 90 }),
      '2026-12-31': dayLog('2026-12-31', { monkScore: 90 }),
      '2027-01-01': dayLog('2027-01-01', { monkScore: 80 }),
      '2027-01-02': dayLog('2027-01-02', { monkScore: 40 }),
    });

    const data = getConsistencyData(profile);
    expect(data.map((d) => d.date)).not.toContain('2026-01-02');
    expect(data.at(-1)?.date).toBe('2027-01-02');
    expect(data.find((d) => d.date === '2027-01-01')?.score).toBe(80);
    expect(data.find((d) => d.date === '2027-01-02')?.score).toBe(40);
  });

  it('pads from the Monday of the ISO week that contains 1 Jan so columns start on Monday', () => {
    const profile = profileWithLogs({
      '2026-12-31': dayLog('2026-12-31', { monkScore: 90 }),
      '2027-01-01': dayLog('2027-01-01', { monkScore: 80 }),
    });

    const data = getConsistencyData(profile);
    // 1 Jan 2027 is Friday; that ISO week starts Monday 28 Dec 2026.
    expect(data[0]?.date).toBe('2026-12-28');
    expect(data).toHaveLength(6);
    expect(data.find((d) => d.date === '2026-12-31')?.score).toBe(90);
  });

  it('scores "of year" over elapsed 2027 days, ignoring a full 2026 history', () => {
    const profile = profileWithLogs({
      '2026-06-01': dayLog('2026-06-01', { monkScore: 90 }),
      '2026-12-31': dayLog('2026-12-31', { monkScore: 90 }),
      '2027-01-01': dayLog('2027-01-01', { monkScore: 80 }),
      '2027-01-02': dayLog('2027-01-02', { monkScore: 0 }),
    });

    // 1 of 2 elapsed 2027 days is above 50 — not 3/4 lifetime, not 1/366.
    expect(getYearlyConsistency(profile)).toBe(50);
  });
});

describe('weekly stats across the year boundary', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 2, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('includes 2026-12-27..31 in the last 7 local days starting 2027-01-02', () => {
    const profile = profileWithLogs({
      '2026-12-26': dayLog('2026-12-26', { xpEarned: 999 }),
      '2026-12-27': dayLog('2026-12-27', { xpEarned: 10 }),
      '2027-01-02': dayLog('2027-01-02', { xpEarned: 20 }),
    });
    expect(getWeeklyStats(profile).xpEarned).toBe(30);
  });
});
