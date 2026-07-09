import { useEffect, useState } from 'react';
import { apiClient, isLoggedIn, setAdminPassword } from './api';
import { ProductList } from './components/ProductList';
import { AddProduct } from './components/AddProduct';
import { ProductDetail } from './components/ProductDetail';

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
  if (route === '#/add') view = <AddProduct />;
  else if (route.startsWith('#/product/')) {
    const id = Number(route.slice('#/product/'.length));
    view = Number.isFinite(id) ? <ProductDetail id={id} loggedIn={loggedIn} /> : <ProductList />;
  }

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
