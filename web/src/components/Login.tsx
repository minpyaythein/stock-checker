import { useState } from 'react';
import { apiClient, setCredentials } from '../api';
import { useI18n } from '../i18n';
import { LangToggle, ThemeToggle } from './Toggles';

/**
 * Standalone sign-in page (the #/login route). Reads are public, so this is
 * only for the admin: on success we store the credentials (sent as Basic auth
 * on every request) and notify the app. "Continue as guest" just returns to
 * the dashboard without credentials.
 */
export function Login({ onSuccess }: { onSuccess: () => void }) {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!username || !password || busy) return;
    setBusy(true);
    setError(false);
    try {
      if (await apiClient.login(username, password)) {
        setCredentials({ username, password });
        onSuccess();
      } else {
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen view-anim">
      <div className="login-toggles">
        <ThemeToggle />
        <LangToggle />
      </div>
      <div className="login-inner">
        <div className="login-head">
          <span className="login-mark" aria-hidden="true">
            <svg
              width="27"
              height="27"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3 L20 7.5 L20 16.5 L12 21 L4 16.5 L4 7.5 Z" />
              <path d="M4 7.5 L12 12 L20 7.5" />
              <path d="M12 12 L12 21" />
            </svg>
          </span>
          <h1>{t('signInTitle')}</h1>
          <p>{t('signInLead')}</p>
        </div>

        <div className="login-card">
          <form onSubmit={submit}>
            <label className="field-label" htmlFor="login-username">{t('username')}</label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              autoFocus
              onChange={(e) => {
                setUsername(e.target.value);
                setError(false);
              }}
            />
            <label className="field-label" htmlFor="login-password">{t('password')}</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(false);
              }}
            />
            <button type="submit" disabled={busy || !username || !password}>
              {busy ? t('checking') : t('signIn')}
            </button>
            {error && <p className="error-text">{t('loginError')}</p>}
          </form>

          <div className="login-divider" aria-hidden="true">
            <span className="line" />
            <span className="word">{t('or')}</span>
            <span className="line" />
          </div>

          <button
            type="button"
            className="ghost guest-btn"
            onClick={() => {
              window.location.hash = '#/';
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            {t('continueAsGuest')}
          </button>
          <p className="guest-hint">{t('guestHint')}</p>
        </div>
      </div>
    </div>
  );
}
