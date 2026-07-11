import { useEffect, useState } from 'react';
import { isLoggedIn, setCredentials } from './api';
import { useI18n } from './i18n';
import { Login } from './components/Login';
import { ProductList } from './components/ProductList';
import { AddProduct } from './components/AddProduct';
import { ProductDetail } from './components/ProductDetail';
import { LangToggle, ThemeToggle } from './components/Toggles';

function useHashRoute(): string {
  const [hash, setHash] = useState(window.location.hash || '#/');
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

export default function App() {
  const route = useHashRoute();
  const { t } = useI18n();
  const [loggedIn, setLoggedIn] = useState(isLoggedIn());

  // The whole app is private — no login, nothing else renders.
  if (!loggedIn) {
    return <Login onSuccess={() => setLoggedIn(true)} />;
  }

  let view = <ProductList />;
  if (route === '#/add') view = <AddProduct />;
  else if (route.startsWith('#/product/')) {
    const id = Number(route.slice('#/product/'.length));
    view = Number.isFinite(id) ? <ProductDetail id={id} loggedIn={loggedIn} /> : <ProductList />;
  }

  function logOut() {
    setCredentials(null);
    setLoggedIn(false);
  }

  return (
    <div className="container">
      <header className="top">
        <h1><a href="#/">📦 Stock Checker</a></h1>
        {/* Toggles stay rightmost — same spot as on the login screen. */}
        <nav className="actions">
          <a href="#/add">
            <button className="icon-label">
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
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
              {t('addProduct')}
            </button>
          </a>
          <button className="ghost" onClick={logOut}>{t('logOut')}</button>
          <ThemeToggle />
          <LangToggle />
        </nav>
      </header>
      {view}
    </div>
  );
}
