import type { Schedule } from './types';

/** Matches the pre-schedule behavior: every 30 minutes, all day, every day. */
export const DEFAULT_SCHEDULE: Schedule = {
  intervalMinutes: 30,
  start: '00:00',
  end: '24:00',
  days: [0, 1, 2, 3, 4, 5, 6],
};

const JST_OFFSET_MS = 9 * 60 * 60 * 1000; // UTC+9, no DST

/** "HH:MM" → minutes from midnight; "24:00" (end-of-day) → 1440. */
export function parseHHMM(value: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h === 24 && min === 0) return 1440;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function isValidSchedule(s: unknown): s is Schedule {
  if (typeof s !== 'object' || s === null) return false;
  const o = s as Record<string, unknown>;
  if (
    typeof o.intervalMinutes !== 'number' ||
    !Number.isInteger(o.intervalMinutes) ||
    o.intervalMinutes < 15 ||
    o.intervalMinutes > 1440 ||
    o.intervalMinutes % 15 !== 0
  ) {
    return false;
  }
  if (typeof o.start !== 'string' || parseHHMM(o.start) === null) return false;
  if (typeof o.end !== 'string' || parseHHMM(o.end) === null) return false;
  if (!Array.isArray(o.days) || o.days.length === 0) return false;
  const seen = new Set<number>();
  for (const d of o.days) {
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6 || seen.has(d)) return false;
    seen.add(d);
  }
  return true;
}

/**
 * Should a cron tick at `now` run the checks? The underlying Worker cron
 * fires every 15 minutes; this gates it to the configured cadence:
 * right JST weekday, inside the JST time window (start ≤ t < end; a window
 * with start > end wraps past midnight), and aligned to the interval
 * (counted from JST midnight, so "every hour" means on the hour).
 */
export function shouldRunNow(schedule: Schedule, now: Date): boolean {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const day = jst.getUTCDay();
  const minutes = jst.getUTCHours() * 60 + jst.getUTCMinutes();

  if (!schedule.days.includes(day)) return false;

  const start = parseHHMM(schedule.start) ?? 0;
  const end = parseHHMM(schedule.end) ?? 1440;
  const inWindow = start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
  if (!inWindow) return false;

  return minutes % schedule.intervalMinutes === 0;
}
