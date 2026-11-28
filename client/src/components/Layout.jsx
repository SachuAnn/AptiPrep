import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, BookOpen, PencilRuler, Bookmark, Trophy, Shield, ClipboardCheck, ShieldCheck, Sun, Moon, LogOut, Menu, X, ArrowUpRight, Search, Sprout, FolderOpen, ListChecks, Users } from 'lucide-react';
import { useApp } from '../context';
import { Brand } from './UI';

const links = [
  ['/', 'Overview', LayoutDashboard],
  ['/my-tests', 'My tests', ClipboardCheck],
  ['/study', 'Study guide', BookOpen],
  ['/resources', 'Study resources', FolderOpen],
  ['/practice', 'Practice', PencilRuler],
  ['/bookmarks', 'Bookmarks', Bookmark],
  ['/leaderboard', 'Leaderboard', Trophy],
];
const adminLinks = [
  ['/', 'Admin dashboard', LayoutDashboard],
  ['/admin/students', 'Manage students', Users],
  ['/admin/tests', 'Assigned tests', ShieldCheck],
  ['/admin', 'Question studio', Shield],
  ['/admin/materials/question-guides', 'Study materials', FolderOpen, '/admin/materials/'],
  ['/admin/marks', 'Marks & reports', ListChecks],
  ['/admin/feedback', 'Test feedback', BookOpen],
  ['/admin/leaderboard', 'Student leaderboard', Trophy],
];
export default function Layout() {
  const { user, logout, dark, toggleTheme } = useApp();
  const [open, setOpen] = useState(false), [search, setSearch] = useState('');
  const menuButton = useRef(null), closeButton = useRef(null), restoreMenuFocus = useRef(false);
  const navigate = useNavigate(), location = useLocation();
  useEffect(() => {
    if (!open) {
      if (restoreMenuFocus.current) { restoreMenuFocus.current = false; menuButton.current?.focus(); }
      return;
    }
    closeButton.current?.focus();
    const closeOnEscape = event => {
      if (event.key === 'Escape') { restoreMenuFocus.current = true; setOpen(false); }
    };
    const desktop = matchMedia('(min-width: 761px)');
    const closeOnDesktop = event => { if (event.matches) setOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    desktop.addEventListener('change', closeOnDesktop);
    return () => { document.removeEventListener('keydown', closeOnEscape); desktop.removeEventListener('change', closeOnDesktop); };
  }, [open]);
  function closeMenu() { restoreMenuFocus.current = true; setOpen(false); }
  if (location.pathname.startsWith('/proctored-test/')) {
    return <main id="main" className="main-content pb-6"><Outlet /></main>;
  }
  const isAdmin = user?.role === 'admin';
  const navLinks = isAdmin ? adminLinks : links;
  const exactPage = path => path === '/' || path === '/admin';
  const current = navLinks.find(([path, , , prefix]) => exactPage(path) ? location.pathname === path : location.pathname.startsWith(prefix || path))?.[1] || (isAdmin ? 'Administration' : 'Your workspace');
  return <div className={`app-layout${isAdmin ? ' admin-layout' : ''}`}>
    <a href="#main" className="skip-link">Skip to content</a>
    {open && <button className="sidebar-scrim" tabIndex={-1} aria-label="Close navigation" onClick={closeMenu} />}
    <aside id="workspace-navigation" className={`sidebar ${open ? 'is-open' : ''}`}>
      <Brand onClick={() => setOpen(false)} />
      <button ref={closeButton} className="mobile-close icon-button" aria-label="Close navigation" onClick={closeMenu}><X /></button>
      <div className="workspace-label">{isAdmin ? 'ADMINISTRATION' : 'YOUR WORKSPACE'}</div>
      <nav aria-label="Main navigation">{navLinks.map(([path, label, I, prefix]) => {
        if (prefix && location.pathname.startsWith(prefix)) return <Link key={path} to={path} aria-current="page" className="nav-link active" onClick={() => setOpen(false)}><I size={19} /><span>{label}</span></Link>;
        return <NavLink key={path} to={path} end={exactPage(path)} onClick={() => setOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><I size={19} /><span>{label}</span></NavLink>;
      })}</nav>
      <div className="sidebar-bottom">{!isAdmin && <div className="sidebar-note"><Sprout size={24} /><h3>Small steps.<br />Big possibilities.</h3><p>Showing up is the first win.<br />Let’s build on it.</p><Link to="/practice" onClick={() => setOpen(false)}>Find your next challenge <ArrowUpRight size={15} /></Link></div>}
        <button className="theme-toggle" onClick={toggleTheme}>{dark ? <Sun size={17} /> : <Moon size={17} />}<span>{dark ? 'Light' : 'Dark'} appearance</span><span className={`toggle ${dark ? 'on' : ''}`} /></button>
        {user ? <div className="profile"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.role === 'admin' ? 'Administrator' : 'Your growth era'}</small></div><button aria-label="Sign out" className="icon-button" onClick={() => { setOpen(false); logout(); navigate('/login'); }}><LogOut size={17} /></button></div> : <Link className="button w-full" to="/login" onClick={() => setOpen(false)}>Sign in <ArrowUpRight size={16} /></Link>}
      </div>
    </aside>
    <div className="main-column" inert={open}><header className="topbar"><div className="flex items-center gap-3"><button ref={menuButton} className="mobile-menu icon-button" aria-label="Open navigation" aria-expanded={open} aria-controls="workspace-navigation" onClick={() => setOpen(true)}><Menu size={22} /></button><span className="breadcrumb">{isAdmin ? 'Admin' : 'Workspace'} <span>/</span> <strong>{current}</strong></span></div>
      <div className="flex items-center gap-5"><form className="global-search" onSubmit={e => { e.preventDefault(); navigate(`/study?q=${encodeURIComponent(search)}`); }}><Search size={16} /><input aria-label="Search study topics" placeholder="Find a topic…" value={search} onChange={e => setSearch(e.target.value)} /><kbd>↵</kbd></form>{user ? <div className="flex items-center gap-3"><span className="avatar small">{user.name[0].toUpperCase()}</span><button className="text-button" onClick={() => { logout(); navigate('/login'); }}><LogOut size={15} />Sign out</button></div> : <Link className="text-button" to="/login">Sign in <ArrowUpRight size={15} /></Link>}</div><span className="app-scroll-progress" aria-hidden="true" /></header>
      <main id="main" className="main-content" tabIndex={-1}><Outlet /></main><footer className="footer"><span>AptiPrep <span className="muted">/</span> Made for your next chapter.</span><span>Progress over perfection. Always.</span></footer>
    </div>
  </div>;
}
