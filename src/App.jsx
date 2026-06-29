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

  // Keep the app sized to the full PWA window; iOS visualViewport can exclude
  // the home-indicator area, which would leave a false bottom safe-area gap.
  // Also fix the iOS PWA keyboard-dismiss bug: after keyboard closes, the page
  // can remain scrolled up, exposing a safe-area gap at the bottom.
  useEffect(() => {
    let prevKeyboardOpen = false;

    const update = () => {
      const vv = window.visualViewport;
      const viewportHeight = vv ? vv.height + vv.offsetTop : 0;
      const fullHeight = Math.max(
        window.innerHeight || 0,
        document.documentElement.clientHeight || 0,
        viewportHeight
      );

      document.documentElement.style.setProperty('--vvh', `${fullHeight}px`);
      document.documentElement.style.setProperty('--vvt', `${vv?.offsetTop || 0}px`);

      // Detect keyboard state change
      const keyboardOpen = vv ? (window.innerHeight - vv.height > 80) : false;
      if (prevKeyboardOpen && !keyboardOpen) {
        // Keyboard just closed — force scroll reset to eliminate bottom safe-area gap
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }
      prevKeyboardOpen = keyboardOpen;
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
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
