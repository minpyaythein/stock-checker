import { useState } from 'react';
import { apiClient, setCredentials } from '../api';
import { useI18n } from '../i18n';
import { Brand } from './Brand';
import { LangToggle, ThemeToggle } from './Toggles';

/**
 * Full-page login gate. The whole app is private, so nothing else renders
 * until the operator enters the admin username + password. On success we
 * store the credentials (sent as Basic auth on every request) and notify
 * the app.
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

  // Same header as the app (title left, toggles rightmost), so the toggles
  // stay in the exact same spot before and after logging in.
  return (
    <>
      <header className="top">
        <h1><Brand /></h1>
        <nav className="actions">
          <ThemeToggle />
          <LangToggle />
        </nav>
      </header>
      <main className="app-main">
        <div className="login-screen">
          <form className="login-card" onSubmit={submit}>
            <p className="muted">{t('loginLead')}</p>
            <input
              type="text"
              placeholder={t('username')}
              autoComplete="username"
              value={username}
              autoFocus
              onChange={(e) => {
                setUsername(e.target.value);
                setError(false);
              }}
            />
            <input
              type="password"
              placeholder={t('password')}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(false);
              }}
            />
            <button type="submit" disabled={busy || !username || !password}>
              {busy ? t('checking') : t('logIn')}
            </button>
            {error && <p className="error-text">{t('loginError')}</p>}
          </form>
        </div>
      </main>
    </>
  );
}
