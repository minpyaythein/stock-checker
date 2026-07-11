import { useEffect, useState } from 'react';
import { apiClient, type Schedule } from '../api';
import { useI18n, type MessageKey } from '../i18n';

const INTERVALS = [15, 30, 45, 60, 120, 180, 360, 720, 1440];
// Display order Mon–Sun; values are JS Date#getDay (Sun = 0).
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_KEYS: Record<number, MessageKey> = {
  0: 'daySun', 1: 'dayMon', 2: 'dayTue', 3: 'dayWed', 4: 'dayThu', 5: 'dayFri', 6: 'daySat',
};

export function Settings() {
  const { t } = useI18n();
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

  return (
    <form className="stack" onSubmit={(e) => e.preventDefault()}>
      <h2>{t('checkSchedule')}</h2>

      <label>
        {t('interval')}
        <select
          value={schedule.intervalMinutes}
          onChange={(e) => update({ intervalMinutes: Number(e.target.value) })}
        >
          {INTERVALS.map((n) => (
            <option key={n} value={n}>{intervalLabel(n)}</option>
          ))}
        </select>
      </label>

      <label>
        {t('timeRange')}
        <span className="time-range">
          <input
            type="time"
            step={900}
            value={schedule.start}
            onChange={(e) => update({ start: e.target.value })}
          />
          {' – '}
          <input
            type="time"
            step={900}
            value={schedule.end === '24:00' ? '00:00' : schedule.end}
            onChange={(e) => update({ end: e.target.value })}
          />
        </span>
        <span className="muted">{t('timeRangeHint')}</span>
      </label>

      <fieldset className="day-row">
        <legend>{t('daysOfWeek')}</legend>
        {DAY_ORDER.map((day) => (
          <label key={day} className="day-pick">
            <input
              type="checkbox"
              checked={schedule.days.includes(day)}
              onChange={() => toggleDay(day)}
            />
            {t(DAY_KEYS[day])}
          </label>
        ))}
      </fieldset>

      <div className="actions">
        <button onClick={save} disabled={busy}>{t('save')}</button>
        <button type="button" className="ghost" onClick={() => { window.location.hash = '#/'; }}>
          {t('cancel')}
        </button>
        {saved && <span className="muted">{t('savedOk')}</span>}
      </div>
      {warning && <p className="error-text">{t(warning)}</p>}
    </form>
  );
}
