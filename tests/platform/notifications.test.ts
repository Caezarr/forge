import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeNotificationSettings, nextReminderAt, parseClockTime, shouldFireInactivityReminder } from '@/lib/platform/notifications';

describe('notification clock times', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 8, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('parses HH:MM and HH:MM:SS and rejects invalid times', () => {
    expect(parseClockTime('07:00')).toEqual({ hours: 7, minutes: 0, seconds: 0 });
    expect(parseClockTime('21:30:45')).toEqual({ hours: 21, minutes: 30, seconds: 45 });
    expect(parseClockTime('24:00')).toBeNull();
    expect(parseClockTime('7:00:00:00')).toBeNull();
    expect(parseClockTime(null)).toBeNull();
  });

  it('rolls a reminder that already passed today to tomorrow', () => {
    const next = nextReminderAt(new Date(2026, 2, 10, 8, 0, 0), '07:00');
    expect(next).toEqual(new Date(2026, 2, 11, 7, 0, 0));
  });

  it('keeps a later-today reminder on the same local day', () => {
    const next = nextReminderAt(new Date(2026, 2, 10, 8, 0, 0), '21:00');
    expect(next).toEqual(new Date(2026, 2, 10, 21, 0, 0));
  });

  it('does not let null stored times wipe the defaults', () => {
    const settings = mergeNotificationSettings({
      enabled: true,
      morningTime: null,
      eveningTime: 'not-a-time',
    });
    expect(settings.enabled).toBe(true);
    expect(settings.morningTime).toBe('07:00');
    expect(settings.eveningTime).toBe('21:00');
  });
});

describe('inactivity reminder', () => {
  it('skips the ping once any quest is already done today', () => {
    expect(shouldFireInactivityReminder(undefined)).toBe(true);
    expect(shouldFireInactivityReminder([])).toBe(true);
    expect(shouldFireInactivityReminder([{ done: false }, { done: false }])).toBe(true);
    expect(shouldFireInactivityReminder([{ done: false }, { done: true }])).toBe(false);
  });
});
