import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeTarget } from '@/lib/domain/progression';
import type { DayLog } from '@/lib/domain/types';
import { quest, skill } from '../fixtures';

function log(date: string, done: boolean, target = 10): DayLog {
  return {
    id: date, date, monkScore: 0, xpEarned: 0, cleanMultiplier: 1, bodyIntegrity: 100, focusIntegrity: 100, recoveryScore: 100,
    quests: [quest({ label: 'pushups set', done, target })],
  };
}

describe('computeTarget', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-10T08:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('returns 1 for boolean skills', () => {
    expect(computeTarget({ skill: skill({ type: 'boolean', name: 'Meditate' }), logs: [], currentWeek: 1 })).toEqual({ target: 1, label: 'Meditate' });
  });

  it('holds the current level once the goal is reached', () => {
    const res = computeTarget({ skill: skill({ currentLevel: 40, goal: 34 }), logs: [], currentWeek: 1 });
    expect(res.target).toBe(40);
  });

  it('progresses bodyweight skills on a damped curve, halved when nothing was completed', () => {
    // gap 24 / 12 weeks * (1 - 10/34 * 0.6) = 1.65 -> ceil 2; no history -> rate 0 -> floor(2 * 0.5) = 1
    const res = computeTarget({ skill: skill(), logs: [], currentWeek: 1 });
    expect(res.target).toBe(11);
    expect(res.label).toBe('Push-ups — 11 reps');
  });

  it('boosts the increment by 15% after a near-perfect week', () => {
    const logs = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10'].map(d => log(d, true));
    const res = computeTarget({ skill: skill(), logs, currentWeek: 1 });
    expect(res.target).toBe(13); // ceil(2 * 1.15) = 3
  });

  it('scales from the last 7 calendar days, not seven sessions from weeks ago', () => {
    // Seven perfect sessions that all sit outside the last 7 local days
    // (Mar 4–10). A slice(-7) of history would still boost; a calendar
    // window must treat this as no recent work (rate 0 → half increment).
    const logs = ['2026-02-25', '2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-03']
      .map(d => log(d, true));
    const res = computeTarget({ skill: skill(), logs, currentWeek: 1 });
    expect(res.target).toBe(11);
  });

  it('deloads to 70% every fourth week', () => {
    // first log 22 days ago -> week floor(22/7)+1 = 4
    const res = computeTarget({ skill: skill({ currentLevel: 20 }), logs: [log('2026-02-16', true)], currentWeek: 4 });
    expect(res.target).toBe(14);
    expect(res.hint).toMatch(/Deload/);
  });

  it('starts a training week at local midnight, not 21*24h after the first log', () => {
    // Feb 16 → Mar 9 is 21 calendar days: floor(21/7)+1 = week 4 (deload).
    // Counting elapsed ms from local midnight of the first log keeps week 3
    // until a millisecond after that 21*24h mark, so 00:00 on the deload
    // day would skip it — and Europe/Brussels spring-forward can skip it
    // for the whole morning.
    vi.setSystemTime(new Date(2026, 2, 9, 0, 0, 0));
    const midnight = computeTarget({ skill: skill({ currentLevel: 20 }), logs: [log('2026-02-16', true)], currentWeek: 4 });
    vi.setSystemTime(new Date(2026, 2, 9, 12, 0, 0));
    const noon = computeTarget({ skill: skill({ currentLevel: 20 }), logs: [log('2026-02-16', true)], currentWeek: 4 });
    expect(midnight.target).toBe(14);
    expect(noon.target).toBe(14);
    expect(midnight.hint).toMatch(/Deload/);
    expect(noon.hint).toMatch(/Deload/);
  });

  it('drops volume on a plateau (14+ entries, <50% completion)', () => {
    const logs = Array.from({ length: 14 }, (_, i) => log(`2026-03-${String(i + 1).padStart(2, '0')}`, i % 4 === 0));
    const res = computeTarget({ skill: skill({ currentLevel: 20 }), logs, currentWeek: 2 });
    expect(res.target).toBe(17); // round(20 * 0.85)
    expect(res.hint).toMatch(/Plateau/);
  });

  it('matches generated Push-ups labels, not only labels that contain the skill id', () => {
    const push = skill();
    const { label, target } = computeTarget({ skill: push, logs: [], currentWeek: 1 });
    expect(label).toBe('Push-ups — 11 reps');

    const logs = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']
      .map(d => ({
        id: d, date: d, monkScore: 0, xpEarned: 0, cleanMultiplier: 1, bodyIntegrity: 100, focusIntegrity: 100, recoveryScore: 100,
        quests: [quest({ label, done: true, target, templateId: 'tmpl-uuid-not-the-skill-id' })],
      }));

    const res = computeTarget({ skill: push, logs, currentWeek: 1 });
    expect(res.target).toBe(13);
  });

  it('does not suggest walk-run after a completed week of generated run labels', () => {
    const running = skill({
      id: 'running',
      name: 'Running',
      type: 'duration',
      category: 'cardio',
      unit: 'min',
      currentLevel: 12,
      goal: 14,
      estimatedVMA: 12,
    });
    const { label, target } = computeTarget({ skill: running, logs: [], currentWeek: 1 });
    expect(label).toMatch(/^Run 30'/);

    const logs = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']
      .map(d => ({
        id: d, date: d, monkScore: 0, xpEarned: 0, cleanMultiplier: 1, bodyIntegrity: 100, focusIntegrity: 100, recoveryScore: 100,
        quests: [quest({ label, done: true, target, templateId: 'tmpl-uuid-not-the-skill-id' })],
      }));

    const res = computeTarget({ skill: running, logs, currentWeek: 1 });
    expect(res.hint).toBeUndefined();
  });
});
