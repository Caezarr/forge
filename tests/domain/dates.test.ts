import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, countStreak, dateKey, parseDateKey, todayKey, weekdayOf } from '@/lib/domain/dates';

describe('date keys', () => {
  afterEach(() => vi.useRealTimers());

  it('builds keys from the local calendar, zero-padded', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(dateKey(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
  });

  it('todayKey follows local midnight, not UTC midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 0, 30));
    expect(todayKey()).toBe('2026-03-10');
    vi.setSystemTime(new Date(2026, 2, 9, 23, 30));
    expect(todayKey()).toBe('2026-03-09');
  });

  it('parses a key to local midnight and round-trips', () => {
    const d = parseDateKey('2026-03-10');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 10, 0]);
    expect(dateKey(d)).toBe('2026-03-10');
  });

  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-03-31', 1)).toBe('2026-04-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-25', -1)).toBe('2026-10-24');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('reads the weekday of a key in the local calendar', () => {
    expect(weekdayOf('2026-03-09')).toBe(1); // Monday
    expect(weekdayOf('2026-03-15')).toBe(0); // Sunday
  });

  it('skips an unsuccessful end day so an in-progress today does not break the streak', () => {
    const ok = new Set(['2026-03-07', '2026-03-08', '2026-03-09']);
    expect(countStreak('2026-03-10', (key) => ok.has(key))).toBe(3);
    expect(countStreak('2026-03-09', (key) => ok.has(key))).toBe(3);
    expect(countStreak('2026-03-10', () => false)).toBe(0);
  });
});
