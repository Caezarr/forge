'use client';

import { todayKey } from '@/lib/domain/dates';

const NOTIF_SETTINGS_KEY = 'forge_notification_settings';

export interface NotificationSettings {
  enabled: boolean;
  morningReminder: boolean;
  morningTime: string;
  eveningReminder: boolean;
  eveningTime: string;
  inactivityReminder: boolean;
  inactivityTime: string;
}

const DEFAULT_SETTINGS: NotificationSettings = {
  enabled: false,
  morningReminder: true,
  morningTime: '07:00',
  eveningReminder: true,
  eveningTime: '21:00',
  inactivityReminder: true,
  inactivityTime: '14:00',
};

/** Local clock time. Accepts HH:MM or HH:MM:SS. */
export function parseClockTime(timeStr: unknown): { hours: number; minutes: number; seconds: number } | null {
  if (typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return { hours, minutes, seconds };
}

/** Next local occurrence of a clock time; times that already passed today roll to tomorrow. */
export function nextReminderAt(now: Date, timeStr: unknown): Date | null {
  const parsed = parseClockTime(timeStr);
  if (!parsed) return null;
  const target = new Date(now.getTime());
  target.setHours(parsed.hours, parsed.minutes, parsed.seconds, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return target;
}

/** Inactivity ping fires only when today has no completed quest yet. */
export function shouldFireInactivityReminder(quests: { done?: boolean }[] | undefined): boolean {
  if (!quests || quests.length === 0) return true;
  return !quests.some((quest) => quest.done);
}

export function mergeNotificationSettings(raw: unknown): NotificationSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_SETTINGS };
  const parsed = raw as Record<string, unknown>;
  const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const time = (value: unknown, fallback: string) => (parseClockTime(value) ? String(value) : fallback);
  return {
    enabled: bool(parsed.enabled, DEFAULT_SETTINGS.enabled),
    morningReminder: bool(parsed.morningReminder, DEFAULT_SETTINGS.morningReminder),
    morningTime: time(parsed.morningTime, DEFAULT_SETTINGS.morningTime),
    eveningReminder: bool(parsed.eveningReminder, DEFAULT_SETTINGS.eveningReminder),
    eveningTime: time(parsed.eveningTime, DEFAULT_SETTINGS.eveningTime),
    inactivityReminder: bool(parsed.inactivityReminder, DEFAULT_SETTINGS.inactivityReminder),
    inactivityTime: time(parsed.inactivityTime, DEFAULT_SETTINGS.inactivityTime),
  };
}

export function getNotificationSettings(): NotificationSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  const raw = localStorage.getItem(NOTIF_SETTINGS_KEY);
  if (!raw) return DEFAULT_SETTINGS;
  try {
    return mergeNotificationSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveNotificationSettings(settings: NotificationSettings) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(NOTIF_SETTINGS_KEY, JSON.stringify(settings));
  if (settings.enabled) {
    scheduleLocalNotifications(settings);
  } else {
    clearScheduledNotifications();
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    return reg;
  } catch {
    return null;
  }
}

let scheduledTimers: ReturnType<typeof setTimeout>[] = [];

function clearScheduledNotifications() {
  for (const timer of scheduledTimers) clearTimeout(timer);
  scheduledTimers = [];
}

function scheduleLocalNotifications(settings: NotificationSettings) {
  clearScheduledNotifications();
  if (!settings.enabled || Notification.permission !== 'granted') return;

  const now = new Date();

  function todayQuests(): { done?: boolean }[] | undefined {
    try {
      const raw = localStorage.getItem('forge_profile');
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as { logs?: Record<string, { quests?: { done?: boolean }[] }> };
      return parsed?.logs?.[todayKey()]?.quests;
    } catch {
      return undefined;
    }
  }

  function scheduleAt(timeStr: string, title: string, body: string, skip?: () => boolean) {
    const target = nextReminderAt(now, timeStr);
    if (!target) return;
    const delay = target.getTime() - now.getTime();
    if (delay < 0 || delay > 48 * 60 * 60 * 1000) return;

    const timer = setTimeout(() => {
      if (skip?.()) return;
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            tag: 'forge-scheduled',
          });
        });
      } else {
        new Notification(title, { body, icon: '/icon-192.png' });
      }
    }, delay);
    scheduledTimers.push(timer);
  }

  if (settings.morningReminder) {
    scheduleAt(settings.morningTime, 'FORGE', 'Start the day. Your protocol is waiting.');
  }
  if (settings.eveningReminder) {
    scheduleAt(settings.eveningTime, 'FORGE · Clean Check', 'Time to mark your clean quests before bed.');
  }
  if (settings.inactivityReminder) {
    scheduleAt(
      settings.inactivityTime,
      'FORGE',
      'No quests completed today yet. Start now.',
      () => !shouldFireInactivityReminder(todayQuests()),
    );
  }
}

export function initNotifications() {
  const settings = getNotificationSettings();
  if (settings.enabled) {
    registerServiceWorker();
    scheduleLocalNotifications(settings);
  }
}
