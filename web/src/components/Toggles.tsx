import { useI18n, type Locale } from '../i18n';
import { useTheme } from '../theme';

// Pill-group toggles, visually matching the portfolio site's header:
// sun/moon for theme, EN/JA for language. Active pill = accent background.

function SunIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

export function ThemeToggle() {
  const { t } = useI18n();
  const { resolved, setMode } = useTheme();

  return (
    <div className="pill-group" role="group" aria-label={t('themeToggle')}>
      <button
        type="button"
        title={t('themeLight')}
        aria-label={t('themeLight')}
        aria-pressed={resolved === 'light'}
        className={resolved === 'light' ? 'active' : ''}
        onClick={() => setMode('light')}
      >
        <SunIcon />
      </button>
      <button
        type="button"
        title={t('themeDark')}
        aria-label={t('themeDark')}
        aria-pressed={resolved === 'dark'}
        className={resolved === 'dark' ? 'active' : ''}
        onClick={() => setMode('dark')}
      >
        <MoonIcon />
      </button>
    </div>
  );
}

export function LangToggle() {
  const { locale, setLocale, t } = useI18n();

  return (
    <div className="pill-group" role="group" aria-label={t('langToggle')}>
      {(['en', 'ja'] as Locale[]).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={locale === l}
          className={locale === l ? 'active' : ''}
          onClick={() => setLocale(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
