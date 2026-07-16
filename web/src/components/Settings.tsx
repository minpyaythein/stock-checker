import { useEffect, useState } from 'react';
import { apiClient, type Schedule } from '../api';
import { useI18n, type MessageKey } from '../i18n';

const INTERVALS = [15, 30, 45, 60, 120, 180, 360, 720, 1440];
// Display order Mon–Sun; values are JS Date#getDay (Sun = 0).
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_KEYS: Record<number, MessageKey> = {
  0: 'daySun', 1: 'dayMon', 2: 'dayTue', 3: 'dayWed', 4: 'dayThu', 5: 'dayFri', 6: 'daySat',
};
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKENDS = [0, 6];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function sameDays(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((d, i) => d === sb[i]);
}

export function Settings({ loggedIn }: { loggedIn: boolean }) {
  const { locale, t } = useI18n();
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiClient.getSchedule().then(setSchedule).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error-text">{error}</p>;
  if (schedule === null) return <p className="muted">{t('loading')}</p>;

  function update(patch: Partial<Schedule>) {
    setSchedule((s) => (s ? { ...s, ...patch } : s));
    setSaved(false);
    setWarning(null);
  }

  function toggleDay(day: number) {
    const days = schedule!.days.includes(day)
      ? schedule!.days.filter((d) => d !== day)
      : [...schedule!.days, day];
    update({ days });
  }

  async function save() {
    if (schedule!.days.length === 0) {
      setWarning('daysRequired');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // The time input can't express "24:00", so an end of 00:00 means end of day.
      const end = schedule!.end === '00:00' ? '24:00' : schedule!.end;
      setSchedule(await apiClient.saveSchedule({ ...schedule!, end }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const intervalLabel = (n: number) =>
    n < 60 ? t('intervalMin', { n: String(n) }) : t('intervalHr', { n: String(n / 60) });

  const isAllDay = schedule.start === '00:00' && (schedule.end === '24:00' || schedule.end === '00:00');
  const displayEnd = schedule.end === '24:00' ? '00:00' : schedule.end;

  // "Checks every 30 min · all day · every day." — mirrors what the gate does.
  const hoursPart = isAllDay ? t('allDay') : `${schedule.start}–${displayEnd} JST`;
  const daysPart =
    schedule.days.length === 0
      ? '—'
      : sameDays(schedule.days, ALL_DAYS)
        ? t('everyDay')
        : sameDays(schedule.days, WEEKDAYS)
          ? t('weekdays')
          : sameDays(schedule.days, WEEKENDS)
            ? t('weekends')
            : DAY_ORDER.filter((d) => schedule.days.includes(d))
                .map((d) => t(DAY_KEYS[d]))
                .join(locale === 'ja' ? '・' : ', ');
  const summary = t('summaryText', {
    interval: intervalLabel(schedule.intervalMinutes),
    hours: hoursPart,
    days: daysPart,
  });

  return (
    <div className="settings view-anim">
      <p className="back-link">
        <a href="#/">{t('backToList')}</a>
      </p>

      <div className="page-head">
        <h2>{t('checkSchedule')}</h2>
        <p>{t('settingsLead')}</p>
      </div>

      <div className="summary-banner">
        <span className="icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7 L12 12 L15.5 14" />
          </svg>
        </span>
        <div>
          <div className="label">{t('scheduleSummary')}</div>
          <div className="text">{summary}</div>
        </div>
      </div>

      {!loggedIn && (
        <>
          <div className="readonly-rows">
            <div className="row">
              <span className="key">{t('interval')}</span>
              <span className="val">{intervalLabel(schedule.intervalMinutes)}</span>
            </div>
            <div className="row">
              <span className="key">{t('timeRange')}</span>
              <span className="val">{hoursPart}</span>
            </div>
            <div className="row">
              <span className="key">{t('daysOfWeek')}</span>
              <span className="val">{daysPart}</span>
            </div>
          </div>
          <p className="hint readonly-note">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            {t('scheduleReadOnly')}
          </p>
        </>
      )}

      {loggedIn && (
      <>
      <div className="settings-stack">
        <div>
          <label className="field-label" htmlFor="interval-select">{t('interval')}</label>
          <div className="select-wrap">
            <select
              id="interval-select"
              value={schedule.intervalMinutes}
              onChange={(e) => update({ intervalMinutes: Number(e.target.value) })}
            >
              {INTERVALS.map((n) => (
                <option key={n} value={n}>{intervalLabel(n)}</option>
              ))}
            </select>
            <span className="chev" aria-hidden="true">▾</span>
          </div>
        </div>

        <div>
          <div className="field-head">
            <span className="field-label">{t('timeRange')}</span>
            <button
              type="button"
              className={`pill-btn ${isAllDay ? 'on' : ''}`}
              onClick={() => update({ start: '00:00', end: '24:00' })}
            >
              {t('allDay')}
            </button>
          </div>
          <div className="time-range">
            <input
              type="time"
              step={900}
              value={schedule.start}
              onChange={(e) => update({ start: e.target.value })}
            />
            <span className="muted">–</span>
            <input
              type="time"
              step={900}
              value={displayEnd}
              onChange={(e) => update({ end: e.target.value })}
            />
          </div>
          <p className="hint">{t('timeRangeHint')}</p>
        </div>

        <div>
          <div className="field-head">
            <span className="field-label">{t('daysOfWeek')}</span>
            <div className="actions">
              <button type="button" className="pill-btn" onClick={() => update({ days: ALL_DAYS })}>
                {t('everyDay')}
              </button>
              <button type="button" className="pill-btn" onClick={() => update({ days: WEEKDAYS })}>
                {t('weekdays')}
              </button>
              <button type="button" className="pill-btn" onClick={() => update({ days: WEEKENDS })}>
                {t('weekends')}
              </button>
            </div>
          </div>
          <div className="day-pills">
            {DAY_ORDER.map((day) => (
              <button
                key={day}
                type="button"
                className={`pill-btn day-pill ${schedule.days.includes(day) ? 'on' : ''}`}
                aria-pressed={schedule.days.includes(day)}
                onClick={() => toggleDay(day)}
              >
                {t(DAY_KEYS[day])}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="settings-footer">
        <button onClick={save} disabled={busy}>{saved ? t('savedOk') : t('saveChanges')}</button>
        <button type="button" className="ghost" onClick={() => { window.location.hash = '#/'; }}>
          {t('cancel')}
        </button>
      </div>
      {warning && <p className="error-text">{t(warning)}</p>}
      </>
      )}
    </div>
  );
}
