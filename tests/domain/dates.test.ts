import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, calendarDaysBetween, countStreak, dateKey, isDateKey, parseDateKey, startOfIsoWeek, todayKey, weekdayOf } from '@/lib/domain/dates';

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

  it('rejects keys that are not real calendar days', () => {
    expect(isDateKey('2026-03-10')).toBe(true);
    expect(isDateKey('2026-13-40')).toBe(false);
    expect(isDateKey('nope')).toBe(false);
    expect(isDateKey('2026-02-29')).toBe(false);
  });

  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-03-31', 1)).toBe('2026-04-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-25', -1)).toBe('2026-10-24');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('counts calendar days across the Brussels DST transitions, not elapsed hours', () => {
    // 2026-03-29 02:00 Europe/Brussels springs forward; 2026-10-25 falls back.
    expect(calendarDaysBetween('2026-03-09', '2026-03-30')).toBe(21);
    expect(calendarDaysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(calendarDaysBetween('2026-02-16', '2026-03-09')).toBe(21);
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

  it('keeps a streak across 31 Dec 2026 into 1 Jan 2027', () => {
    const ok = new Set(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(countStreak('2027-01-01', (key) => ok.has(key))).toBe(3);
    expect(countStreak('2027-01-02', (key) => ok.has(key))).toBe(3);
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('returns the Monday of the ISO week, including weeks that span 2026/2027', () => {
    expect(startOfIsoWeek('2026-12-28')).toBe('2026-12-28'); // Monday
    expect(startOfIsoWeek('2027-01-01')).toBe('2026-12-28'); // Friday → that Monday
    expect(startOfIsoWeek('2027-01-03')).toBe('2026-12-28'); // Sunday
    expect(startOfIsoWeek('2027-01-04')).toBe('2027-01-04'); // next Monday, ISO week 1
    expect(weekdayOf(startOfIsoWeek('2026-03-10'))).toBe(1);
  });
});
