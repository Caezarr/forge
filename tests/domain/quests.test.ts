import { describe, expect, it } from 'vitest';
import { dailyTarget, migrateSkill } from '@/lib/domain/quests';

describe('migrateSkill', () => {
  it('coerces numeric fields stored as JSON strings', () => {
    const skill = migrateSkill({
      id: 'pushups',
      currentLevel: '10',
      goal: '34',
      sortOrder: '2',
      estimatedVMA: '12.5',
    }, 0);

    expect(skill.currentLevel).toBe(10);
    expect(skill.goal).toBe(34);
    expect(skill.sortOrder).toBe(2);
    expect(skill.estimatedVMA).toBe(12.5);
    expect(dailyTarget(skill).value).toBeGreaterThan(10);
    expect(dailyTarget(skill).label).toMatch(/reps/);
  });

  it('treats blank or non-numeric levels as zero, not NaN', () => {
    const skill = migrateSkill({ id: 'reading', currentLevel: '', goal: 'nope' }, 3);
    expect(skill.currentLevel).toBe(0);
    expect(skill.goal).toBe(0);
    expect(skill.sortOrder).toBe(3);
  });
});
