import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './lib';
import { authSession } from './authSession';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
export function AppProvider({ children }) {
  const [user, setUser] = useState(null), [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const session = authSession.get();
    if (!session?.token) { setLoading(false); return; }
    const controller = new AbortController();
    api('/auth/me', { signal: controller.signal })
      .then(profile => { if (!controller.signal.aborted && authSession.get() === session) setUser(profile); })
      .catch(error => {
        if (!controller.signal.aborted && authSession.get() === session && error.status === 401) authSession.clear();
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(null), 4500); return () => clearTimeout(timer); } }, [toast]);
  function authenticate(session) { authSession.set(session); setUser(session.user); }
  function logout() { authSession.clear(); setUser(null); }
  function toggleTheme() {
    document.documentElement.classList.toggle('dark', !dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#f7f4ff' : '#07070a');
    try { localStorage.setItem('apti-theme', dark ? 'light' : 'dark'); } catch { /* The current page still changes theme. */ }
    setDark(!dark);
  }
  return <AppContext.Provider value={{ user, loading, authenticate, logout, dark, toggleTheme, notify: message => setToast({ message }) }}>
    {children}{toast && <div className="toast" role="status">{toast.message}<button aria-label="Dismiss notification" onClick={() => setToast(null)}>×</button></div>}
  </AppContext.Provider>;
}
