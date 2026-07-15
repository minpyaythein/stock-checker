import { useEffect, useState } from 'react';
import { isLoggedIn, setCredentials } from './api';
import { useI18n } from './i18n';
import { AccountMenu } from './components/AccountMenu';
import { Brand } from './components/Brand';
import { GuestBanner } from './components/GuestBanner';
import { Login } from './components/Login';
import { ProductList } from './components/ProductList';
import { AddProduct } from './components/AddProduct';
import { ProductDetail } from './components/ProductDetail';
import { Settings } from './components/Settings';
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

  function logOut() {
    setCredentials(null);
    setLoggedIn(false);
    window.location.hash = '#/login';
  }

  // Reads are public, so guests browse everything read-only. Sign-in is its
  // own route; the add-product form is the one admin-only page, so a guest
  // landing there gets the login screen instead.
  if (route === '#/login' || (!loggedIn && route === '#/add')) {
    return (
      <Login
        onSuccess={() => {
          setLoggedIn(true);
          window.location.hash = '#/';
        }}
      />
    );
  }

  let view = <ProductList />;
  let isList = true;
  if (route === '#/add') {
    view = <AddProduct />;
    isList = false;
  } else if (route === '#/settings') {
    view = <Settings loggedIn={loggedIn} />;
    isList = false;
  } else if (route.startsWith('#/product/')) {
    const id = Number(route.slice('#/product/'.length));
    if (Number.isFinite(id)) {
      view = <ProductDetail id={id} loggedIn={loggedIn} />;
      isList = false;
    }
  }

  return (
    <>
      <header className="top">
        <h1><Brand /></h1>
        <nav className="actions">
          {loggedIn && (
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
          )}
          <ThemeToggle />
          <LangToggle />
          {loggedIn ? (
            <>
              <span className="top-divider" aria-hidden="true" />
              <AccountMenu onLogOut={logOut} />
            </>
          ) : (
            <>
              {route !== '#/settings' && (
                <a href="#/settings">
                  <button className="ghost icon-label">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7 L12 12 L15.5 14" />
                    </svg>
                    {t('checkSchedule')}
                  </button>
                </a>
              )}
              <a href="#/login">
                <button className="icon-label">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                    <path d="M10 17l5-5-5-5" />
                    <path d="M15 12H3" />
                  </svg>
                  {t('logIn')}
                </button>
              </a>
            </>
          )}
        </nav>
      </header>
      <main className={isList ? 'app-main wide' : 'app-main'}>
        {!loggedIn && <GuestBanner body={isList ? 'guestBannerBodyAlerts' : 'guestBannerBody'} />}
        {view}
      </main>
    </>
  );
}
