import { useEffect, useState } from 'react';
import { apiClient, isLoggedIn, setAdminPassword } from './api';
import { ProductList } from './components/ProductList';

function useHashRoute(): string {
  const [hash, setHash] = useState(window.location.hash || '#/');
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

function LoginBar({ loggedIn, onChange }: { loggedIn: boolean; onChange: (v: boolean) => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState(false);
  if (loggedIn) {
    return (
      <span>
        admin ✓{' '}
        <button onClick={() => { setAdminPassword(null); onChange(false); }}>log out</button>
      </span>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await apiClient.login(pw)) {
          setAdminPassword(pw);
          setError(false);
          onChange(true);
        } else {
          setError(true);
        }
      }}
    >
      <input type="password" placeholder="admin password" value={pw} onChange={(e) => setPw(e.target.value)} />
      <button type="submit">unlock</button>
      {error && <span className="error-text"> wrong password</span>}
    </form>
  );
}

export default function App() {
  const route = useHashRoute();
  const [loggedIn, setLoggedIn] = useState(isLoggedIn());

  let view = <ProductList />;
  if (route === '#/add') view = <p className="muted">Add form arrives in the next task.</p>;
  else if (route.startsWith('#/product/')) view = <p className="muted">Detail view arrives soon.</p>;

  return (
    <div className="container">
      <header className="top">
        <h1><a href="#/">📦 Stock Checker</a></h1>
        <nav className="actions">
          {loggedIn && <a href="#/add"><button>+ add product</button></a>}
          <LoginBar loggedIn={loggedIn} onChange={setLoggedIn} />
        </nav>
      </header>
      {view}
    </div>
  );
}
