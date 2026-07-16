import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULE, isValidSchedule, parseHHMM, shouldRunNow } from '../src/schedule';
import type { Schedule } from '../src/types';

// Weekday facts used below: 2026-07-11 is a Saturday (6), 2026-07-06 a Monday (1).

function sched(overrides: Partial<Schedule> = {}): Schedule {
  return { ...DEFAULT_SCHEDULE, ...overrides };
}

describe('parseHHMM', () => {
  it('parses times and the 24:00 end-of-day sentinel', () => {
    expect(parseHHMM('00:00')).toBe(0);
    expect(parseHHMM('08:30')).toBe(510);
    expect(parseHHMM('23:59')).toBe(1439);
    expect(parseHHMM('24:00')).toBe(1440);
  });

  it('rejects malformed or out-of-range values', () => {
    expect(parseHHMM('8:30')).toBeNull();
    expect(parseHHMM('25:00')).toBeNull();
    expect(parseHHMM('12:60')).toBeNull();
    expect(parseHHMM('24:01')).toBeNull();
    expect(parseHHMM('noon')).toBeNull();
  });
});

describe('isValidSchedule', () => {
  it('accepts the default and a customized schedule', () => {
    expect(isValidSchedule(DEFAULT_SCHEDULE)).toBe(true);
    expect(isValidSchedule(sched({ intervalMinutes: 180, start: '08:00', end: '22:00', days: [1, 2, 3, 4, 5] }))).toBe(true);
  });

  it('rejects intervals that are not 15-minute increments in 15–1440', () => {
    for (const bad of [0, 10, 22.5, 1441, -15]) {
      expect(isValidSchedule(sched({ intervalMinutes: bad }))).toBe(false);
    }
  });

  it('rejects bad times, empty days, duplicates, and out-of-range days', () => {
    expect(isValidSchedule(sched({ start: '8:00' }))).toBe(false);
    expect(isValidSchedule(sched({ end: '25:00' }))).toBe(false);
    expect(isValidSchedule(sched({ days: [] }))).toBe(false);
    expect(isValidSchedule(sched({ days: [1, 1] }))).toBe(false);
    expect(isValidSchedule(sched({ days: [7] }))).toBe(false);
    expect(isValidSchedule(null)).toBe(false);
    expect(isValidSchedule('every day')).toBe(false);
  });
});

describe('shouldRunNow', () => {
  it('default schedule: runs on the half hour, skips other ticks', () => {
    // 03:00Z = 12:00 JST
    expect(shouldRunNow(DEFAULT_SCHEDULE, new Date('2026-07-11T03:00:00Z'))).toBe(true);
    expect(shouldRunNow(DEFAULT_SCHEDULE, new Date('2026-07-11T03:15:00Z'))).toBe(false);
    expect(shouldRunNow(DEFAULT_SCHEDULE, new Date('2026-07-11T03:30:00Z'))).toBe(true);
  });

  it('respects the JST time window (start inclusive, end exclusive)', () => {
    const s = sched({ intervalMinutes: 15, start: '08:00', end: '22:00' });
    expect(shouldRunNow(s, new Date('2026-07-10T22:45:00Z'))).toBe(false); // 07:45 JST
    expect(shouldRunNow(s, new Date('2026-07-10T23:00:00Z'))).toBe(true); // 08:00 JST
    expect(shouldRunNow(s, new Date('2026-07-11T12:45:00Z'))).toBe(true); // 21:45 JST
    expect(shouldRunNow(s, new Date('2026-07-11T13:00:00Z'))).toBe(false); // 22:00 JST
  });

  it('filters by JST weekday, including past-midnight rollover from UTC', () => {
    const weekdaysOnly = sched({ intervalMinutes: 15, days: [1, 2, 3, 4, 5] });
    // 2026-07-10T16:00Z = Sat 01:00 JST — already Saturday in Japan
    expect(shouldRunNow(weekdaysOnly, new Date('2026-07-10T16:00:00Z'))).toBe(false);
    // 2026-07-06T00:00Z = Mon 09:00 JST
    expect(shouldRunNow(weekdaysOnly, new Date('2026-07-06T00:00:00Z'))).toBe(true);
  });

  it('supports an overnight window that wraps past midnight', () => {
    const night = sched({ intervalMinutes: 15, start: '22:00', end: '06:00' });
    expect(shouldRunNow(night, new Date('2026-07-11T14:00:00Z'))).toBe(true); // 23:00 JST
    expect(shouldRunNow(night, new Date('2026-07-11T18:00:00Z'))).toBe(true); // 03:00 JST next day
    expect(shouldRunNow(night, new Date('2026-07-11T03:00:00Z'))).toBe(false); // 12:00 JST
  });

  it('hourly interval aligns to the hour from JST midnight', () => {
    const hourly = sched({ intervalMinutes: 60 });
    expect(shouldRunNow(hourly, new Date('2026-07-11T03:00:00Z'))).toBe(true); // 12:00 JST
    expect(shouldRunNow(hourly, new Date('2026-07-11T03:30:00Z'))).toBe(false); // 12:30 JST
  });
});
