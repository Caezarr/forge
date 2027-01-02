import { UserProfile } from './types';
import { addDays, dateKey, startOfIsoWeek, todayKey } from './dates';

/** Inclusive local-calendar keys from `fromKey` through `toKey`. */
function eachDateKey(fromKey: string, toKey: string): string[] {
  const keys: string[] = [];
  if (fromKey > toKey) return keys;
  let key = fromKey;
  while (key <= toKey) {
    keys.push(key);
    key = addDays(key, 1);
  }
  return keys;
}

function currentYearStart(endKey = todayKey()): string {
  return `${endKey.slice(0, 4)}-01-01`;
}

/**
 * One cell per local day in the current calendar year, through today,
 * padded from the Monday of the ISO week that contains 1 Jan so heatmap
 * columns line up with Monday-first labels.
 */
export function getConsistencyData(profile: UserProfile): { date: string; score: number }[] {
  const end = todayKey();
  const yearStart = currentYearStart(end);
  return eachDateKey(startOfIsoWeek(yearStart), end).map((key) => ({
    date: key,
    score: profile.logs[key]?.monkScore ?? 0,
  }));
}

/** Share of elapsed local days this year with monk score >= 50. */
export function getYearlyConsistency(profile: UserProfile): number {
  const end = todayKey();
  const days = eachDateKey(currentYearStart(end), end);
  if (days.length === 0) return 0;
  const scored = days.filter((key) => (profile.logs[key]?.monkScore ?? 0) >= 50).length;
  return Math.round((scored / days.length) * 100);
}

export function getWeeklyStats(profile: UserProfile) {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 6);

  let totalScore = 0;
  let totalXp = 0;
  let cleanDays = 0;
  let runs = 0;
  let deepWorkMin = 0;
  let days = 0;

  const d = new Date(start);
  while (d <= end) {
    const key = dateKey(d);
    const log = profile.logs[key];
    if (log) {
      days++;
      totalScore += log.monkScore;
      totalXp += log.xpEarned;
      if (log.bodyIntegrity >= 80 && log.recoveryScore >= 80) cleanDays++;
      const runQ = log.quests.find(q => q.label.toLowerCase().includes('run') && q.type === 'main');
      if (runQ?.done) runs++;
      const dwQ = log.quests.find(q => q.label.toLowerCase().includes('deep work'));
      if (dwQ?.done) deepWorkMin += dwQ.target || 90;
    }
    d.setDate(d.getDate() + 1);
  }

  return {
    monkScore: days > 0 ? Math.round(totalScore / days) : 0,
    xpEarned: totalXp,
    cleanDays,
    runs,
    deepWorkHours: Math.floor(deepWorkMin / 60),
    deepWorkMins: deepWorkMin % 60,
  };
}
