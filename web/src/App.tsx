import { useEffect, useState } from 'react';
import { isLoggedIn, setCredentials } from './api';
import { Login } from './components/Login';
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

export default function App() {
  const route = useHashRoute();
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
        <nav className="actions">
          <a href="#/add"><button>+ add product</button></a>
          <button className="ghost" onClick={logOut}>log out</button>
        </nav>
      </header>
      {view}
    </div>
  );
}
