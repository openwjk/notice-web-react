import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import List from './pages/List';
import Editor from './pages/Editor';
import Logs from './pages/Logs';
import AlertDialog from './components/AlertDialog';
import { isLoggedIn, clearToken } from './utils/request';
import './App.css';

function App() {
  const [authenticated, setAuthenticated] = useState(isLoggedIn());

  // Sync visualViewport height to CSS variable --vvh for reliable bottom positioning in PWA
  useEffect(() => {
    if (!window.visualViewport) return;
    const update = () => {
      const vv = window.visualViewport;
      document.documentElement.style.setProperty('--vvh', `${vv.height}px`);
      document.documentElement.style.setProperty('--vvt', `${vv.offsetTop}px`);
    };
    update();
    window.visualViewport.addEventListener('resize', update);
    window.visualViewport.addEventListener('scroll', update);
    return () => {
      window.visualViewport.removeEventListener('resize', update);
      window.visualViewport.removeEventListener('scroll', update);
    };
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      clearToken();
      setAuthenticated(false);
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, []);

  const handleLogin = () => {
    setAuthenticated(true);
  };

  if (!authenticated) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <BrowserRouter>
      <div className="app">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/list" element={<List />} />
          <Route path="/editor" element={<Editor />} />
          <Route path="/logs" element={<Logs />} />
        </Routes>
        <AlertDialog />
      </div>
    </BrowserRouter>
  );
}

export default App;
