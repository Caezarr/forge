import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeRitual, defaultMorningRitual, getMorningStats } from '@/lib/domain/morning';
import { createProfile } from '@/lib/domain/profile';
import { onboarding } from '../fixtures';

describe('morning streak', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-10T08:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the ritual streak through an incomplete today', () => {
    const profile = createProfile(onboarding());
    const done = completeRitual(defaultMorningRitual(profile));
    profile.morningLogs['2026-03-08'] = { ...done, date: '2026-03-08', id: 'm8' };
    profile.morningLogs['2026-03-09'] = { ...done, date: '2026-03-09', id: 'm9' };

    expect(getMorningStats(profile).streak).toBe(2);
  });
});
