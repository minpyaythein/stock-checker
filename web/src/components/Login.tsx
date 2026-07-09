import { useState } from 'react';
import { apiClient, setCredentials } from '../api';

/**
 * Full-page login gate. The whole app is private, so nothing else renders
 * until the operator enters the admin username + password. On success we
 * store the credentials (sent as Basic auth on every request) and notify
 * the app.
 */
export function Login({ onSuccess }: { onSuccess: () => void }) {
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
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <h1>📦 Stock Checker</h1>
        <p className="muted">Log in to continue.</p>
        <input
          type="text"
          placeholder="Username"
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
          placeholder="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(false);
          }}
        />
        <button type="submit" disabled={busy || !username || !password}>
          {busy ? 'Checking…' : 'Log in'}
        </button>
        {error && <p className="error-text">Wrong username or password — try again.</p>}
      </form>
    </div>
  );
}
