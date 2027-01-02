/**
 * Day keys (YYYY-MM-DD) index day logs and morning logs.
 *
 * They follow the user's local calendar, not UTC: a quest ticked at 00:30 in
 * Lille or Mauritius belongs to that local day, not to "yesterday in UTC".
 * Always build keys with these helpers instead of `toISOString().slice(0, 10)`,
 * and parse keys with `parseDateKey` instead of `new Date(key)` (which reads
 * a bare date as UTC midnight and shifts the weekday west of Greenwich).
 */

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Local-calendar key for a Date. */
export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** True when `key` is a real YYYY-MM-DD local calendar day (not 2026-13-40). */
export function isDateKey(key: string): boolean {
  return DATE_KEY.test(key) && dateKey(parseDateKey(key)) === key;
}

/** Calendar key for the current local day. */
export function todayKey(): string {
  return dateKey(new Date());
}

/** Local midnight of a YYYY-MM-DD key. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Key shifted by a number of calendar days (negative goes back). */
export function addDays(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

/**
 * Whole local-calendar days from `fromKey` to `toKey`.
 * Uses Math.round so a Brussels DST ±1h between midnights still counts as
 * a whole number of days, unlike elapsed-ms / 86400000.
 */
export function calendarDaysBetween(fromKey: string, toKey: string): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((parseDateKey(toKey).getTime() - parseDateKey(fromKey).getTime()) / MS_PER_DAY);
}

/** Day of week (0 = Sunday) of a key, in the local calendar. */
export function weekdayOf(key: string): number {
  return parseDateKey(key).getDay();
}

/**
 * Monday of the ISO week that contains `key`.
 * ISO weeks start Monday; 1 Jan 2027 (Friday) belongs to the week of 28 Dec 2026.
 */
export function startOfIsoWeek(key: string): string {
  const daysFromMonday = (weekdayOf(key) + 6) % 7;
  return addDays(key, -daysFromMonday);
}

/**
 * Consecutive local days, ending on `endKey`, where `ok` is true.
 * If today itself is not yet a success, it is skipped so an in-progress
 * day does not break a streak that is still alive through yesterday.
 */
export function countStreak(endKey: string, ok: (key: string) => boolean): number {
  let key = ok(endKey) ? endKey : addDays(endKey, -1);
  let streak = 0;
  while (ok(key)) {
    streak++;
    key = addDays(key, -1);
  }
  return streak;
}
